"""Checks for the parts you write. Each one is skipped until its function exists."""
import os

from conftest import todo
from mapf import assign, cbs, io, prioritized, space_time_astar, validate

HERE = os.path.dirname(os.path.abspath(__file__))


def test_load_map_and_scen():
    grid = todo(io.load_map, os.path.join(HERE, "data", "tiny.map"))
    assert (grid.height, grid.width) == (4, 5) and grid.free_cells() == 17
    pairs = todo(io.load_scen, os.path.join(HERE, "data", "tiny.scen"), 2)
    assert pairs == [((0, 0), (3, 4)), ((3, 0), (0, 4))]


def test_space_time_astar(grid):
    path = todo(space_time_astar.plan, grid, (0, 0), (0, 4), 0, [])
    assert len(path) - 1 == 10 and path[0] == (0, 0) and path[-1] == (0, 4)
    blocked = todo(space_time_astar.plan, grid, (0, 0), (0, 4), 0, [{"agent": 0, "loc": [(3, 2)], "t": 5}])
    assert len(blocked) - 1 == 11 and blocked[5] != (3, 2)


def _solve(fn, grid, **kw):
    starts, goals = [(0, 0), (0, 4)], [(0, 4), (0, 0)]
    paths = todo(fn, grid, starts, goals, **kw)
    assert paths and validate.check(grid, starts, goals, paths) == []
    return paths


def test_prioritized(grid):
    _solve(prioritized.prioritized, grid)


def test_cbs_optimal(grid):
    assert validate.sum_of_costs(_solve(cbs.cbs, grid)) == 23


def test_ecbs_bounded(grid):
    assert validate.sum_of_costs(_solve(cbs.cbs, grid, w=1.5)) <= 1.5 * 23


def test_assignment():
    cost = [[4, 1, 3], [2, 0, 5], [3, 2, 2]]
    best = todo(assign.hungarian, cost)
    assert sum(cost[i][j] for i, j in enumerate(best)) == 5
    greedy = todo(assign.auction, cost)
    assert sorted(greedy) == [0, 1, 2]
