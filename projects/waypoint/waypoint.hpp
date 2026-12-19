#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <iomanip>
#include <locale>
#include <ostream>
#include <queue>
#include <stdexcept>
#include <utility>
#include <string>
#include <vector>

namespace waypoint {

struct Cell {
    int x{};
    int y{};
    bool operator==(const Cell&) const = default;
};

inline constexpr std::array<Cell, 4> steps{{{1, 0}, {0, 1}, {-1, 0}, {0, -1}}};

class Grid {
public:
    explicit Grid(std::vector<std::string> rows) : rows_(std::move(rows)) {
        if (rows_.empty() || rows_.size() > 64 || rows_.front().empty() ||
            rows_.front().size() > 64) {
            throw std::invalid_argument("grid dimensions must be 1 to 64");
        }
        for (const auto& row : rows_) {
            if (row.size() != rows_.front().size() || row.find_first_not_of(".#") != row.npos) {
                throw std::invalid_argument("grid must be rectangular and use . or #");
            }
        }
    }

    int width() const { return static_cast<int>(rows_.front().size()); }
    int height() const { return static_cast<int>(rows_.size()); }
    bool contains(Cell c) const {
        return c.x >= 0 && c.x < width() && c.y >= 0 && c.y < height();
    }
    bool free(Cell c) const {
        return contains(c) && rows_.at(static_cast<std::size_t>(c.y)).at(static_cast<std::size_t>(c.x)) == '.';
    }
    int index(Cell c) const {
        if (!contains(c)) throw std::out_of_range("cell outside grid");
        return c.y * width() + c.x;
    }
    Cell cell(int index) const { return {index % width(), index / width()}; }

private:
    std::vector<std::string> rows_;
};

inline std::vector<Cell> route(const Grid& grid, Cell start, Cell goal) {
    if (!grid.free(start) || !grid.free(goal)) return {};
    std::vector<int> parent(static_cast<std::size_t>(grid.width() * grid.height()), -1);
    const int start_id = grid.index(start);
    const int goal_id = grid.index(goal);
    std::queue<Cell> open;
    parent.at(static_cast<std::size_t>(start_id)) = start_id;
    open.push(start);
    while (!open.empty() && parent.at(static_cast<std::size_t>(goal_id)) < 0) {
        const Cell current = open.front();
        open.pop();
        for (const Cell step : steps) {
            const Cell next{current.x + step.x, current.y + step.y};
            if (!grid.free(next)) continue;
            auto& predecessor = parent.at(static_cast<std::size_t>(grid.index(next)));
            if (predecessor >= 0) continue;
            predecessor = grid.index(current);
            open.push(next);
        }
    }
    if (parent.at(static_cast<std::size_t>(goal_id)) < 0) return {};
    std::vector<Cell> path;
    for (int i = goal_id;; i = parent.at(static_cast<std::size_t>(i))) {
        path.push_back(grid.cell(i));
        if (i == start_id) break;
    }
    std::reverse(path.begin(), path.end());
    return path;
}

// Two independent scalar estimates in cell units; no orientation or real sensor model.
struct Axis {
    double position{};
    double variance{0.25};
    void predict(double displacement) {
        position += displacement;
        variance += 0.08;
    }
    void observe(double position_measurement) {
        constexpr double measurement_variance = 0.12;
        const double gain = variance / (variance + measurement_variance);
        position += gain * (position_measurement - position);
        variance *= 1.0 - gain;
    }
};

enum class Result { reached, no_route, stopped };

inline Result simulate(const Grid& grid, Cell start, Cell goal, bool lose_fixes, std::ostream& output) {
    output.imbue(std::locale::classic());
    output << "tick,x,y,estimate_x,estimate_y,variance_x,fix\n" << std::fixed << std::setprecision(3);
    const auto path = route(grid, start, goal);
    if (path.empty()) {
        output << "NO ROUTE\n";
        return Result::no_route;
    }
    Cell actual = start;
    Axis x{static_cast<double>(start.x)};
    Axis y{static_cast<double>(start.y)};
    for (std::size_t tick = 1; tick < path.size(); ++tick) {
        const Cell target = path[tick];
        const Cell estimated{static_cast<int>(std::lround(x.position)),
                             static_cast<int>(std::lround(y.position))};
        const Cell delta{target.x - estimated.x, target.y - estimated.y};
        const Cell next{actual.x + delta.x, actual.y + delta.y};
        if (std::abs(delta.x) + std::abs(delta.y) != 1 || !grid.free(next) || next != target) {
            output << "STOPPED: simulation guard\n";
            return Result::stopped;
        }
        actual = next;
        // Deterministic signed error, not a calibrated sensor or random distribution.
        const double bias = tick % 2 == 0 ? -0.06 : 0.06;
        x.predict(delta.x + bias);
        y.predict(delta.y - bias);
        const bool fix = tick % 2 == 0 && !(lose_fixes && tick <= 4);
        if (fix) {
            x.observe(actual.x - 0.03);
            y.observe(actual.y + 0.03);
        }
        output << tick << ',' << actual.x << ',' << actual.y << ',' << x.position << ',' << y.position
               << ',' << x.variance << ',' << (fix ? "yes" : "no") << '\n';
    }
    output << "GOAL REACHED\n";
    return Result::reached;
}

inline Grid training_room(bool blocked = false) {
    return Grid(blocked ? std::vector<std::string>{".#....", ".#.#..", ".#.#..", ".#...."}
                        : std::vector<std::string>{".#....", ".#.#..", "...#..", "......"});
}

}  // namespace waypoint
