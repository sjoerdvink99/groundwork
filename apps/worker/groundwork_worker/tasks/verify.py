import asyncio
import logging
import uuid
from dataclasses import dataclass
from datetime import date

from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import PipelineStage, RebuttalAddressed, ValidationStatus
from groundwork_shared.models import ArgumentModel, QualifierModel, WarrantModel
from openai import APIConnectionError, APITimeoutError, InternalServerError, RateLimitError
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from groundwork_worker._db import get_session
from groundwork_worker.app import celery_app
from groundwork_worker.config import PipelineConfig
from groundwork_worker.corpus import load_corpus_context
from groundwork_worker.llm import (
    LlmBackend,
    extraction_config,
    gather_bounded,
    get_llm_backend,
    structured_completion,
)
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.progress import RedisReporter, mark_stage
from groundwork_worker.prompts.critical_questions import build_critical_questions_prompt
from groundwork_worker.prompts.schemas import CriticalQuestionsOutput, WarrantVerificationOutput
from groundwork_worker.prompts.verification import build_verification_prompt
from groundwork_worker.reporting import SilentReporter, StageReporter

logger = logging.getLogger(__name__)


@dataclass
class _Judgement:
    warrant_id: uuid.UUID
    verification: WarrantVerificationOutput | None
    critical_questions: CriticalQuestionsOutput | None


@celery_app.task(
    name="groundwork_worker.tasks.verify.verify_warrants",
    bind=True,
    autoretry_for=(RateLimitError, APIConnectionError, APITimeoutError, InternalServerError),
    retry_kwargs={"max_retries": 3},
    retry_backoff=True,
    retry_backoff_max=60,
    retry_jitter=True,
)
def verify_warrants(
    self,
    extract_result: dict,
    run_id: str,
    corpus_id: str,
    document_id: str,
    session_id: str | None = None,
) -> dict:
    argument_ids = extract_result.get("argument_ids", [])
    asyncio.run(_verify_and_mark(run_id, corpus_id, document_id, argument_ids, session_id))
    return {"document_id": document_id, "argument_ids": argument_ids}


async def _verify_and_mark(
    run_id: str,
    corpus_id: str,
    document_id: str,
    argument_ids: list[str],
    session_id: str | None,
) -> None:
    await mark_stage(run_id, PipelineStage.VERIFYING)
    metrics = RunMetrics(run_id)
    async with metrics.time("stage_ms.verify"):
        await verify_document(
            argument_ids,
            corpus_id=corpus_id,
            reporter=RedisReporter(run_id, document_id),
            session_id=session_id,
            metrics=metrics,
        )
    await metrics.flush()


def _apply_verification(
    warrant: WarrantModel,
    argument: ArgumentModel,
    verification: WarrantVerificationOutput,
) -> None:
    warrant.reasoning_trace = verification.reasoning

    if verification.valid_until_estimate_year:
        estimated_expiry = date(verification.valid_until_estimate_year, 12, 31)
        if warrant.valid_until is None or estimated_expiry < warrant.valid_until:
            warrant.valid_until = estimated_expiry

    if not verification.is_valid and not verification.refined_warrant:
        warrant.validation_status = str(ValidationStatus.REJECTED)
    elif verification.refined_warrant:
        warrant.original_text = warrant.text
        warrant.text = verification.refined_warrant
        warrant.validation_status = str(ValidationStatus.MODIFIED)
        for rebuttal in argument.rebuttals:
            if (
                rebuttal.target_warrant_id == warrant.id
                and rebuttal.addressed == RebuttalAddressed.NO
            ):
                rebuttal.addressed = str(RebuttalAddressed.PARTIAL)
    else:
        warrant.validation_status = str(ValidationStatus.CONFIRMED)


