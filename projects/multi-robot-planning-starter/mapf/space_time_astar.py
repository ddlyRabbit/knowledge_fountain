"""Lecture 1: space-time A* for one agent under constraints.

A constraint forbids a move at a time:
    {"agent": i, "loc": [cell], "t": t}          vertex: agent i may not be in cell at t
    {"agent": i, "loc": [a, b], "t": t}          edge: agent i may not move a->b arriving at t
    {"agent": i, "loc": [cell], "t": t, "from_t": True}   (optional) from t on, e.g. for goals
"""
from .io import Cell, Grid


def heuristic(grid: Grid, goal: Cell) -> dict[Cell, int]:
    """TODO: true distances to goal from every free cell (backward BFS)."""
    raise NotImplementedError


def plan(grid: Grid, start: Cell, goal: Cell, agent: int, constraints: list[dict], max_t: int = 1000) -> list[Cell] | None:
    """TODO: shortest path from start to goal that breaks none of this agent's constraints.

    States are (cell, t); actions are the four moves and wait. The agent may only
    stop at the goal once no constraint forbids it from staying there later.
    """
    raise NotImplementedError
