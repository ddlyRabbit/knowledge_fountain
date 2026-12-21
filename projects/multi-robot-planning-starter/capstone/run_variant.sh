#!/usr/bin/env bash
# Capstone 2: one changed setting, same map and seeds as the baseline.
#   ./capstone/run_variant.sh window40 100 --planning_window=40
#   ./capstone/run_variant.sh tick40   100 --sim_window_tick=40
# Write every option as --name=value. Results go to results/<name>/.
set -euo pipefail
cd "$(dirname "$0")/.."
name="${1:?usage: run_variant.sh NAME ROBOTS --option=value ...}"; n="${2:?robots}"; shift 2
jobs="${JOBS:-1}"
for seed in 1 2 3; do
  echo "./mrp lsmart $name/n${n}_s${seed} --num_agents=$n --sim_duration=6000 --seed=$seed $*"
done | xargs -P "$jobs" -I{} bash -c '{} >/dev/null 2>&1 && echo "done: {}" || echo "FAILED: {}"'
./mrp run python capstone/summarize.py "results/baseline" "results/$name"
