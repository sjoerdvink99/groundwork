import hashlib
import uuid
from datetime import date
from typing import Any

from groundwork_shared.enums import ValidationStatus
from groundwork_shared.grammar import NodeKind
from groundwork_shared.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    WarrantModel,
)

ComponentModel = (
    ClaimModel | GroundsModel | WarrantModel | BackingModel | QualifierModel | RebuttalModel
)

MODEL_BY_KIND: dict[NodeKind, type[ComponentModel]] = {
    NodeKind.CLAIM: ClaimModel,
    NodeKind.GROUNDS: GroundsModel,
    NodeKind.WARRANT: WarrantModel,
    NodeKind.BACKING: BackingModel,
    NodeKind.QUALIFIER: QualifierModel,
    NodeKind.REBUTTAL: RebuttalModel,
}

_FACETS: dict[NodeKind, tuple[str, ...]] = {
    NodeKind.CLAIM: ("claim_type", "topic_cluster_id"),
    NodeKind.GROUNDS: ("grounds_type", "is_grounded"),
    NodeKind.WARRANT: ("warrant_type", "validation_status"),
    NodeKind.BACKING: ("source",),
    NodeKind.QUALIFIER: ("strength",),
    NodeKind.REBUTTAL: ("rebuttal_type", "addressed"),
}


def components_of(argument: ArgumentModel) -> list[tuple[NodeKind, ComponentModel]]:
    by_kind: dict[NodeKind, list[Any]] = {
        NodeKind.CLAIM: argument.claims,
        NodeKind.GROUNDS: argument.grounds,
        NodeKind.WARRANT: argument.warrants,
        NodeKind.BACKING: argument.backings,
        NodeKind.QUALIFIER: argument.qualifiers,
        NodeKind.REBUTTAL: argument.rebuttals,
    }
    return [(kind, component) for kind, components in by_kind.items() for component in components]


def claim_key(claim_text: str) -> str:
    return hashlib.sha256(" ".join(claim_text.lower().split()).encode()).hexdigest()[:32]


def is_indexable(component: ComponentModel) -> bool:
    if not component.text.strip():
        return False
    return not (
        isinstance(component, WarrantModel)
        and component.validation_status == ValidationStatus.REJECTED
    )


def index_payload(
    kind: NodeKind, component: ComponentModel, argument: ArgumentModel, publication_year: int | None
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "corpus_id": str(argument.corpus_id),
        "document_id": str(argument.document_id),
        "argument_id": str(argument.id),
        "component_id": str(component.id),
        "component_type": kind.value,
        "publication_year": publication_year,
        "valid_from": _scalar(getattr(component, "valid_from", None)),
        "valid_until": _scalar(getattr(component, "valid_until", None)),
        "word_count": len(component.text.split()),
    }
    for facet in _FACETS[kind]:
        payload[facet] = _scalar(getattr(component, facet))
    return payload


def _scalar(value: Any) -> Any:
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, date):
        return value.isoformat()
    return value