def _apply_critical_questions(
    session,
    warrant: WarrantModel,
    argument: ArgumentModel,
    result: CriticalQuestionsOutput,
) -> None:
    failed_issues = [
        issue
        for question in (
            result.data_adequacy,
            result.warrant_validity,
            result.backing_sufficiency,
            result.grounds_claim_entailment,
        )
        if not question.passed and (issue := question.issue)
    ]

    if failed_issues and warrant.validation_status == ValidationStatus.CONFIRMED:
        warrant.reasoning_trace = (
            warrant.reasoning_trace + "\n\nCritical question failures: " + "; ".join(failed_issues)
        )

    qualifier = argument.qualifiers[0] if argument.qualifiers else None
    if qualifier:
        qualifier.strength = str(result.revised_qualifier_strength)
    elif failed_issues:
        session.add(
            QualifierModel(
                argument_id=argument.id,
                text="Subject to logical constraints identified in critical review.",
                strength=str(result.revised_qualifier_strength),
            )
        )


async def _judge(
    backend: LlmBackend,
    config: PipelineConfig,
    context: CorpusContext | None,
    claim: str,
    grounds: list[str],
    warrant_id: uuid.UUID,
    warrant_text: str,
    metrics: RunMetrics,
) -> _Judgement:
    prompt = build_verification_prompt(claim, grounds, warrant_text, context)
    verification = await structured_completion(
        backend,
        config.model,
        [
            {"role": "system", "content": prompt["system"]},
            {"role": "user", "content": prompt["user"]},
        ],
        WarrantVerificationOutput,
    )
    metrics.count("llm.verify_calls", 1)
    if verification is None:
        metrics.count("llm.verify_failures", 1)
        return _Judgement(warrant_id, None, None)
    if not verification.is_valid and not verification.refined_warrant:
        return _Judgement(warrant_id, verification, None)

    questions_prompt = build_critical_questions_prompt(claim, grounds, warrant_text, context)
    questions = await structured_completion(
        backend,
        config.model,
        [
            {"role": "system", "content": questions_prompt["system"]},
            {"role": "user", "content": questions_prompt["user"]},
        ],
        CriticalQuestionsOutput,
    )
    metrics.count("llm.critical_question_calls", 1)
    return _Judgement(warrant_id, verification, questions)


async def verify_document(
    argument_ids: list[str],
    corpus_id: str | None = None,
    reporter: StageReporter | None = None,
    session_id: str | None = None,
    metrics: RunMetrics | None = None,
) -> None:
    backend = get_llm_backend(session_id)
    config = extraction_config(session_id)
    progress = reporter or SilentReporter()
    counter = metrics or RunMetrics(None)
    uuids = [uuid.UUID(argument_id) for argument_id in argument_ids]
    if not uuids:
        return

    context: CorpusContext | None = None
    if corpus_id:
        async with get_session() as session:
            context = await load_corpus_context(session, corpus_id)

    async with get_session() as session:
        result = await session.execute(
            select(ArgumentModel)
            .options(
                selectinload(ArgumentModel.warrants),
                selectinload(ArgumentModel.grounds),
                selectinload(ArgumentModel.claims),
                selectinload(ArgumentModel.rebuttals),
                selectinload(ArgumentModel.qualifiers),
            )
            .where(ArgumentModel.id.in_(uuids))
        )
        arguments = [item for item in result.scalars().all() if item.warrants and item.claims]

        tasks = [(argument, warrant) for argument in arguments for warrant in argument.warrants]
        progress.start("verify", len(tasks))

        judgements = await gather_bounded(
            tasks,
            config.verify_concurrency,
            lambda pair: _judge(
                backend,
                config,
                context,
                pair[0].claims[0].text,
                [item.text for item in pair[0].grounds],
                pair[1].id,
                pair[1].text,
                counter,
            ),
            on_result=lambda pair, _: progress.advance(pair[0].claims[0].text),
        )

        for (argument, warrant), judgement in zip(tasks, judgements, strict=True):
            if judgement.verification is None:
                continue
            _apply_verification(warrant, argument, judgement.verification)
            if judgement.critical_questions is not None:
                _apply_critical_questions(session, warrant, argument, judgement.critical_questions)
            counter.count(f"warrants.{warrant.validation_status}", 1)

        await session.commit()
        progress.finish(f"{len(arguments)} arguments verified")
