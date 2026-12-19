# ROS 2 topics, QoS and executors: how messages reach your callbacks

A small robot runs two jobs in one process. A control loop must send a speed command every 20 ms, and it stops the robot if anything is closer than half a metre. A mapping job folds each lidar scan into an occupancy grid, which takes about 35 ms per scan. Scans arrive every 10 ms. Written naively, this robot misses its control deadlines, works on scans that are most of a second old, or both.

ROS 2 gives you three tools to get this right: **topics** to move the data, **QoS** settings that decide which messages are kept, and **executors with callback groups** that decide which callback runs when, and on which thread. This lesson explains each one, shows the effect with a small model you can compile anywhere, and then gives the real `rclcpp` node.

## Nodes and topics

A **node** is a named participant, such as `mapper` or `lidar_driver`. A **topic** is a named, typed stream, such as `/scan` carrying `sensor_msgs/msg/LaserScan`. Publishers and subscribers never call each other directly. ROS 2 runs on DDS, a middleware that discovers matching publishers and subscribers on the network and connects them.

```text
lidar_driver --/scan (LaserScan)--> mapper --/speed_cmd (Float64)--> motor_driver
                                  (one process, two callbacks)
```

A node is not a process. One process can host several nodes, and when intra-process communication is turned on, nodes in the same process can pass messages without serialising them. Splitting nodes into separate processes isolates crashes but costs a copy per message.

## QoS: which messages survive

Every publisher and subscriber carries a **quality of service** profile. Four settings matter most.

| Setting | Choices | Use it for |
| --- | --- | --- |
| History | `keep_last(n)` or `keep_all` | How many unread messages to keep. |
| Reliability | `reliable` or `best_effort` | Whether lost messages are resent. |
| Durability | `volatile` or `transient_local` | Whether a late joiner receives messages sent before it started. |
| Deadline, lifespan, liveliness | Durations | Detecting silent publishers and stale data. |

For sensor streams, a new scan replaces the old one, so resending a lost scan only delays the next one. `rclcpp::SensorDataQoS()` gives `best_effort` and `keep_last(5)`. For a map published once, use `reliable` plus `transient_local` with `keep_last(1)`, so a node that starts later still receives the latest map.

Publisher and subscriber profiles must be **compatible**, or no messages flow between them. ROS 2 logs an "incompatible QoS" warning, but your callback simply never runs:

| Publisher | Subscriber | Connects? |
| --- | --- | --- |
| reliable | best_effort | Yes |
| best_effort | reliable | No |
| transient_local | volatile | Yes |
| volatile | transient_local | No |

The rule is that the subscriber may ask for less than the publisher offers, never more. When a topic shows up in `ros2 topic list` but your callback never runs, `ros2 topic info /scan --verbose` prints each endpoint's QoS, and a mismatch is the usual cause.

## Executors: who runs your callback

Messages that arrive are not handled immediately. They wait in the subscription's history until an **executor** takes a ready callback and runs it. A `SingleThreadedExecutor` runs one callback at a time on one thread. A `MultiThreadedExecutor` uses a pool of threads, but it still respects **callback groups**:

- A **mutually exclusive** group never runs two of its callbacks at the same time. Every node has a default group of this kind, which is why adding threads alone changes nothing.
- A **reentrant** group allows its callbacks, even the same one, to run in parallel. Its shared data then needs locking.

To keep the control timer away from the slow scan callback, put them in two different mutually exclusive groups and spin a multi-threaded executor.

## See it in a model first

This program models the robot in virtual time, 1 ms per tick, with no ROS installed. `KeepLast` behaves like the QoS history: when it is full, the oldest message is dropped. Save as `exec_model.cpp`:

