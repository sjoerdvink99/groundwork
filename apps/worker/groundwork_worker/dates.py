from datetime import MAXYEAR, MINYEAR, date

from typing_extensions import TypeIs


def year_start(year: int | None) -> date | None:
    return date(year, 1, 1) if _is_calendar_year(year) else None


def year_end(year: int | None) -> date | None:
    return date(year, 12, 31) if _is_calendar_year(year) else None


def _is_calendar_year(year: int | None) -> TypeIs[int]:
    return year is not None and MINYEAR <= year <= MAXYEAR
