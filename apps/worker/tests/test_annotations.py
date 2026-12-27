import uuid

import pytest
from groundwork_shared.models import ClaimModel, DocumentBlockModel
from groundwork_worker.extraction.annotations import anchor_again


def _block(text: str, start: int) -> DocumentBlockModel:
    return DocumentBlockModel(
        id=uuid.uuid4(), ordinal=0, text=text, char_start=start, char_end=start + len(text)
    )


def _claim(quote: str, start: int) -> ClaimModel:
    return ClaimModel(text=quote, quote=quote, quote_start=start, quote_end=start + len(quote))


def test_a_label_keeps_its_place_when_the_text_is_unchanged():
    block = _block("Alpha beats beta. Alpha beats beta.", 0)
    claim = _claim("Alpha beats beta.", 18)
    anchor_again(claim, block.text, [block])
    assert (claim.quote_start, claim.quote_end, claim.block_id) == (18, 35, block.id)


@pytest.mark.parametrize("prefix", ["", "A new opening line. "])
def test_a_label_follows_its_text_when_the_document_is_parsed_again(prefix: str):
    text = f"{prefix}Alpha beats  beta."
    block = _block(text, 0)
    claim = _claim("Alpha beats beta.", 99)
    anchor_again(claim, text, [block])
    assert claim.quote == "Alpha beats  beta."
    assert claim.quote_start == len(prefix)
    assert claim.block_id == block.id


def test_a_label_whose_text_is_gone_loses_only_its_place():
    claim = _claim("Alpha beats beta.", 0)
    anchor_again(claim, "Something else.", [_block("Something else.", 0)])
    assert claim.quote == "Alpha beats beta."
    assert (claim.quote_start, claim.quote_end, claim.block_id) == (None, None, None)
