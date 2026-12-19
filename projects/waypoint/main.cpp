#include "waypoint.hpp"

#include <iostream>
#include <string_view>

int main(int argc, char** argv) {
    const std::string_view scenario = argc == 2 ? std::string_view{argv[1]} : "nominal";
    if (argc > 2 || (scenario != "nominal" && scenario != "missing-fixes" && scenario != "blocked")) {
        std::cerr << "usage: waypoint [nominal|missing-fixes|blocked]\n";
        return 2;
    }
    const auto result = waypoint::simulate(waypoint::training_room(scenario == "blocked"),
                                           {0, 0}, {5, 0}, scenario == "missing-fixes", std::cout);
    if (scenario == "blocked") return result == waypoint::Result::no_route ? 0 : 1;
    return result == waypoint::Result::reached ? 0 : 1;
}
