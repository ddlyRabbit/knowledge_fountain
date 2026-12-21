"""Mean and spread of LSMART stats, one row per folder and robot count.

    python capstone/summarize.py results/baseline results/window40

Files are named n<robots>_s<seed>.json (any other name is grouped by folder).
"""
import glob
import json
import os
import re
import statistics
import sys

KEYS = ["throughput", "total_finished_tasks", "cpu_runtime", "n_planner_invokes", "n_rule_based_calls", "congested"]


def rows(folder):
    groups = {}
    for f in sorted(glob.glob(os.path.join(folder, "*.json"))):
        m = re.search(r"n(\d+)_s(\d+)", os.path.basename(f))
        groups.setdefault(m.group(1) if m else "-", []).append(json.load(open(f)))
    for n, runs in sorted(groups.items(), key=lambda kv: (kv[0] == "-", int(kv[0]) if kv[0].isdigit() else 0)):
        out = {"run": os.path.basename(folder.rstrip("/")), "robots": n, "seeds": len(runs)}
        for k in KEYS:
            vals = [float(r[k]) for r in runs if k in r]
            if not vals:
                continue
            mean = statistics.mean(vals)
            sd = statistics.stdev(vals) if len(vals) > 1 else 0.0
            out[k] = f"{mean:.3f} ± {sd:.3f}" if k != "congested" else f"{int(sum(vals))}/{len(vals)}"
        yield out


def main(folders):
    table = [r for f in folders for r in rows(f)]
    if not table:
        sys.exit(f"No stats files in {folders}. Did the runs finish? Check that results/ is writable.")
    cols = ["run", "robots", "seeds"] + [k for k in KEYS if any(k in r for r in table)]
    width = {c: max(len(c), *(len(str(r.get(c, ""))) for r in table)) for c in cols}
    print("  ".join(c.ljust(width[c]) for c in cols))
    for r in table:
        print("  ".join(str(r.get(c, "")).ljust(width[c]) for c in cols))


if __name__ == "__main__":
    main(sys.argv[1:] or ["results/baseline"])
