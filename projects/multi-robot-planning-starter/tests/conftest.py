import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from mapf.io import Grid  # noqa: E402

# A 4x5 map with a wall in the middle column (one gap at the bottom).
ROWS = [
    "..@..",
    "..@..",
    "..@..",
    ".....",
]


@pytest.fixture
def grid():
    return Grid(height=len(ROWS), width=len(ROWS[0]), rows=ROWS)


def todo(fn, *args, **kw):
    """Call a stub; skip the test until you have written it."""
    try:
        return fn(*args, **kw)
    except NotImplementedError:
        pytest.skip(f"{fn.__module__}.{fn.__name__} is not written yet")
