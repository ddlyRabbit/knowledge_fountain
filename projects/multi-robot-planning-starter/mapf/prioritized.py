"""Lectures 2 and 4: prioritized planning, and priority-based search (PBS)."""
from .io import Cell, Grid


def prioritized(grid: Grid, starts: list[Cell], goals: list[Cell], order: list[int] | None = None):
    """TODO (Lecture 2): plan agents one by one in `order`; later agents avoid earlier paths.
    Return a list of paths, or None if some agent finds no path."""
    raise NotImplementedError


def pbs(grid: Grid, starts: list[Cell], goals: list[Cell]):
    """TODO (Lecture 4): search over priority orders, branching on the order of two colliding agents."""
    raise NotImplementedError
