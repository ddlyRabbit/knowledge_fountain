"""Lectures 2, 3, 8 and 19: conflict-based search and its variants.

One function covers all of them so you can compare like with like:
  w = 1.0, k = 0  -> CBS (Lecture 2)
  w > 1.0         -> ECBS with a focal list ordered by number of conflicts (Lecture 3)
  k > 0           -> k-robust CBS (Lecture 8)
  choose          -> which conflict to split on (Lecture 19)
"""
from .io import Cell, Grid


def first_conflict(conflicts: list[tuple]) -> tuple:
    return conflicts[0]


def earliest_conflict(conflicts: list[tuple]) -> tuple:
    return min(conflicts, key=lambda c: c[-1])


def cbs(grid: Grid, starts: list[Cell], goals: list[Cell], w: float = 1.0, k: int = 0,
        choose=first_conflict, stats: dict | None = None):
    """TODO: return a list of paths, or None. Count high-level nodes expanded in stats["nodes"]."""
    raise NotImplementedError
