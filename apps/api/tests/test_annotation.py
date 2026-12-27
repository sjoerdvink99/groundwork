import uuid

import pytest
from groundwork.repositories.models import BackingModel, ClaimModel, GroundsModel, WarrantModel
from groundwork.services.annotation import AnnotationRejectedError, removed_with
from groundwork_shared.enums import ComponentOrigin
from groundwork_shared.grammar import NodeKind

LABEL = ComponentOrigin.ANNOTATED
CLAIM = ClaimModel(id=uuid.uuid4(), text="Survival improved", origin=LABEL)
WARRANT = WarrantModel(id=uuid.uuid4(), text="Survival is benefit", origin=LABEL)


def test_removing_a_claim_takes_its_labels_along():
    grounds = GroundsModel(id=uuid.uuid4(), text="70% vs 50%", origin=LABEL)
    argument = [(NodeKind.CLAIM, CLAIM), (NodeKind.GROUNDS, grounds)]
    assert removed_with(CLAIM, argument) == [CLAIM.id, grounds.id]
    assert removed_with(grounds, argument) == [grounds.id]


def test_a_claim_that_holds_extracted_evidence_stays():
    grounds = GroundsModel(id=uuid.uuid4(), text="70%", origin=ComponentOrigin.EXTRACTED)
    with pytest.raises(AnnotationRejectedError, match="Extracted components"):
        removed_with(CLAIM, [(NodeKind.CLAIM, CLAIM), (NodeKind.GROUNDS, grounds)])


def test_a_warrant_stays_while_backing_supports_it():
    backing = BackingModel(id=uuid.uuid4(), text="A review", warrant_id=WARRANT.id, origin=LABEL)
    with pytest.raises(AnnotationRejectedError, match="backing"):
        removed_with(WARRANT, [(NodeKind.WARRANT, WARRANT), (NodeKind.BACKING, backing)])
