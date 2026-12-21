"""Given: run solvers on the same instances with the same time limit, and write a CSV.

Lecture 5 asks for a fair comparison: identical instances, identical timeout.

    from mapf import bench, io
    grid = io.load_map("maps/random-32-32-10.map")
    rows = bench.run({"cbs": my_cbs}, grid, "maps/random-32-32-10-random-1.scen",
                     agent_counts=[10, 20, 30], timeout=60)
    bench.write_csv(rows, "results/lecture05.csv")

A solver is a function solver(grid, starts, goals) -> list of paths, or None if it gives up.
Each run happens in a separate process, so a solver that hangs is stopped at the timeout.
"""
import csv
import multiprocessing as mp
import time

from . import io, validate


def _worker(solver, grid, starts, goals, q):
    t0 = time.perf_counter()
    paths = solver(grid, starts, goals)
    q.put((paths, time.perf_counter() - t0))


def run_one(solver, grid, starts, goals, timeout: float) -> dict:
    q = mp.Queue()
    proc = mp.Process(target=_worker, args=(solver, grid, starts, goals, q))
    proc.start()
    proc.join(timeout)
    if proc.is_alive():
        proc.terminate(); proc.join()
        return {"solved": False, "runtime_s": timeout, "soc": "", "makespan": "", "valid": ""}
    paths, secs = q.get() if not q.empty() else (None, timeout)
    if not paths:
        return {"solved": False, "runtime_s": round(secs, 4), "soc": "", "makespan": "", "valid": ""}
    ok = not validate.check(grid, starts, goals, paths)
    return {"solved": True, "runtime_s": round(secs, 4), "soc": validate.sum_of_costs(paths),
            "makespan": validate.makespan(paths), "valid": ok}


def run(solvers: dict, grid: io.Grid, scen_path: str, agent_counts, timeout: float = 60) -> list[dict]:
    pairs = io.load_scen(scen_path)
    rows = []
    for n in agent_counts:
        starts, goals = [s for s, _ in pairs[:n]], [g for _, g in pairs[:n]]
        for name, solver in solvers.items():
            rows.append({"solver": name, "agents": n, "timeout_s": timeout, **run_one(solver, grid, starts, goals, timeout)})
            print(rows[-1])
    return rows


def write_csv(rows: list[dict], path: str):
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader(); w.writerows(rows)
