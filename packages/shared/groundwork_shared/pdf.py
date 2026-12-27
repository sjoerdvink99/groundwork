from collections.abc import Iterator
from contextlib import closing, contextmanager
from io import BytesIO
from threading import Lock

import pypdfium2 as pdfium

from groundwork_shared.blocks import BoundingBox

_RENDER_SCALE = 3
_pdfium_lock = Lock()


@contextmanager
def open_pdf(content: bytes) -> Iterator[pdfium.PdfDocument]:
    with _pdfium_lock, closing(pdfium.PdfDocument(content)) as pdf:
        yield pdf


def page_texts(pdf: pdfium.PdfDocument) -> list[str]:
    return [_page_text(pdf, index) for index in range(len(pdf))]


def _page_text(pdf: pdfium.PdfDocument, index: int) -> str:
    with closing(pdf[index]) as page, closing(page.get_textpage()) as textpage:
        return textpage.get_text_bounded()


def render_region(pdf: pdfium.PdfDocument, page_no: int, region: BoundingBox) -> bytes:
    with closing(pdf[page_no - 1]) as page:
        width, height = page.get_size()
        margins = (
            max(0, region.left),
            max(0, region.bottom),
            max(0, width - region.right),
            max(0, height - region.top),
        )
        output = BytesIO()
        with closing(page.render(scale=_RENDER_SCALE, crop=margins)) as bitmap:
            bitmap.to_pil().save(output, format="PNG")
    return output.getvalue()
