import re
from dataclasses import dataclass
from datetime import date

from groundwork_shared.pdf import open_pdf, page_texts

_EARLIEST_YEAR = 1900
_COVER_CHARS = 3000
_YEAR_PATTERN = re.compile(r"\b(1[89]\d{2}|20\d{2})\b")
_EMBEDDED_YEAR_PATTERN = re.compile(r"(1[89]\d{2}|20\d{2})")
_REPORT_ID_PATTERN = re.compile(r"\b[a-z]{2,6}[-_ ]?(\d{2})[-_]\d{3,7}\b", re.IGNORECASE)
_PDF_DATE_PATTERN = re.compile(r"D:(\d{4})(\d{2})?(\d{2})?")


@dataclass(frozen=True)
class DocumentMeasure:
    char_count: int
    title: str
    year: int | None
    publication_date: date | None


def measure_document(filename: str, content: bytes) -> DocumentMeasure:
    text, metadata = _read(filename, content)
    year = infer_publication_year(filename, text, metadata)
    file_date = parse_pdf_date(metadata.get("creation_date", ""))
    return DocumentMeasure(
        char_count=len(text),
        title=(metadata.get("title") or "").strip(),
        year=year,
        publication_date=file_date if file_date and year and file_date.year == year else None,
    )


def _read(filename: str, content: bytes) -> tuple[str, dict[str, str]]:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        return _read_pdf(content)
    if lower.endswith(".docx"):
        return _read_docx(content)
    return content.decode("utf-8", errors="replace"), {}


def _read_pdf(content: bytes) -> tuple[str, dict[str, str]]:
    with open_pdf(content) as pdf:
        pages = [page.strip() for page in page_texts(pdf)]
        metadata = {
            "title": pdf.get_metadata_value("Title") or "",
            "creation_date": pdf.get_metadata_value("CreationDate") or "",
        }
    return "\n\n".join(page for page in pages if page), metadata


def _read_docx(content: bytes) -> tuple[str, dict[str, str]]:
    from io import BytesIO

    import docx

    doc = docx.Document(BytesIO(content))
    paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
    return "\n\n".join(paragraphs), {"title": doc.core_properties.title or ""}


def parse_pdf_date(raw: str) -> date | None:
    match = _PDF_DATE_PATTERN.search(raw or "")
    if not match:
        return None
    year = int(match.group(1))
    if not _in_range(year):
        return None
    month = int(match.group(2) or 1)
    day = int(match.group(3) or 1)
    try:
        return date(year, max(month, 1), max(day, 1))
    except ValueError:
        return date(year, 1, 1)


def _in_range(year: int) -> bool:
    return _EARLIEST_YEAR <= year <= date.today().year + 1


def _report_id_year(source: str) -> int | None:
    match = _REPORT_ID_PATTERN.search(source)
    if not match:
        return None
    century = date.today().year // 100 * 100
    year = century + int(match.group(1))
    if year > date.today().year + 1:
        year -= 100
    return year if _in_range(year) else None


def _year_from_filename(filename: str) -> int | None:
    stem = filename.rsplit(".", 1)[0]
    from_id = _report_id_year(stem)
    if from_id:
        return from_id
    years = [int(y) for y in _EMBEDDED_YEAR_PATTERN.findall(stem) if _in_range(int(y))]
    return max(years) if years else None


def _year_from_cover(text: str) -> int | None:
    cover = text[:_COVER_CHARS]
    from_id = _report_id_year(cover)
    if from_id:
        return from_id
    years = [int(y) for y in _YEAR_PATTERN.findall(cover) if _in_range(int(y))]
    return max(years) if years else None


def infer_publication_year(filename: str, text: str, metadata: dict) -> int | None:
    metadata_date = parse_pdf_date(metadata.get("creation_date", ""))
    return (
        _year_from_filename(filename)
        or _year_from_cover(text)
        or (metadata_date.year if metadata_date else None)
    )
