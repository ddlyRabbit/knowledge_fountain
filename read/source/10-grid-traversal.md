# Occupancy grids and ray traversal: turning a lidar beam into map cells

A small robot stands in a room with a 2D lidar. One beam leaves the sensor, travels 3.7 metres and reflects off a wall. That single reading says two things. The cell where the beam stopped is probably occupied. Every cell the beam passed through on the way is probably free. An occupancy grid is the data structure that collects thousands of such readings into a map, and ray traversal is the algorithm that decides which cells a beam actually crossed.

Both halves are classic places for quiet bugs: a sign error in a coordinate conversion, a row-major index with x and y swapped, or a line algorithm that skips the corner cell a beam clipped. This lesson builds both halves in plain C++20 and tests them on a fixture small enough to check by eye.

## Three coordinate systems

```text
world (metres)          grid (cells)             memory (row-major)
y                        iy
^                        ^                        index = iy * width + ix
|   . robot (-0.75,-0.75)|  [0,0] [1,0] ...
|                        |
+------> x               +------> ix              [row 0][row 1][row 2] ...
origin = map corner      resolution = 0.5 m       one std::vector<float>
```

A grid needs three numbers to connect the world to cells: the world position of its corner (the *origin*), the size of one square cell (the *resolution*), and its width and height in cells. ROS uses the same convention in `nav_msgs/OccupancyGrid`: the origin is the world pose of the bottom-left corner of cell (0,0), and the data is stored row by row, starting with (0,0).

The conversion from metres to a cell index is `floor((x - origin_x) / resolution)`. Use `std::floor`, not a plain cast to `int`. A cast truncates toward zero, so a point 0.1 m outside the map's left edge gives `-0.2`, which truncates to cell 0 and silently lands inside the map. `floor` gives -1, which the bounds check rejects.

Store each cell's belief as **log-odds** rather than a probability. The log-odds of p is log(p / (1 − p)). Zero means unknown, positive values mean occupied and negative values mean free. A new observation becomes a simple addition: add a positive constant for a hit and a negative one for a pass-through. Clamp the value so the map can still change its mind if a door opens later.

## Which cells did the beam cross?

Bresenham's line algorithm picks one cell per step along the longer axis. That is ideal for drawing lines on a screen, but a beam that clips the corner of a cell can pass through that cell without Bresenham choosing it. If that cell holds an obstacle, the map never learns that the beam went near it.

Amanatides and Woo's traversal (1987) visits every cell the segment passes through, in order. The idea is to track, for each axis, how far along the segment you must travel to reach the next vertical or horizontal grid line:

```text
          |       |       |
     -----+-------+-------+----
          |   ●---|---    |      t_max_x: distance (as a fraction of the beam)
          |       |   `---|--●     to the next vertical line
     -----+-------+-------+----  t_max_y: same for the next horizontal line
          |       |       |      step into whichever boundary comes first
```

At each step, cross whichever boundary comes first, move one cell in that direction, and push that axis's next boundary one cell further on (`t_delta`). No square roots and no rounding of the line equation are needed. It works for any direction, and in 3D you add a third axis for voxels.

## Build it

Save as `grid.cpp`. The `traverse` function takes a callback, so the same traversal can mark free cells, check for collisions or draw a debug image.

```cpp
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <limits>
#include <optional>
#include <vector>

struct Cell { int ix; int iy; };

class OccupancyGrid {
public:
    OccupancyGrid(int width, int height, double resolution_m,
                  double origin_x_m, double origin_y_m)
        : width_{width}, height_{height}, res_{resolution_m},
          ox_{origin_x_m}, oy_{origin_y_m},
          log_odds_(static_cast<std::size_t>(width) * height, 0.0f) {}

    // World metres -> cell. Floor, not truncation: -0.05 m is cell -1.
    std::optional<Cell> world_to_cell(double x, double y) const {
        const int ix = static_cast<int>(std::floor((x - ox_) / res_));
        const int iy = static_cast<int>(std::floor((y - oy_) / res_));
        if (ix < 0 || iy < 0 || ix >= width_ || iy >= height_)
            return std::nullopt;
        return Cell{ix, iy};
    }

