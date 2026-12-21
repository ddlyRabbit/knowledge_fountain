"""Tests for the code that comes ready to use."""
from mapf import validate


def test_grid(grid):
    assert grid.free((0, 0)) and not grid.free((0, 2)) and not grid.free((9, 9))
    assert sorted(grid.neighbors((3, 2))) == [(3, 1), (3, 3)]
    assert grid.free_cells() == 17


def test_vertex_and_edge_conflicts():
    a = [(0, 0), (0, 1)]
    b = [(0, 1), (0, 0)]
    kinds = {c[0] for c in validate.conflicts([a, b])}
    assert kinds == {"edge"}
    assert validate.conflicts([[(0, 0), (1, 0)], [(2, 0), (1, 0)]])[0][0] == "vertex"


def test_waiting_at_goal_counts_as_occupied():
    parked = [(3, 0)]
    passer = [(2, 0), (3, 0), (3, 1)]
    assert validate.conflicts([parked, passer])


def test_k_robust():
    a = [(3, 0), (3, 1), (3, 2)]
    b = [(2, 0), (3, 0), (2, 0)]
    assert not [c for c in validate.conflicts([a, [(1, 1)]], k=1)]
    assert any(c[0] == "k-delay" for c in validate.conflicts([a, b], k=1))


def test_check_and_costs(grid):
    paths = [[(0, 0), (1, 0), (2, 0), (3, 0)], [(0, 4), (0, 4)]]
    assert validate.check(grid, [(0, 0), (0, 4)], [(3, 0), (0, 4)], paths) == []
    assert validate.sum_of_costs(paths) == 3
    assert validate.makespan(paths) == 3
    assert validate.check(grid, [(0, 0)], [(0, 3)], [[(0, 0), (0, 1), (0, 2), (0, 3)]])
