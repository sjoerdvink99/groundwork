from groundwork_shared.blocks import TableData
from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import GroundsType
from groundwork_shared.llm import ChatModel
from groundwork_shared.models import GroundsModel

from groundwork_worker._db import get_session
from groundwork_worker.extraction.document import (
    Block,
    Extraction,
    Segment,
    StoredArgument,
    block_of,
)
from groundwork_worker.llm import as_messages, gather_bounded
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.prompts.schemas import TableReadingOutput, ToulminExtractionOutput
from groundwork_worker.prompts.tables import (
    build_table_extraction_prompt,
    build_table_reading_prompt,
)

_SURROUNDING_BLOCKS = 1
_MAX_TABLE_ADJUDICATIONS = 3


async def attach_table(
    model: ChatModel,
    concurrency: int,
    segment: Segment,
    table: TableData,
    candidates: list[StoredArgument],
    by_ordinal: dict[int, Block],
    metrics: RunMetrics,
) -> int:
    block = block_of(segment, by_ordinal)
    readings = await gather_bounded(
        candidates[:_MAX_TABLE_ADJUDICATIONS],
        concurrency,
        lambda candidate: _read_table(model, candidate.claim_text, table, metrics),
    )
    attached = 0
    async with get_session() as session:
        for candidate, reading in zip(candidates, readings, strict=False):
            if reading is None or not reading.bears_on_claim or not reading.reading.strip():
                continue
            session.add(
                GroundsModel(
                    argument_id=candidate.argument_id,
                    text=reading.reading.strip(),
                    grounds_type=str(GroundsType.TABULAR),
                    quote=table.markdown,
                    quote_start=segment.char_start,
                    quote_end=segment.char_end,
                    block_id=block.id if block else None,
                    table_data=table.model_dump(),
                )
            )
            attached += 1
        if attached:
            await session.commit()
    metrics.count("tables.attached_grounds", attached)
    return attached


async def _read_table(
    model: ChatModel,
    claim: str,
    table: TableData,
    metrics: RunMetrics,
) -> TableReadingOutput | None:
    prompt = build_table_reading_prompt(claim, table.markdown, table.caption, table.footnotes)
    metrics.count("llm.table_reading_calls", 1)
    return await model.structured(as_messages(prompt), TableReadingOutput)


async def extract_table_argument(
    model: ChatModel,
    segment: Segment,
    table: TableData,
    by_ordinal: dict[int, Block],
    corpus_context: CorpusContext | None,
    metrics: RunMetrics,
    opening: str = "",
) -> Extraction | None:
    block = block_of(segment, by_ordinal)
    surrounding = _surrounding_prose(block, by_ordinal) if block else []
    prompt = build_table_extraction_prompt(
        table.markdown,
        table.caption,
        table.footnotes,
        segment.section_path,
        surrounding,
        corpus_context,
        opening,
    )
    output = await model.structured(as_messages(prompt), ToulminExtractionOutput)
    metrics.count("llm.table_extract_calls", 1)
    if output is None or not output.arguments:
        return None

    output.arguments = output.arguments[:1]
    for argument in output.arguments:
        for grounds in argument.grounds:
            grounds.grounds_type = GroundsType.TABULAR
    return Extraction(segment=segment, output=output)


def _surrounding_prose(block: Block, by_ordinal: dict[int, Block]) -> list[str]:
    neighbours: list[str] = []
    for offset in range(-_SURROUNDING_BLOCKS, _SURROUNDING_BLOCKS + 1):
        if offset == 0:
            continue
        neighbour = by_ordinal.get(block.ordinal + offset)
        if neighbour and neighbour.table is None:
            neighbours.append(neighbour.text)
    return neighbours
