import gc
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO

import pypdfium2 as pdfium
from groundwork_shared.blocks import BoundingBox
from groundwork_shared.pdf import open_pdf, page_texts, render_region
from PIL import Image


def blank_pdf(width: int, height: int) -> bytes:
    document = pdfium.PdfDocument.new()
    document.new_page(width, height)
    output = BytesIO()
    document.save(output)
    return output.getvalue()


def test_a_region_is_rendered_at_its_own_proportions():
    region = BoundingBox(left=50, top=250, right=150, bottom=200)
    with open_pdf(blank_pdf(200, 300)) as pdf:
        image = Image.open(BytesIO(render_region(pdf, 1, region)))
    assert image.width == 2 * image.height


def test_every_page_has_a_text():
    with open_pdf(blank_pdf(200, 300)) as pdf:
        assert page_texts(pdf) == [""]


def test_pages_are_released_before_the_document_closes():
    with open_pdf(blank_pdf(200, 300)) as pdf:
        page_texts(pdf)
        render_region(pdf, 1, BoundingBox(left=0, top=100, right=100, bottom=0))
        gc.collect()
        assert not [o for o in gc.get_objects() if isinstance(o, pdfium.PdfPage) and o.raw]


def test_documents_can_be_read_at_the_same_time():
    content = blank_pdf(200, 300)

    def read(_: int) -> int:
        with open_pdf(content) as pdf:
            return len(page_texts(pdf))

    with ThreadPoolExecutor(8) as pool:
        assert list(pool.map(read, range(64))) == [1] * 64
