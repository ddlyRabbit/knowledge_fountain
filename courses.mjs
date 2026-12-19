// Canonical Learn and Android course inventory. Only active entries have a plan source.
export const COURSES = [
  {
    id: "cpp",
    status: "available",
    source: "data.js",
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
    // Placeholder card: no course page yet, so it is not a link.
    id: "python-robotics",
    status: "coming-soon",
    theme: "py",
    mark: "Py",
    eyebrow: "14-day course \u00b7 coming soon",
    title: "Python for robotics",
    tagline: "Revisit Python through two weeks of hands-on robotics exercises. The daily readings, videos, and practice problems are still in development.",
    stats: [["14", "days"], ["6–8 h", "a day"]],
    topics: [],
    code: "pose = ekf.update(z)\nfor wp in route:\n    await reach(wp)"
  }
];
