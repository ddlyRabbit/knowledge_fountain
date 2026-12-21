"""Lecture 0: read MovingAI MAPF benchmark files (https://movingai.com/benchmarks/mapf.html).

.map format:
    type octile
    height H
    width W
    map
    <H lines of W characters>; '.' and 'G' are free, everything else is blocked.

.scen format: a "version 1" line, then one agent per line, tab separated:
    bucket  map_name  width  height  start_x  start_y  goal_x  goal_y  optimal_length
x is the column and y is the row.
"""
from dataclasses import dataclass

Cell = tuple[int, int]


@dataclass
class Grid:
    height: int
    width: int
    rows: list[str]  # the map lines as read

    def free(self, cell: Cell) -> bool:
        r, c = cell
        return 0 <= r < self.height and 0 <= c < self.width and self.rows[r][c] in ".G"

    def neighbors(self, cell: Cell) -> list[Cell]:
        """Free 4-connected neighbors. Add `cell` itself if you also want 'wait'."""
        r, c = cell
        return [n for n in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)) if self.free(n)]

    def free_cells(self) -> int:
        return sum(ch in ".G" for row in self.rows for ch in row)


def load_map(path: str) -> Grid:
    """TODO (Lecture 0): parse a .map file into a Grid."""
    raise NotImplementedError


def load_scen(path: str, n: int | None = None) -> list[tuple[Cell, Cell]]:
    """TODO (Lecture 0): return the first n (start, goal) pairs as (row, col) cells."""
    raise NotImplementedError
