from datetime import date

from sqlalchemy import or_


def _temporal_filter(model, as_of: date):
    return (
        or_(model.valid_from.is_(None), model.valid_from <= as_of),
        or_(model.valid_until.is_(None), model.valid_until >= as_of),
    )
