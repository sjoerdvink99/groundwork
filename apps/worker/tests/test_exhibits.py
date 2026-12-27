import uuid
from collections.abc import AsyncGenerator

from groundwork_shared.blocks import TableData
from groundwork_shared.enums import ClaimType, GroundsType, PassageKind, SegmentKind
from groundwork_shared.llm import LlmMessage
from groundwork_worker.extraction.document import Block, Segment
from groundwork_worker.extraction.exhibits import collect_exhibits, extract_exhibit_argument
from groundwork_worker.extraction.figures import FigureSource
from groundwork_worker.extraction.storage import anchor_quote
from groundwork_worker.metrics import RunMetrics
from groundwork_worker.prompts.schemas import (
    ArgumentOutput,
    ClaimOutput,
    GroundsOutput,
    ToulminExtractionOutput,
)
from pydantic import BaseModel

LABEL = "Fig. 2 | Survival by treatment group."
REST = "a, Overall survival. b, Response rate."


def block(ordinal: int, text: str, start: int, table: TableData | None = None) -> Block:
    return Block(uuid.uuid4(), ordinal, text, start, start + len(text), [], table)


def segment(kind: SegmentKind, first: Block, *others: Block) -> Segment:
    return Segment(
        id=uuid.uuid4(),
        ordinal=first.ordinal,
        kind=kind,
        text=first.text,
        char_start=first.char_start,
        char_end=first.char_end,
        section_path=[],
        block_ids=[b.ordinal for b in (first, *others)],
    )


TABLE = block(0, "| a |", 0, TableData(markdown="| a |", num_rows=1, num_cols=1, caption="Table 1"))
CAPTION = block(1, LABEL, 100)
CONTINUED = block(2, REST, 200)
BLOCKS = {b.ordinal: b for b in (TABLE, CAPTION, CONTINUED)}
SEGMENTS = [
    segment(SegmentKind.TABLE, TABLE),
    segment(SegmentKind.FIGURE, CAPTION, CONTINUED),
]
FIGURES = {CAPTION.id: FigureSource(f"{LABEL} {REST}", b"png")}


class _Model:
    reads_images = True

    def __init__(self, reply: BaseModel) -> None:
        self.reply = reply
        self.seen: list[LlmMessage] = []

    async def complete(self, messages: list[LlmMessage], **_: object) -> str:
        raise NotImplementedError

    def stream_text(self, messages: list[LlmMessage], **_: object) -> AsyncGenerator[str, None]:
        raise NotImplementedError

    async def structured[T: BaseModel](
        self, messages: list[LlmMessage], response_model: type[T], **_: object
    ) -> T | None:
        self.seen = messages
        return response_model.model_validate(self.reply.model_dump())

    async def verify(self) -> None:
        return None

    async def close(self) -> None:
        return None


def test_tables_and_figures_are_collected_as_evidence():
    table, figure = collect_exhibits(SEGMENTS, BLOCKS, FIGURES, reads_images=True)
    assert (table.grounds_type, table.quote) == (GroundsType.TABULAR, "| a |")
    assert (figure.grounds_type, figure.quote) == (GroundsType.FIGURE, LABEL)
    assert figure.images == (b"png",)


def test_a_model_without_vision_is_told_it_only_has_the_caption():
    _, figure = collect_exhibits(SEGMENTS, BLOCKS, FIGURES, reads_images=False)
    assert figure.images == ()
    assert "cannot see the image" in figure.reading_prompt("A claim")["system"]


async def test_an_argument_read_from_a_figure_rests_on_figure_grounds():
    argument = ArgumentOutput(
        claim=ClaimOutput(text="Survival improved", quote=LABEL, claim_type=ClaimType.EMPIRICAL),
        grounds=[
            GroundsOutput(text="70% vs 50%", quote=REST, grounds_type=GroundsType.STATISTICAL)
        ],
    )
    model = _Model(
        ToulminExtractionOutput(passage_kind=PassageKind.ARGUMENTATIVE, arguments=[argument])
    )
    _, figure = collect_exhibits(SEGMENTS, BLOCKS, FIGURES, reads_images=True)

    extraction = await extract_exhibit_argument(model, figure, BLOCKS, None, RunMetrics(None), "")

    assert extraction and extraction.output
    assert extraction.output.arguments[0].grounds[0].grounds_type is GroundsType.FIGURE
    assert model.seen[-1].images == (b"png",)


def test_a_quote_from_the_second_part_of_a_caption_is_located():
    anchor, missed = anchor_quote(SEGMENTS[1], list(BLOCKS.values()), "b, Response rate.")
    assert not missed
    assert (anchor.quote, anchor.block_id) == ("b, Response rate.", CONTINUED.id)
    assert anchor.start == 200 + REST.index("b, Response")
