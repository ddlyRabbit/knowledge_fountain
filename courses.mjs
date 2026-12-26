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
    syncBooks: ["think-python", "think-python-2e"],
    theme: "py",
    mark: "Py",
    eyebrow: "5-day course · live",
    title: "Python for robotics",
    tagline: "Debug array shapes, collect trajectories and train models in five independent Python labs.",
    stats: [["5", "days"], ["51", "exercises"], ["5", "Colab notebooks"]],
    topics: ["Python and NumPy", "Gymnasium", "PyTorch", "Experiment scripts"],
    code: "for sensor, values in groups.items():\n    print(sensor, mean(values))"
  },
  {
    id: "deep-learning-foundations",
    theme: "purple",
    status: "available",
    source: "deep-learning-foundations/data.js",
    path: "/deep-learning-foundations/",
    progressKey: "deep-learning-foundations-progress-v1",
    syncBooks: ["instructgpt", "deepseek-r1", "kaiming-init", "batchnorm", "wavenet", "attention", "gpt3"],
    mark: "DL",
    eyebrow: "Andrej Karpathy · Zero to Hero",
    title: "Deep Learning Foundations",
    tagline: "Build neural networks, debug training, and train a real GPT-2 model through Andrej Karpathy’s complete hands-on lecture sequence.",
    stats: [["10", "days"], ["10", "lectures"], ["10", "Colab notebooks"]],
    topics: ["Autograd and backpropagation", "Neural network training", "PyTorch", "Transformers and self-attention", "Tokenization", "GPT-2 pretraining"],
    code: "loss = F.cross_entropy(logits, targets)\nloss.backward()\noptimizer.step()"
  }
];

// Courses removed from the public catalog, each with where it went. Publishing
// refuses to drop any other published course: progress and links depend on it.
export const RETIRED_COURSES = {
  "multi-robot-planning": "Moved to the private course private-multi-robot-planning, which hosts its PDFs for annotation (multi-robot-planning/tools/build-course.mjs).",
};
