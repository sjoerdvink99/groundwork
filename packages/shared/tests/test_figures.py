from groundwork_shared.blocks import BoundingBox, ParsedBlock
from groundwork_shared.enums import BlockKind
from groundwork_shared.figures import find_figures


def box(left: float, top: float, right: float, bottom: float) -> BoundingBox:
    return BoundingBox(left=left, top=top, right=right, bottom=bottom)


def block(kind: BlockKind, text: str, bbox: BoundingBox) -> ParsedBlock:
    return ParsedBlock(
        ordinal=0, kind=kind, text=text, char_start=0, char_end=0, page_no=1, bbox=bbox
    )


def text(value: str, bbox: BoundingBox) -> ParsedBlock:
    return block(BlockKind.TEXT, value, bbox)


def document(*blocks: ParsedBlock) -> list[ParsedBlock]:
    return [b.model_copy(update={"ordinal": index}) for index, b in enumerate(blocks)]


def test_a_figure_without_a_picture_uses_the_space_above_its_caption():
    blocks = document(
        text("The text above ends here.", bbox=box(40, 740, 295, 520)),
        text("a", bbox=box(42, 500, 48, 492)),
        block(BlockKind.CAPTION, "Figure 3 | Response.", bbox=box(40, 190, 295, 30)),
    )
    [figure] = find_figures(blocks)
    assert figure.region == box(40, 520, 295, 190)


def test_a_figure_beside_its_caption_uses_the_space_next_to_it():
    blocks = document(
        text("The left column.", bbox=box(40, 740, 296, 261)),
        text("The right column.", bbox=box(306, 740, 563, 551)),
        block(BlockKind.CAPTION, "Fig. 4 | Targeting.", bbox=box(40, 233, 288, 46)),
    )
    [figure] = find_figures(blocks)
    assert figure.region == box(296, 551, 563, 46)


def test_panel_letters_extend_a_picture_that_is_only_one_panel():
    blocks = document(
        text("a", bbox=box(306, 561, 314, 556)),
        block(BlockKind.TABLE, "| a |", box(438, 371, 558, 307)),
        block(BlockKind.PICTURE, "Figure 1 | Evolution.", bbox=box(321, 280, 536, 202)),
    )
    [figure] = find_figures(blocks)
    assert figure.region == box(306, 561, 558, 202)


def test_a_caption_split_into_a_heading_and_a_paragraph_is_one_caption():
    blocks = document(
        text("The left column.", bbox=box(40, 526, 296, 293)),
        text("The right column.", bbox=box(306, 677, 563, 583)),
        block(BlockKind.SECTION_HEADER, "Fig. 5 | Targeting enhances", bbox=box(40, 272, 253, 266)),
        text("tumor killing. a, Mechanism.", bbox=box(40, 262, 294, 46)),
    )
    [figure] = find_figures(blocks)
    assert [caption.ordinal for caption in figure.captions] == [2, 3]
    assert figure.region == box(296, 583, 563, 46)


def test_a_picture_without_a_label_is_no_evidence():
    [figure] = find_figures(document(block(BlockKind.PICTURE, "", bbox=box(40, 740, 90, 700))))
    assert figure.label is None
