# Python for robotics

Two sessions, about 60–90 minutes each. The goal is a small, repeatable report for **simulated** rover range data. No robotics hardware, ROS installation, or third-party Python packages are needed. Use Python 3.10 or newer.

1. Day 1: Return values from functions, represent samples as pairs, and aggregate repeated sensor names in a dictionary.
2. Day 2: Read a validated CSV, report per-sensor sample counts and average ranges, and test valid, empty, and malformed input.

In the `examples` directory:

```sh
python3 rover_report.py telemetry.csv
python3 -m unittest -v
```

Expected demo:

```text
front: 2 samples, mean 100.0 cm
left: 2 samples, mean 80.0 cm
```

The CSV format is exactly `sensor,range_cm`. Sensor names cannot be blank. Values are integer centimeters in the exercise range 0–500 cm. A malformed input fails without emitting a partial report. These simulated measurements are not a sensor model or control system.

Optional depth: Allen B. Downey’s [Think Python, 3rd edition](https://allendowney.github.io/ThinkPython/), chapters 10 (Dictionaries) and 13 (Files and Databases). The linked text is freely available online; you don’t need to purchase or upload a book to finish the course.

