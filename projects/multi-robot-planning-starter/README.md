# Multi-robot planning: course starter

Everything the Multi-robot planning course's Build tasks need, in one container:

- **C++ labs:** LaCAM3, libMultiRobotPlanning (CBS, ECBS, CBS-TA, SIPP), RVO2 (ORCA) and the League of Robot Runners Start-Kit, built at pinned commits, plus a C++17 toolchain and CMake.
- **Python labs:** Python 3.10 with PyTorch (CPU), NumPy, SciPy, Matplotlib, JupyterLab, the MARL textbook codebase and exercises, Level-Based Foraging, RWARE, POGEMA, VMAS and PettingZoo.
- **Capstone:** the LSMART warehouse simulator, pinned to the image the course was tested with, with scripts that run the baseline and summarize the results.

Your project folder (this repository) is mounted inside the container at `/work`, so you edit files on your own disk with any editor and run them in the container.

## Before you start

- Ubuntu 22.04 or 24.04, or macOS 13 or newer (Intel or Apple silicon). On Windows, use WSL 2 with Ubuntu.
- About 20 GB of free disk and 8 GB of memory.
- On macOS, [Homebrew](https://brew.sh). If you don't have it, install it first with the one command on its home page.

## Step 0: get git and this repository

Ubuntu:

```bash
sudo apt-get update && sudo apt-get install -y git
```

macOS: run `xcode-select --install` and accept the prompt (skip it if `git --version` already works).

Then, in the folder where you keep your projects:

```bash
git clone https://github.com/ddlyRabbit/knowledge_fountain.git
cd knowledge_fountain/projects/multi-robot-planning-starter
```

## Step 1: run the setup script

```bash
./setup.sh
```

It does six things, and you can run it again at any time:

1. Checks that you are on Ubuntu or macOS.
2. Installs Docker if you don't have it. On Ubuntu that is Docker Engine from Docker's own apt repository, and it adds you to the `docker` group. On macOS it is [Colima](https://github.com/abiosoft/colima), a free Docker runtime, started with 4 CPUs, 8 GB of memory and Rosetta on Apple silicon. Run `./setup.sh --docker-desktop` to use Docker Desktop instead, or just have Docker Desktop running and the script uses it.
3. Writes `.env` with your user id, so files the container creates stay yours, and makes `results/` writable for LSMART.
4. Downloads the course container (`ghcr.io/ddlyrabbit/multi-robot-planning`). If that fails, it builds the same container here from `docker/Dockerfile`, which takes a while once. `./setup.sh --build` always builds.
5. Downloads the pinned LSMART image. It is built for Intel, so on Apple silicon it runs under emulation and is slower.
6. Starts the container and runs `scripts/smoke_test.sh`, which prints PASS or FAIL for each part: LaCAM3, CBS, RVO2, the Start-Kit, the Python packages, a short MARL training run, the starter's tests, and a 1000-tick LSMART run with its stats. `./setup.sh --quick` skips the LSMART run.

The last line should say `All checks passed.`

## Every day

```bash
./mrp shell        # a shell in the course container; this folder is /work
./mrp jupyter      # JupyterLab on http://localhost:8888
./mrp test         # the starter's tests
./mrp lsmart NAME --num_agents=100 --seed=1   # one headless LSMART run -> results/NAME.json
./mrp viz --num_agents=50                     # LSMART's browser visualizer on http://localhost:3000
./mrp down         # stop the container
./mrp help         # everything else
```

Without the helper, the same thing is plain Docker Compose: `docker compose up -d dev`, then `docker compose exec dev bash`.

Inside the container, the prebuilt lab code is under `$MRP_HOME` (`/opt/mrp`), and these commands are on the path: `lacam3`, `mrp-cbs`, `mrp-ecbs`, `mrp-cbs_ta`, `mrp-ecbs_ta`, `mrp-sipp`, `mrp-a_star`, `mrp-assignment`, `mrp-mapf_prioritized_sipp` and `lorr-lifelong`.

## What's in this repository

| Path | What it is |
|---|---|
| `labs/` | One folder per course day, each with its language, tools and a first command. The table is in [labs/README.md](labs/README.md). |
| `mapf/` | Shared Python code for the MAPF labs. `validate.py` (conflict checker and costs), `viz.py` (plots and animations) and `bench.py` (same instances, same timeout, CSV out) are ready to use. `io.py`, `space_time_astar.py`, `prioritized.py`, `cbs.py` and `assign.py` are stubs for you to write. |
| `tests/` | Tests for the ready parts, and tests for your parts that are skipped until you write them. Run `./mrp test`. |
| `capstone/` | `run_baseline.sh` (100, 200 and 300 robots, seeds 1 to 3), `run_variant.sh` (one changed setting, same seeds) and `summarize.py` (mean and spread). |
| `results/` | Where every run writes. Not committed. |
| `docker/` | The course container's `Dockerfile` and Python requirements. |
| `compose.yaml` | The course container (`dev`), and LSMART for headless runs (`lsmart`) and the visualizer (`viz`). |
| `.github/workflows/image.yml` | Builds and publishes the course container for Intel and Apple silicon. |

## Languages by lab

Most labs are Python. Lectures 3, 5, 7 and 12 also use prebuilt C++ tools, and Lectures 9, 15, 16 and the capstone use LSMART. Lecture 10 (db-CBS) and Lecture 13 (GCBF+) need their own heavy setups, which this container doesn't include. See [labs/README.md](labs/README.md).

## Capstone

```bash
JOBS=3 ./capstone/run_baseline.sh 100          # seeds 1 to 3 at 100 robots, three at a time
JOBS=3 ./capstone/run_variant.sh window40 100 --planning_window=40
```

`summarize.py` prints mean ± standard deviation over seeds. These are the course's own runs on 21 December 2026 (6000 ticks, seeds 1 to 3; the 300-robot row is seed 1 only), a few columns shown:

```
run       robots  seeds  throughput     total_finished_tasks  cpu_runtime       congested
baseline  100     3      1.492 ± 0.015  895.333 ± 8.963       60.667 ± 0.577    0/3
baseline  200     3      1.226 ± 0.078  735.667 ± 46.972      343.667 ± 13.650  0/3
baseline  300     1      1.052 ± 0.000  631.000 ± 0.000       424.000 ± 0.000   0/1
window40  100     3      1.524 ± 0.028  914.667 ± 17.010      146.333 ± 5.508   0/3
```

Two runs with the same seed can differ by a few tasks, so compare means over seeds.

Write every LSMART option as `--name=value`. With a space instead of `=`, LSMART does not save the stats file.

## If something fails

- **Docker: permission denied on Ubuntu.** Open a new terminal so the `docker` group applies, or log out and in, then run `./setup.sh` again.
- **Too Many Requests from Docker Hub.** Docker Hub limits anonymous downloads. Wait an hour, or create a free Docker account and run `docker login`, then run `./setup.sh` again.
- **LSMART is slow on a Mac.** Expected on Apple silicon: the image is Intel-only. Colima with Rosetta (the default here) is the fastest option. Give Colima more CPUs with `colima stop && colima start --cpu 8 --memory 12 --vm-type vz --vz-rosetta`.
- **No stats file after an LSMART run.** Check that options use `--name=value` and that `results/` is writable (`chmod a+w results`).
- **Port 8888 or 3000 is in use.** Set `JUPYTER_PORT=8890` or `VIZ_PORT=3001` in `.env`.
- **The build stops on a download.** Some networks block `download.pytorch.org`; build with `TORCH_INDEX=https://pypi.org/simple ./setup.sh --build` (a larger image).

## Updating

```bash
git pull
docker compose pull dev
```

## What has been tested

On 21 December 2026, on a fresh Ubuntu 24.04 machine (x86-64), `./setup.sh --build` built the course container, downloaded LSMART and passed all twelve checks. The container also built and ran the lab tools on ARM Linux, which is what Docker runs on Apple silicon. The repository's CI repeats both on every change to this folder.

Not yet tested: `setup.sh` on a Mac (the Colima and Docker Desktop steps), and downloading the published container image, which is published once this starter has its own repository.
