// Canonical Learn and Android course inventory. Only active entries have a plan source.
export const COURSES = [
  {
    id: "cpp",
    theme: "py",
    status: "available",
    source: "data.js",
    syncBooks: ["emc", "tour", "ccia", "pr", "labbe", "lav", "mr"],
    path: "/c++/",
    progressKey: "cpp-refresh-progress-v1",
    mark: "C++",
    eyebrow: "21-day course · live",
    title: "C++ refresh",
    tagline: "Return to modern C++17/20 with core language foundations, hands-on exercises, and an indoor robotics capstone.",
    stats: [["21", "days"], ["12 h", "daily window"], ["48", "book anchors"], ["33", "problems"]],
    topics: ["RAII and move semantics", "Templates and concepts", "Concurrency", "Real-time C++", "Quaternions", "State estimation", "Planning", "Control", "ROS 2", "Engineering review"],
    code: "std::vector values{1, 2, 3};\nfor (int value : values)\n    record(value);"
  },
  {
    id: "python-robotics",
    status: "available",
    source: "python-robotics/data.js",
    path: "/python-robotics/",
    progressKey: "python-robotics-progress-v1",
    syncBooks: ["think-python"],
    theme: "py",
    mark: "Py",
    eyebrow: "3-day course · live",
    title: "Python for robotics",
    tagline: "Three independent Colab labs: clean rover logs, build a replay environment and train a small PyTorch policy.",
    stats: [["3", "days"], ["3", "hands-on labs"], ["3", "Colab notebooks"]],
    topics: ["Files and pandas", "Classes and NumPy", "Gymnasium", "PyTorch"],
    code: "for sensor, values in groups.items():\n    print(sensor, mean(values))"
  }
];