    void update(Cell c, float delta) {
        float& l = log_odds_[index(c)];
        l = std::clamp(l + delta, -kClamp, kClamp);
    }

    char glyph(Cell c) const {
        const float l = log_odds_[index(c)];
        return l > 0.5f ? '#' : (l < -0.2f ? '.' : '?');
    }

    int width() const noexcept { return width_; }
    int height() const noexcept { return height_; }
    double resolution() const noexcept { return res_; }
    double origin_x() const noexcept { return ox_; }
    double origin_y() const noexcept { return oy_; }

private:
    static constexpr float kClamp = 4.0f;
    std::size_t index(Cell c) const {   // row-major: y selects the row
        return static_cast<std::size_t>(c.iy) * width_ + c.ix;
    }
    int width_, height_;
    double res_, ox_, oy_;
    std::vector<float> log_odds_;
};

// Amanatides & Woo: visit every cell the segment passes through, in order.
template<class Visit>
void traverse(const OccupancyGrid& g, double x0, double y0,
              double x1, double y1, Visit visit) {
    auto start = g.world_to_cell(x0, y0);
    auto end = g.world_to_cell(x1, y1);
    if (!start || !end) return;   // keep the example simple: no clipping
    int ix = start->ix, iy = start->iy;
    const double dx = x1 - x0, dy = y1 - y0;
    const int step_x = dx > 0 ? 1 : -1, step_y = dy > 0 ? 1 : -1;
    constexpr double inf = std::numeric_limits<double>::infinity();
    const double r = g.resolution();
    // Parametric t in [0,1] along the segment.
    auto first_boundary = [&](double p0, double origin, int i, int step) {
        return origin + (step > 0 ? i + 1 : i) * r - p0;
    };
    double t_max_x = dx != 0 ? first_boundary(x0, g.origin_x(), ix, step_x) / dx : inf;
    double t_max_y = dy != 0 ? first_boundary(y0, g.origin_y(), iy, step_y) / dy : inf;
    const double t_delta_x = dx != 0 ? r / std::abs(dx) : inf;
    const double t_delta_y = dy != 0 ? r / std::abs(dy) : inf;

    const int max_steps = std::abs(end->ix - ix) + std::abs(end->iy - iy);
    for (int n = 0; n <= max_steps; ++n) {
        visit(Cell{ix, iy});
        if (ix == end->ix && iy == end->iy) return;
        // Do not cross a boundary once its axis has reached the endpoint cell.
        // This also handles an exact endpoint on a mixed-direction corner.
        if (ix != end->ix && (iy == end->iy || t_max_x < t_max_y)) {
            ix += step_x; t_max_x += t_delta_x;
        } else {
            iy += step_y; t_max_y += t_delta_y;
        }
    }
}

void integrate_beam(OccupancyGrid& g, double sx, double sy,
                    double hx, double hy) {
    const auto hit = g.world_to_cell(hx, hy);
    traverse(g, sx, sy, hx, hy, [&](Cell c) {
        const bool is_hit = hit && c.ix == hit->ix && c.iy == hit->iy;
        g.update(c, is_hit ? 0.85f : -0.4f);
    });
}

int main() {
    OccupancyGrid grid(8, 5, 0.5, -1.0, -1.0);   // 4 m x 2.5 m, 0.5 m cells
    const double sx = -0.75, sy = -0.75;          // sensor in cell (0,0)
    integrate_beam(grid, sx, sy, 2.6, 0.9);       // hit at cell (7,3)
    integrate_beam(grid, sx, sy, 2.6, 0.9);       // same beam again
    integrate_beam(grid, sx, sy, 0.3, 1.3);       // hit at cell (2,4)

    for (int iy = grid.height() - 1; iy >= 0; --iy) {
        for (int ix = 0; ix < grid.width(); ++ix)
            std::cout << grid.glyph({ix, iy});
        std::cout << '\n';
    }
    const auto c = grid.world_to_cell(-0.01, -0.01);
    std::cout << "(-0.01, -0.01) m -> cell (" << c->ix << ',' << c->iy << ")\n"
              << std::boolalpha << "(-1.1, 0) m inside? "
              << grid.world_to_cell(-1.1, 0.0).has_value() << '\n';
}
```

Compile with sanitizers on, because index arithmetic is exactly where they help:

```sh
g++ -std=c++20 -Wall -Wextra -Wpedantic -fsanitize=address,undefined grid.cpp -o grid
./grid
```

Expected output, printed with the top row first so y points up as in the world picture:

```text
??#?????
?..??..#
?.?...??
....????
..??????
(-0.01, -0.01) m -> cell (1,1)
(-1.1, 0) m inside? false
```

`#` is occupied, `.` is free and `?` is still unknown. The first beam crosses from cell (0,0) to its hit at (7,3), and every cell it passed through is now free. It was observed twice, so those cells are more confidently free. The second beam ends at (2,4) on the top row. The last line shows `floor` rejecting a point just outside the left edge; a truncating cast would have accepted it as cell 0.

