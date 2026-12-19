#include "waypoint.hpp"

#include <iostream>
#include <sstream>

using waypoint::Cell;
using waypoint::Result;

void require(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

int main() {
    const auto grid = waypoint::training_room();
    require(!grid.free({-1, 0}) && !grid.free({1, 0}), "outside and occupied are not free");
    require(grid.cell(grid.index({5, 3})) == Cell{5, 3}, "row-major round trip");
    try {
        static_cast<void>(waypoint::Grid({"..", "."}));
        require(false, "malformed grid accepted");
    } catch (const std::invalid_argument&) {
        // Expected.
    }
    const Cell start{0, 0};
    const Cell goal{5, 0};
    require(waypoint::route(grid, start, start) == std::vector<Cell>{start}, "zero-step route");
    require(waypoint::route(grid, start, {1, 0}).empty(), "occupied destination");
    const auto path = waypoint::route(grid, start, goal);
    require(path.size() == 10 && path.front() == start && path.back() == goal, "known shortest route");
    for (std::size_t i = 1; i < path.size(); ++i) {
        const auto a = path[i - 1];
        const auto b = path[i];
        require(std::abs(a.x - b.x) + std::abs(a.y - b.y) == 1 && grid.free(b), "legal steps");
    }

    waypoint::Axis estimate{};
    estimate.predict(1.06);
    const double prior_variance = estimate.variance;
    estimate.observe(1.0);
    require(estimate.variance < prior_variance && std::abs(estimate.position - 1) < 0.06,
            "correction reduces uncertainty and error");

    std::ostringstream nominal, missing, replay, blocked;
    require(waypoint::simulate(grid, start, goal, false, nominal) == Result::reached, "nominal goal");
    require(waypoint::simulate(grid, start, goal, true, missing) == Result::reached, "missed-fix goal");
    require(nominal.str() != missing.str() && missing.str().find("0.570,no\n") != std::string::npos,
            "missed fixes raise uncertainty before correction");
    require(waypoint::simulate(grid, start, goal, true, replay) == Result::reached, "repeat goal");
    require(missing.str() == replay.str(), "deterministic trace");
    require(waypoint::simulate(waypoint::training_room(true), start, goal, false, blocked) == Result::no_route,
            "disconnected floor plan");
    require(blocked.str().ends_with("\nNO ROUTE\n") && blocked.str().find("\n1,") == std::string::npos,
            "blocked rover never issues a step");
    std::cout << "Waypoint checks passed\n";
}