```cpp
// A virtual-time model of a ROS 2 executor: no ROS needed, same output everywhere.
#include <algorithm>
#include <cstdio>
#include <deque>
#include <vector>

// KEEP_LAST(depth) history: when full, the oldest sample is dropped.
template<class T>
class KeepLast {
public:
    explicit KeepLast(std::size_t depth) : depth_{depth} {}
    void push(T v) {
        if (q_.size() == depth_) { q_.pop_front(); ++dropped_; }
        q_.push_back(v);
    }
    bool pop(T& out) {
        if (q_.empty()) return false;
        out = q_.front(); q_.pop_front(); return true;
    }
    int dropped() const { return dropped_; }
private:
    std::size_t depth_;
    std::deque<T> q_;
    int dropped_ = 0;
};

struct Report { int max_control_late_ms; int worst_scan_age_ms; int scans_dropped; };

// Control timer: every 20 ms, 1 ms of work.
// Scans: one arrives every 10 ms, each takes 35 ms to fold into the map.
Report simulate(bool separate_groups, std::size_t depth) {
    KeepLast<int> scans(depth);
    int next_control = 0, next_scan = 0;
    int control_free_at = 0, map_free_at = 0;   // when each worker is idle
    int max_late = 0, worst_age = 0;
    for (int t = 0; t < 1000; ++t) {            // 1 s in 1 ms ticks
        if (t == next_scan) { scans.push(t); next_scan += 10; }
        // With one mutually exclusive group, both callbacks share one worker.
        int& map_worker = separate_groups ? map_free_at : control_free_at;
        if (t >= next_control && t >= control_free_at) {
            max_late = std::max(max_late, t - next_control);
            control_free_at = t + 1;
            next_control += 20;
        }
        int scan;
        if (t >= map_worker && scans.pop(scan)) {
            map_worker = t + 35;
            worst_age = std::max(worst_age, t - scan);  // scan holds its stamp
        }
    }
    return {max_late, worst_age, scans.dropped()};
}

int main() {
    std::printf("%-26s %14s %15s %14s\n",
                "setup", "max ctrl late", "worst scan age", "scans dropped");
    const struct { const char* name; bool sep; std::size_t depth; } setups[] = {
        {"1 group,  keep_last(100)", false, 100},
        {"1 group,  keep_last(1)", false, 1},
        {"2 groups, keep_last(1)", true, 1},
    };
    for (const auto& s : setups) {
        const Report r = simulate(s.sep, s.depth);
        std::printf("%-26s %11d ms %12d ms %14d\n", s.name,
                    r.max_control_late_ms, r.worst_scan_age_ms, r.scans_dropped);
    }
}
```

```sh
g++ -std=c++20 -Wall -Wextra -Wpedantic exec_model.cpp -o exec_model
./exec_model
```

Expected output:

```text
setup                       max ctrl late  worst scan age  scans dropped
1 group,  keep_last(100)            34 ms          725 ms              0
1 group,  keep_last(1)              34 ms            9 ms             72
2 groups, keep_last(1)               0 ms            5 ms             70
```

Read it row by row:

1. **One group, deep history.** No scan is lost, but the mapper falls further behind every second and ends up working on scans 725 ms old. The control loop is up to 34 ms late, because it has to wait behind a 35 ms scan callback.
2. **One group, `keep_last(1)`.** Dropping old scans keeps the map fresh: the newest scan is at most 9 ms old when work starts. But the control loop is still blocked behind the scan callback.
3. **Two groups.** With its own group and thread, the control loop is never late. Dropping 70 of 100 scans is the right outcome here: the mapper can only process about 29 scans a second, so it should always take the newest one.

## The real node

The same design in `rclcpp` for ROS 2 Jazzy. Each callback gets its own group, the scan subscription keeps only the newest message, and the shared value is protected by a mutex because the two callbacks now run on different threads.

```cpp
// mapper_node.cpp: needs ROS 2 Jazzy. Build with colcon (see below).
#include <algorithm>
#include <chrono>
#include <cmath>
#include <memory>
#include <mutex>

#include <rclcpp/rclcpp.hpp>
#include <sensor_msgs/msg/laser_scan.hpp>
#include <std_msgs/msg/float64.hpp>

using namespace std::chrono_literals;

class Mapper : public rclcpp::Node {
public:
    Mapper() : Node("mapper") {
        control_group_ = create_callback_group(
            rclcpp::CallbackGroupType::MutuallyExclusive);
        map_group_ = create_callback_group(
            rclcpp::CallbackGroupType::MutuallyExclusive);

        rclcpp::SubscriptionOptions scan_options;
        scan_options.callback_group = map_group_;
        scan_sub_ = create_subscription<sensor_msgs::msg::LaserScan>(
            "scan", rclcpp::SensorDataQoS().keep_last(1),
            [this](sensor_msgs::msg::LaserScan::ConstSharedPtr msg) {
                on_scan(*msg);
            },
            scan_options);

        cmd_pub_ = create_publisher<std_msgs::msg::Float64>(
            "speed_cmd", rclcpp::QoS(10).reliable());
        control_timer_ = create_wall_timer(
            20ms, [this] { on_control(); }, control_group_);
    }

private:
    void on_scan(const sensor_msgs::msg::LaserScan& scan) {
        // Slow work goes here, such as the Day 10 grid update.
        float nearest = scan.range_max;
        for (float r : scan.ranges)
            if (std::isfinite(r)) nearest = std::min(nearest, r);
        std::lock_guard lock(mutex_);
        nearest_m_ = nearest;
    }

    void on_control() {
        double nearest;
        {
            std::lock_guard lock(mutex_);
            nearest = nearest_m_;
        }
        std_msgs::msg::Float64 cmd;
        cmd.data = nearest < 0.5 ? 0.0 : 0.3;   // m/s
        cmd_pub_->publish(cmd);
    }

    rclcpp::CallbackGroup::SharedPtr control_group_, map_group_;
    rclcpp::Subscription<sensor_msgs::msg::LaserScan>::SharedPtr scan_sub_;
    rclcpp::Publisher<std_msgs::msg::Float64>::SharedPtr cmd_pub_;
    rclcpp::TimerBase::SharedPtr control_timer_;
    std::mutex mutex_;
    double nearest_m_ = 0.0;   // stopped until the first scan arrives
};

int main(int argc, char** argv) {
    rclcpp::init(argc, argv);
    auto node = std::make_shared<Mapper>();
    rclcpp::executors::MultiThreadedExecutor executor;
    executor.add_node(node);
    executor.spin();
    rclcpp::shutdown();
}
```

