# Waypoint: an indoor rover in C++20

Build one C++20 project: a simulated indoor rover that plans a route through a known classroom, estimates its position from motion and occasional position readings, and follows the route one cell at a time. The point is to see how mapping, estimation, planning, and control fit together, and to make the result easy to verify: you can rerun it from a clean checkout and draw the rover’s actual path from its recorded trace. There is no hardware, network, or third-party runtime dependency.

## Run the reference

From this directory, with a compiler that supports C++20:

```sh
c++ -std=c++20 -O2 -Wall -Wextra -Wpedantic main.cpp -o waypoint
c++ -std=c++20 -O2 -Wall -Wextra -Wpedantic tests.cpp -o waypoint-tests
./waypoint-tests
./waypoint nominal
./waypoint missing-fixes
./waypoint blocked
```

The first two runs end with `GOAL REACHED` after nine moves. In `missing-fixes`, two early position readings are withheld: the uncertainty grows and then falls when observations resume. The blocked floor plan returns `NO ROUTE` with no move recorded. A blocked run is an expected test scenario, not a program failure.

To see whether a run is repeatable, write two traces and compare them:

```sh
./waypoint missing-fixes > trace-a.csv
./waypoint missing-fixes > trace-b.csv
diff -u trace-a.csv trace-b.csv
```

The final line is a status message; the header and preceding rows are CSV. Repeating a run is not the same as replaying recorded sensor inputs. The Day 19 replay exercise asks you to implement **input** replay as an extension.

## Build it in order

Use one repository and one floor-plan fixture. The reference is a runnable baseline, not a complete solution to every Build exercise. Try the checkpoints before reading the corresponding implementation.

| Day | Add to the same project | Evidence to keep |
| --- | --- | --- |
| 8 | Project scaffold with an app target, test target and one room fixture. | Clean build and first passing test. |
| 9–11 | Define cell coordinates, implement a bounded occupancy grid, then add a discrete simulator tick and a one-cell command. | Coordinate round trips, wall and boundary cases, and a trace for a legal move. |
| 12–14 | Build a typed bounded queue for tick events, compare it with an SPSC queue, and log a versioned tick record. | Overflow and shutdown tests, wrap-around tests, a benchmark, and portable byte fixtures. Keep the demo single-threaded until the tests pass. |
| 15–16 | Compare odometry-only with predict/correct position estimates. Remove two scheduled readings, then resume them. | Compare error against simulated truth and explain variance before and after correction. Treat the nonlinear reading as a separate small experiment, not a second estimator required to finish the rover. |
| 17–18 | Plan a shortest grid route, then have the simulated rover follow it one cell at a time. | Test a detour, unreachable goal, and already-at-goal; show that the reference room takes nine legal moves. Compare other planners and controllers in Read/Watch. |
| 19 | Wire simulator, estimator, planner, and recorder together. Extend the baseline with input replay. | Record timestamped simulated tick inputs with a schema version; reload the trace and compare resulting route, pose, and terminal state. Keep ROS 2 as a separate teaching lab, not a dependency. |
| 20–21 | Fix one reproducible defect and publish a tagged, runnable project. | Clean-checkout instructions, passing test output, run traces from all three scenarios, a route SVG, and two short design decisions. |

### Day 21: Draw the run

Use C++ to write a standalone `waypoint.svg` from the existing room fixture and the `x,y` positions in a successful run trace. The trace begins after the first move, so prepend the start cell before drawing the path. Draw the walls, label the start and goal, and connect the recorded cell centers in tick order. Open the SVG in a browser and confirm that the nominal run shows nine moves, matching the trace. This replaces the portfolio diagram; there is no chart, animation, or simulator change required.

## Model limits

The input floor plan is known in advance. Sensor fixes and odometry errors are scripted, and the estimator treats the two axes independently. The simulator has full ground truth and rejects any step that would enter a wall or differ from the intended waypoint. This is a toy regression fixture, not a realistic perception model, a vehicle safety guarantee, or a hardware controller. Once the basic project works, change one assumption and write a test that makes the effect visible.
