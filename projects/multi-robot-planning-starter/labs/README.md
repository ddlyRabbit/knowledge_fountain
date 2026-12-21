# Labs

One folder per course day. Each README says the language, what is already in the container, and a first command. Run commands inside `./mrp shell`, where this repository is /work and the prebuilt lab code is under `$MRP_HOME` (/opt/mrp).

| Folder | Day | Build | Language | Tools in the container |
|---|---|---|---|---|
| [l00](l00/) | Lecture 0 | Read a benchmark | Python | mapf/io.py (load_map, load_scen), mapf/viz.py |
| [l01](l01/) | Lecture 1 | Space-time A* | Python | the MAPF class project handout (download it from https://idm-lab.org/project-p/project-content.html and unzip it into labs/l01/handout), or mapf/space_time_astar.py |
| [l02](l02/) | Lecture 2 | Prioritized planning and CBS | Python | the class project handout, or mapf/prioritized.py and mapf/cbs.py |
| [l03](l03/) | Lecture 3 | ECBS | Python and C++ | mapf/cbs.py with w > 1 |
| [l04](l04/) | Lecture 4 | Random orders and PBS | Python | mapf/prioritized.py (prioritized with an order, pbs) |
| [l05](l05/) | Lecture 5 | Fair solver comparison and LaCAM3 | C++ and Python | LaCAM3 is built as lacam3 |
| [l06](l06/) | Lecture 6 | Task allocation | Python | mapf/assign.py (cost_matrix, hungarian, auction) |
| [l07](l07/) | Lecture 7 | Combined task and path planning | C++ and Python | libMultiRobotPlanning's CBS-TA and ECBS-TA are built as mrp-cbs_ta and mrp-ecbs_ta |
| [l08](l08/) | Lecture 8 | k-robust CBS | Python | mapf/cbs.py with k > 0 |
| [l09](l09/) | Lecture 9 | Watch LSMART execute | Docker (LSMART image) | ./mrp viz --num_agents=50, then open http://localhost:3000 |
| [l10](l10/) | Lecture 10 | db-CBS (optional) | C++ | not in the course container: db-CBS needs its own heavy setup (see its repository). The written comparison needs nothing extra. |
| [l11](l11/) | Lecture 11 | No build | - | - |
| [l12](l12/) | Lecture 12 | ORCA deadlocks | C++ and Python | RVO2 is built in $MRP_HOME/RVO2 (examples in $MRP_HOME/RVO2/build/examples) |
| [l13](l13/) | Lecture 13 | GCBF+ | Python (JAX) | not in the course container yet: GCBF+ pins its own JAX stack. Follow its README in a separate environment. |
| [l14](l14/) | Lecture 14 | No build | - | - |
| [l15](l15/) | Lecture 15 | Planning window in LSMART | Docker (LSMART image) | ./capstone/run_variant.sh window40 150 --planning_window=40 |
| [l16](l16/) | Lecture 16 | When to replan in LSMART | Docker (LSMART image) | ./capstone/run_variant.sh tick40 100 --sim_window_tick=40 |
| [l17](l17/) | Lecture 17 | Independent Q-learning | Python | $MRP_HOME/marl-book-exercises/tabular_marl |
| [l18](l18/) | Lecture 18 | Centralised critic | Python | the MARL textbook codebase (marlbase) with Level-Based Foraging |
| [l18b](l18b/) | Lecture 18 lab | VDN and QMIX | Python | marlbase: algorithm=idqn, vdn, qmix |
| [l19](l19/) | Lecture 19 | Which conflict to split | Python | mapf/cbs.py (choose=first_conflict or earliest_conflict, stats['nodes']) |
| [l20](l20/) | Applications | No build | - | - |
