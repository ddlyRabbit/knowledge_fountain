#!/usr/bin/env bash
# Checks every part of the course setup and prints PASS or FAIL for each.
# ./mrp smoke            all checks (the LSMART run takes about 1 minute,
#                        several minutes on Apple silicon)
# ./mrp smoke --quick    skip the LSMART run
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
quick=0; [ "${1:-}" = "--quick" ] && quick=1
fails=0
check() {  # check "name" command...
  local name="$1"; shift
  printf '%-44s' "$name"
  if out=$("$@" 2>&1); then echo "PASS  $(tail -n1 <<<"$out")"
  else echo "FAIL"; sed 's/^/    /' <<<"$out" | tail -n 15; fails=$((fails+1)); fi
}
dev() { docker compose exec -T dev bash -lc "$*"; }

[ -n "$(docker compose ps -q dev 2>/dev/null)" ] || docker compose up -d dev >/dev/null

check "Container is up (C++ and Python)" dev 'echo "$(g++ --version | head -1); $(python --version)"'
check "LaCAM3: 50 agents on random-32-32-10" dev \
  'cd /tmp && lacam3 -m $MRP_HOME/lacam3/assets/random-32-32-10.map -i $MRP_HOME/lacam3/assets/random-32-32-10-random-1.scen -N 50 -t 2 -o /tmp/lacam.txt >/dev/null && grep -E "^(solved|soc|comp_time)=" /tmp/lacam.txt | tr "\n" " " && grep -q "^solved=1" /tmp/lacam.txt'
check "libMultiRobotPlanning: CBS on 8x8 example" dev \
  'cd /tmp && mrp-cbs -i $MRP_HOME/libMultiRobotPlanning/benchmark/8x8_obst12/map_8by8_obst12_agents4_ex0.yaml -o /tmp/cbs.yaml >/dev/null && grep -E "cost|makespan" /tmp/cbs.yaml | tr "\n" " "'
check "RVO2: Circle example" dev 'cd /tmp && timeout 60 $MRP_HOME/RVO2/build/examples/Circle >/dev/null && echo ran'
check "LoRR Start-Kit: 100 steps" dev \
  'cd $MRP_HOME/Start-Kit && timeout 120 lorr-lifelong -i ./example_problems/random.domain/random-example_400.json -o /tmp/lorr.json -s 100 -c 3 >/dev/null 2>&1 && python -c "import json;d=json.load(open(\"/tmp/lorr.json\"));print(\"tasks finished:\",d[\"numTaskFinished\"])"'
check "Python MARL stack imports" dev \
  'python -c "import torch,numpy,scipy,gymnasium,lbforaging,rware,pogema,vmas,pettingzoo,marlbase;print(\"torch\",torch.__version__,\"numpy\",numpy.__version__)"'
check "Level-Based Foraging env steps" dev \
  'python -c "import gymnasium as gym,lbforaging;e=gym.make(\"Foraging-8x8-2p-3f-v3\");e.reset(seed=0);e.step(e.action_space.sample());print(\"ok\")"'
check "MARL exercise: tabular IQL imports" dev 'cd $MRP_HOME/marl-book-exercises/tabular_marl && python -c "import matrix_game,utils;print(\"ok\")"'
check "MARL codebase: 20k steps of IA2C on LBF" dev \
  'cd $MRP_HOME/marl-book-exercises/marl-book-codebase/marlbase && timeout 600 python run.py +algorithm=ia2c env.name="lbforaging:Foraging-8x8-2p-3f-v3" env.time_limit=25 algorithm.total_steps=20000 algorithm.eval_episodes=10 hydra.run.dir=/tmp/smoke_ia2c >/dev/null 2>&1 && echo "results.csv rows: $(($(wc -l < /tmp/smoke_ia2c/results.csv)-1))"'
check "Starter tests (pytest)" dev 'pytest -q tests 2>&1 | tail -n1'

if [ "$quick" = 0 ]; then
  check "LSMART: 100 robots, 1000 ticks" ./mrp lsmart smoke/lsmart_n100 --num_agents=100 --sim_duration=1000 --seed=1
  check "LSMART stats file" dev 'python capstone/summarize.py results/smoke'
fi

echo
if [ "$fails" = 0 ]; then echo "All checks passed."; else echo "$fails check(s) failed. See README.md, section If something fails."; fi
exit "$fails"
