"""Given: check a MAPF solution and compute its cost. Use it on every solver you write."""
from .io import Cell, Grid


def at(path: list[Cell], t: int) -> Cell:
    """Where an agent is at time t (it waits at its last cell forever)."""
    return path[min(t, len(path) - 1)]


def conflicts(paths: list[list[Cell]], k: int = 0) -> list[tuple]:
    """All conflicts between pairs of agents.

    ("vertex", i, j, cell, t): i and j are in the same cell at time t.
    ("edge", i, j, (a, b), t): i moves a->b while j moves b->a between t-1 and t.
    With k > 0 (Lecture 8, k-robust): ("k-delay", i, j, cell, t) when j enters a
    cell that i occupied within the previous k steps.
    """
    out = []
    horizon = max((len(p) for p in paths), default=0)
    for i in range(len(paths)):
        for j in range(i + 1, len(paths)):
            for t in range(horizon):
                a_i, a_j = at(paths[i], t), at(paths[j], t)
                if a_i == a_j:
                    out.append(("vertex", i, j, a_i, t))
                if t > 0 and at(paths[i], t - 1) == a_j and at(paths[j], t - 1) == a_i and a_i != a_j:
                    out.append(("edge", i, j, (at(paths[i], t - 1), a_i), t))
                for d in range(1, k + 1):
                    if t - d >= 0 and (at(paths[i], t - d) == a_j or at(paths[j], t - d) == a_i):
                        out.append(("k-delay", i, j, a_j if at(paths[i], t - d) == a_j else a_i, t))
                        break
    return out


def check(grid: Grid, starts: list[Cell], goals: list[Cell], paths: list[list[Cell]], k: int = 0) -> list[str]:
    """Return a list of problems; an empty list means the solution is valid."""
    errors = []
    if len(paths) != len(starts):
        return [f"{len(paths)} paths for {len(starts)} agents"]
    for i, p in enumerate(paths):
        if not p or p[0] != starts[i]:
            errors.append(f"agent {i} does not start at {starts[i]}")
        elif p[-1] != goals[i]:
            errors.append(f"agent {i} ends at {p[-1]}, not its goal {goals[i]}")
        for t, cell in enumerate(p):
            if not grid.free(cell):
                errors.append(f"agent {i} is in blocked cell {cell} at t={t}")
            if t and cell != p[t - 1] and cell not in grid.neighbors(p[t - 1]):
                errors.append(f"agent {i} jumps {p[t - 1]}->{cell} at t={t}")
    errors += [str(c) for c in conflicts(paths, k)]
    return errors


def sum_of_costs(paths: list[list[Cell]]) -> int:
    """Each agent's cost is the time it last arrives at its goal (trailing waits removed)."""
    total = 0
    for p in paths:
        t = len(p) - 1
        while t > 0 and p[t - 1] == p[-1]:
            t -= 1
        total += t
    return total


def makespan(paths: list[list[Cell]]) -> int:
    return max((len(p) - 1 for p in paths), default=0)
