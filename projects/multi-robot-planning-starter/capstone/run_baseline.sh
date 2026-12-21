#!/usr/bin/env bash
# Capstone 1: LSMART baseline on kiva_large_w_mode, seeds 1 to 3.
#   ./capstone/run_baseline.sh            100, 200 and 300 robots
#   ./capstone/run_baseline.sh 100        one robot count
#   JOBS=3 ./capstone/run_baseline.sh     run three at once (each LSMART run uses about one core)
# Results go to results/baseline/n<robots>_s<seed>.json. Then: ./mrp run python capstone/summarize.py results/baseline
set -euo pipefail
cd "$(dirname "$0")/.."
if [ $# -gt 0 ]; then counts=("$@"); else counts=(100 200 300); fi
jobs="${JOBS:-1}"
for n in "${counts[@]}"; do
  for seed in 1 2 3; do
    echo "./mrp lsmart baseline/n${n}_s${seed} --num_agents=$n --sim_duration=6000 --seed=$seed"
  done
done | xargs -P "$jobs" -I{} bash -c '{} >/dev/null 2>&1 && echo "done: {}" || echo "FAILED: {}"'
echo "Summary:"
./mrp run python capstone/summarize.py results/baseline
