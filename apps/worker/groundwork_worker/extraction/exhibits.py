import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from typing import ClassVar, Protocol

from groundwork_shared.blocks import TableData
from groundwork_shared.entities import CorpusContext
from groundwork_shared.enums import GroundsType, SegmentKind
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
from groundwork_worker.extraction.figures import FigureSource
from groundwork_worker.llm import as_messages, gather_bounded
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.prompts.figures import (
    build_figure_extraction_prompt,
    build_figure_reading_prompt,
)
from groundwork_worker.prompts.schemas import ExhibitReadingOutput, ToulminExtractionOutput
from groundwork_worker.prompts.tables import (
    build_table_extraction_prompt,
    build_table_reading_prompt,
)

_SURROUNDING_BLOCKS = 1
_MAX_ADJUDICATIONS = 3


class Exhibit(Protocol):
    name: ClassVar[str]
    grounds_type: ClassVar[GroundsType]

    @property
    def segment(self) -> Segment: ...

    @property
    def block(self) -> Block: ...

    @property
    def caption(self) -> str: ...

    @property
    def quote(self) -> str: ...

    @property
    def images(self) -> tuple[bytes, ...]: ...

    @property
    def table_data(self) -> dict | None: ...

    def reading_prompt(self, claim: str) -> dict[str, str]: ...

    def argument_prompt(
        self, surrounding: list[str], context: CorpusContext | None, opening: str
    ) -> dict[str, str]: ...


@dataclass(frozen=True)
class TableExhibit:
    name: ClassVar[str] = "tables"
    grounds_type: ClassVar[GroundsType] = GroundsType.TABULAR

    segment: Segment
    block: Block
    table: TableData

    @property
    def caption(self) -> str:
        return self.table.caption

    @property
    def quote(self) -> str:
        return self.table.markdown

    @property
    def images(self) -> tuple[bytes, ...]:
        return ()

    @property
    def table_data(self) -> dict:
        return self.table.model_dump()

    def reading_prompt(self, claim: str) -> dict[str, str]:
        return build_table_reading_prompt(
            claim, self.table.markdown, self.table.caption, self.table.footnotes
        )

    def argument_prompt(
        self, surrounding: list[str], context: CorpusContext | None, opening: str
    ) -> dict[str, str]:
        return build_table_extraction_prompt(
            self.table.markdown,
            self.table.caption,
            self.table.footnotes,
            self.segment.section_path,
            surrounding,
            context,
            opening,
        )


@dataclass(frozen=True)
class FigureExhibit:
    name: ClassVar[str] = "figures"
    grounds_type: ClassVar[GroundsType] = GroundsType.FIGURE

    segment: Segment
    block: Block
    figure: FigureSource

    @property
    def caption(self) -> str:
        return self.figure.caption

    @property
    def quote(self) -> str:
        return self.segment.text

    @property
    def images(self) -> tuple[bytes, ...]:
        return (self.figure.image,) if self.figure.image else ()

    @property
    def table_data(self) -> None:
        return None

    def reading_prompt(self, claim: str) -> dict[str, str]:
        return build_figure_reading_prompt(claim, self.caption, bool(self.images))

    def argument_prompt(
        self, surrounding: list[str], context: CorpusContext | None, opening: str
    ) -> dict[str, str]:
        return build_figure_extraction_prompt(
            self.caption, bool(self.images), surrounding, context, opening
        )


def collect_exhibits(
    segments: Sequence[Segment],
    by_ordinal: dict[int, Block],
    figures: dict[uuid.UUID, FigureSource],
    reads_images: bool,
) -> list[Exhibit]:
    exhibits: list[Exhibit] = []
    for segment in segments:
        block = block_of(segment, by_ordinal)
        if block is None:
            continue
        if segment.kind is SegmentKind.TABLE and block.table:
            exhibits.append(TableExhibit(segment, block, block.table))
        elif segment.kind is SegmentKind.FIGURE and (figure := figures.get(block.id)):
            seen = figure if reads_images else FigureSource(figure.caption, None)
            exhibits.append(FigureExhibit(segment, block, seen))
    return exhibits


async def attach_exhibit(
    model: ChatModel,
    concurrency: int,
    exhibit: Exhibit,
    candidates: Sequence[StoredArgument],
    metrics: RunMetrics,
) -> int:
    judged = list(candidates[:_MAX_ADJUDICATIONS])
    readings = await gather_bounded(
        judged,
        concurrency,
        lambda candidate: _read(model, exhibit, candidate.claim_text, metrics),
    )
    grounds = [
        GroundsModel(
            argument_id=candidate.argument_id,
            text=reading.reading.strip(),
            grounds_type=exhibit.grounds_type,
            quote=exhibit.quote,
            quote_start=exhibit.segment.char_start,
            quote_end=exhibit.segment.char_end,
            block_id=exhibit.block.id,
            table_data=exhibit.table_data,
        )
        for candidate, reading in zip(judged, readings, strict=True)
        if reading and reading.bears_on_claim and reading.reading.strip()
    ]
    if grounds:
        async with get_session() as session:
            session.add_all(grounds)
            await session.commit()
    metrics.count(f"{exhibit.name}.attached_grounds", len(grounds))
    return len(grounds)


async def _read(
    model: ChatModel, exhibit: Exhibit, claim: str, metrics: RunMetrics
) -> ExhibitReadingOutput | None:
    metrics.count(f"llm.{exhibit.name}_reading_calls", 1)
    return await model.structured(
        as_messages(exhibit.reading_prompt(claim), exhibit.images), ExhibitReadingOutput
    )


async def extract_exhibit_argument(
    model: ChatModel,
    exhibit: Exhibit,
    by_ordinal: dict[int, Block],
    context: CorpusContext | None,
    metrics: RunMetrics,
    opening: str,
) -> Extraction | None:
    prompt = exhibit.argument_prompt(
        _surrounding_prose(exhibit.block, by_ordinal), context, opening
    )
    metrics.count(f"llm.{exhibit.name}_extract_calls", 1)
    output = await model.structured(as_messages(prompt, exhibit.images), ToulminExtractionOutput)
    if output is None or not output.arguments:
        return None

    output.arguments = output.arguments[:1]
    for grounds in output.arguments[0].grounds:
        grounds.grounds_type = exhibit.grounds_type
    return Extraction(segment=exhibit.segment, output=output)


def _surrounding_prose(block: Block, by_ordinal: dict[int, Block]) -> list[str]:
    offsets = [o for o in range(-_SURROUNDING_BLOCKS, _SURROUNDING_BLOCKS + 1) if o]
    neighbours = [by_ordinal.get(block.ordinal + offset) for offset in offsets]
    return [n.text for n in neighbours if n and n.table is None]
