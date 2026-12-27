import numpy as np
from groundwork_worker.tasks.relate import nearest_pairs


def test_every_claim_meets_its_nearest_claim_in_each_other_document():
    similarity = np.array(
        [
            [1.0, 0.9, 0.3, 0.5],
            [0.9, 1.0, 0.4, 0.2],
            [0.3, 0.4, 1.0, 0.1],
            [0.5, 0.2, 0.1, 1.0],
        ]
    )
    assert nearest_pairs(similarity, ["a", "a", "b", "b"]) == [(0, 3), (1, 2)]


def test_one_document_has_no_pairs():
    assert nearest_pairs(np.ones((3, 3)), ["a", "a", "a"]) == []
