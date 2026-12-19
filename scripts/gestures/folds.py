"""Small, dependency-free helpers for deterministic person-level validation folds."""


def folds(people, k=3):
    """Return sorted unique people in `k` deterministic, near-equal folds."""
    if k < 1:
        raise ValueError('k must be positive')
    ordered = sorted(set(people))
    return tuple(tuple(ordered[index::k]) for index in range(k))