To build it, create a package in your workspace's `src` folder, replace the generated source file with this one, and build:

```sh
ros2 pkg create --build-type ament_cmake --license MIT \
    --dependencies rclcpp sensor_msgs std_msgs --node-name mapper_node mapper
# copy mapper_node.cpp over mapper/src/mapper_node.cpp, then from the workspace root:
colcon build && source install/setup.bash
ros2 run mapper mapper_node
```

In a second terminal, publish a fake scan and watch the speed command. It reads 0.3 m/s; change the ranges to `[2.0, 0.3]` and it drops to 0, because the nearest reading is now under half a metre:

```sh
ros2 topic pub -r 20 /scan sensor_msgs/msg/LaserScan "{range_max: 10.0, ranges: [2.0, 1.5]}"
ros2 topic echo /speed_cmd
```

This node was built and run this way on ROS 2 Jazzy. Two details are easy to miss. The speed defaults to 0 until the first scan arrives, so the robot is stopped rather than driving blind. And the lock is held only to copy one number, never during the slow scan loop.

## Record, replay and inspect

- `ros2 topic hz /scan` and `ros2 topic echo /speed_cmd` show whether data is flowing at the expected rate.
- `ros2 bag record /scan /speed_cmd -o run1` saves both topics. On Jazzy the default storage format is MCAP.
- `ros2 bag play run1` publishes them again with the original timing. You can then re-run the mapper on the same input as many times as you like, which turns a hard-to-reproduce field bug into a repeatable test.

## Retrieval prompts

1. A best-effort lidar driver publishes `/scan`, and your subscriber asks for `reliable`. What happens, and how would you find out?
2. You switch to a `MultiThreadedExecutor` with 4 threads, but the control timer is still late. What did you forget?
3. Why is `keep_last(1)` the right history for the mapper's scan subscription, even though it drops most scans?

## Answers

1. They never connect, because the subscriber asks for more than the publisher offers. `ros2 topic info /scan --verbose` shows the mismatched reliability on the two endpoints.
2. Both callbacks are still in the node's default mutually exclusive group, so they can never run at the same time. Put the timer and the subscription in separate groups.
3. The mapper can process only about 29 scans a second while 100 arrive. A deep history makes it work on ever-older data. Keeping only the newest scan bounds how stale the map can get.

## References

- ROS 2 Jazzy, [Understanding topics](https://docs.ros.org/en/jazzy/Tutorials/Beginner-CLI-Tools/Understanding-ROS2-Topics/Understanding-ROS2-Topics.html).
- ROS 2 Jazzy, [Quality of Service settings](https://docs.ros.org/en/jazzy/Concepts/Intermediate/About-Quality-of-Service-Settings.html), including the compatibility rules.
- ROS 2 Jazzy, [Using callback groups](https://docs.ros.org/en/jazzy/How-To-Guides/Using-callback-groups.html) and [Executors](https://docs.ros.org/en/jazzy/Concepts/Intermediate/About-Executors.html).
- ROS 2 Jazzy, [Recording and playing back data](https://docs.ros.org/en/jazzy/Tutorials/Beginner-CLI-Tools/Recording-And-Playing-Back-Data/Recording-And-Playing-Back-Data.html).
