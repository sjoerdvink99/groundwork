import uuid

from groundwork.domain.search import ComponentHit
from groundwork.services.search import _fuse


def _hit(component_id: uuid.UUID) -> ComponentHit:
    return ComponentHit(
        component_id=component_id,
        argument_id=uuid.uuid4(),
        component_type="grounds",
        text="a piece of evidence long enough to survive the word count filter",
    )


def test_fuse_breaks_score_ties_by_component_id():
    low, high = sorted([uuid.uuid4(), uuid.uuid4()])
    dense = [_hit(high), _hit(low)]
    lexical = [_hit(low), _hit(high)]

    fused = _fuse([dense, lexical], limit=2)

    assert [h.component_id for h in fused] == [low, high]


def test_fuse_order_does_not_depend_on_the_order_of_the_ranked_lists():
    ids = [uuid.uuid4() for _ in range(6)]
    forward = [_hit(i) for i in ids]
    backward = [_hit(i) for i in reversed(ids)]

    one = _fuse([forward, backward], limit=6)
    two = _fuse([backward, forward], limit=6)

    assert [h.component_id for h in one] == [h.component_id for h in two]