## Details that decide whether the map is right

**Exact corners.** The endpoint belongs to the half-open cell selected by `floor`. A tie between two boundaries before the endpoint is resolved y-first when both axes still need steps; this convention includes a zero-length corner contact on that side, and is not a conservative test of every cell touching the corner. At the endpoint, never cross an axis already in its final cell. For example, with 1 m cells, a ray from (0.5, 1.5) to (1.0, 1.0) must visit (0,1) and (1,1), not (0,0). Test mixed directions, corners, and a zero-length ray. For a strictly positive-length free-space update, skip corner-only contacts; for conservative collision detection, check both corner-adjacent cells.

**Termination.** Floating-point error can affect which near-simultaneous boundary is treated as first. Each step moves one unfinished axis toward the endpoint cell, so the Manhattan-distance bound visits the endpoint (including an exact boundary hit) without crossing beyond it.

**Max range readings.** Many lidars report their maximum range when nothing reflected the beam. Treat such a reading as free space along the beam with no hit at the end. Marking a wall at max range is a common source of phantom obstacles.

**Beams leaving the map.** This example ignores beams that start or end outside the grid. A real mapper clips the segment to the map rectangle first, then traverses only the part inside.

**Memory layout.** `index()` is the single place that knows about row-major order. Keeping it private means the rest of the code cannot swap x and y by accident. For a 4000 × 4000 map at 5 cm, `float` log-odds take 64 MB; many mappers store `int8_t` values instead.

## Retrieval prompts

1. A point lies 0.1 m to the left of the map's origin, and the resolution is 0.5 m. What does `static_cast<int>` give for its x index, and why is `std::floor` correct?
2. Why can Bresenham's algorithm leave an obstacle cell unobserved when a beam clips its corner, and how does Amanatides–Woo avoid that?
3. Why store log-odds instead of probabilities, and why clamp them?

## Answers

1. The quotient is -0.2. Truncation gives 0, so the point is wrongly accepted as being inside the map. `floor` gives -1, which the bounds check rejects.
2. Bresenham chooses one representative cell per step along the major axis, so it can skip a cell the segment only clips. Amanatides–Woo steps to the next cell boundary each time, so every cell the segment passes through is visited.
3. With log-odds, combining independent observations is an addition rather than a multiplication and renormalisation. Clamping keeps cells from becoming so certain that later evidence, such as a door opening, can never change them.

## References

- John Amanatides and Andrew Woo, [A Fast Voxel Traversal Algorithm for Ray Tracing](https://www.eecs.yorku.ca/~amana/research/grid.pdf), 1987.
- Sebastian Thrun, [Learning Occupancy Grids With Forward Sensor Models](https://www.cs.cmu.edu/~thrun/papers/thrun.occ-journal.pdf), for the log-odds update.
- ROS 2, [nav_msgs/OccupancyGrid](https://github.com/ros2/common_interfaces/blob/jazzy/nav_msgs/msg/OccupancyGrid.msg) and [MapMetaData](https://github.com/ros2/common_interfaces/blob/jazzy/nav_msgs/msg/MapMetaData.msg) message definitions, for the row-major and origin conventions.
- J. E. Bresenham, [Algorithm for computer control of a digital plotter](https://doi.org/10.1147/sj.41.0025), IBM Systems Journal, 1965.
