"""Lectures 6 and 7: task allocation with path-distance costs."""
from .io import Cell, Grid


def cost_matrix(grid: Grid, robots: list[Cell], tasks: list[Cell]) -> list[list[int]]:
    """TODO: cost[i][j] = shortest-path distance from robot i to task j (reuse your BFS)."""
    raise NotImplementedError


def hungarian(cost: list[list[int]]) -> list[int]:
    """TODO: optimal assignment; task index per robot. scipy.optimize.linear_sum_assignment does the work."""
    raise NotImplementedError


def auction(cost: list[list[int]]) -> list[int]:
    """TODO: single-item auction: each round, the cheapest remaining (robot, task) pair wins."""
    raise NotImplementedError
