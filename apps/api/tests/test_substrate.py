import uuid

import pytest
from groundwork.repositories.substrate import ComponentPoint
from groundwork.services.substrate import (
    salient_neighbors,
    softmax_weights,
    weighted_centroid,
)


def _point(x: float, y: float) -> ComponentPoint:
    return ComponentPoint(
        id=uuid.uuid4(),
        argument_id=uuid.uuid4(),
        component_type="claim",
        text="c",
        x=x,
        y=y,
    )


def test_empty_points_yield_no_centroid():
    assert weighted_centroid([]) is None


def test_centroid_snaps_to_the_nearest_neighbor():
    result = weighted_centroid([(0.0, 0.0, 0.9), (1.0, 1.0, 0.1)])
    assert result is not None
    x, y = result
    assert x == y
    assert x < 0.05


def test_centroid_does_not_collapse_to_the_cloud_center():
    # A claim close to one corner must land near that corner, not the mean of a spread.
    points = [
        (0.1, 0.1, 0.9),
        (0.9, 0.1, 0.55),
        (0.1, 0.9, 0.55),
        (0.9, 0.9, 0.55),
    ]
    result = weighted_centroid(points)
    assert result is not None
    x, y = result
    assert x < 0.3 and y < 0.3


def test_centroid_interpolates_between_two_equally_similar_clusters():
    # Equal similarity to two clusters -> land between them, not snapped to either.
    result = weighted_centroid([(0.2, 0.5, 0.8), (0.8, 0.5, 0.8)])
    assert result is not None
    x, y = result
    assert x == pytest.approx(0.5)
    assert y == pytest.approx(0.5)


def test_centroid_always_stays_within_the_input_bounds():
    # Softmax weights are a convex combination, so the placement can never extrapolate
    # outside the neighbor cloud -> coordinates are always valid projection coords.
    points = [(0.05, 0.9, 0.91), (0.42, 0.11, 0.63), (0.88, 0.5, 0.4)]
    result = weighted_centroid(points)
    assert result is not None
    x, y = result
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    assert min(xs) <= x <= max(xs)
    assert min(ys) <= y <= max(ys)


def test_softmax_single_element_is_certain():
    assert softmax_weights([0.7]) == [1.0]


def test_softmax_concentrates_on_the_top_similarity():
    weights = softmax_weights([0.9, 0.6, 0.3])
    assert weights[0] > 0.9
    assert sum(weights) == pytest.approx(1.0)


def test_softmax_equal_similarities_is_uniform():
    weights = softmax_weights([0.5, 0.5])
    assert weights == [0.5, 0.5]


def test_salient_neighbors_drops_low_similarity_noise():
    weighted = [
        (_point(0.1, 0.1), 0.90),
        (_point(0.2, 0.2), 0.80),
        (_point(0.8, 0.8), 0.50),
        (_point(0.9, 0.1), 0.48),
    ]
    kept = salient_neighbors(weighted)
    sims = [s for _, s in kept]
    assert sims == [0.90, 0.80]


def test_salient_neighbors_keeps_a_single_tether_when_all_weak():
    weighted = [(_point(0.5, 0.5), 0.42), (_point(0.6, 0.6), 0.40)]
    kept = salient_neighbors(weighted)
    assert len(kept) == 1
    assert kept[0][1] == 0.42


def test_salient_neighbors_caps_the_count_even_when_all_are_close():
    weighted = [(_point(0.1 * i, 0.1 * i), 0.90 - 0.01 * i) for i in range(8)]
    kept = salient_neighbors(weighted)
    assert len(kept) == 5
    assert kept[0][1] == 0.90


def test_salient_neighbors_returns_points_paired_with_their_similarity():
    top = _point(0.3, 0.3)
    weighted = [(_point(0.9, 0.9), 0.2), (top, 0.95)]
    kept = salient_neighbors(weighted)
    assert kept[0][0] is top
    assert kept[0][1] == 0.95
