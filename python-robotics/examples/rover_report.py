"""Summarize a small simulated rover range log with the Python standard library."""
import argparse
import csv
from collections.abc import Iterable
from pathlib import Path
from typing import TextIO

Sample = tuple[str, int]
HEADER = ["sensor", "range_cm"]


def read_samples(stream: TextIO) -> list[Sample]:
    reader = csv.DictReader(stream, strict=True)
    if reader.fieldnames != HEADER:
        raise ValueError("expected header: sensor,range_cm")
    samples = []
    for row in reader:
        sensor = (row["sensor"] or "").strip()
        value = row["range_cm"]
        if None in row or not sensor or value is None:
            raise ValueError(f"line {reader.line_num}: expected a sensor and range_cm")
        try:
            distance = int(value)
        except ValueError as error:
            raise ValueError(f"line {reader.line_num}: range_cm must be an integer") from error
        if not 0 <= distance <= 500:
            raise ValueError(f"line {reader.line_num}: range_cm must be in 0..500")
        samples.append((sensor, distance))
    return samples


def summarize(samples: Iterable[Sample]) -> dict[str, tuple[int, int]]:
    """Map each sensor to (sample count, total centimeters)."""
    counters = {}
    for sensor, distance in samples:
        count, total = counters.get(sensor, (0, 0))
        counters[sensor] = (count + 1, total + distance)
    return counters


def format_report(counters: dict[str, tuple[int, int]]) -> str:
    if not counters:
        return "No samples."
    return "\n".join(
        f"{sensor}: {count} samples, mean {total / count:.1f} cm"
        for sensor, (count, total) in sorted(counters.items())
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("log", type=Path, help="CSV file with sensor,range_cm columns")
    args = parser.parse_args()
    try:
        with args.log.open(encoding="utf-8", newline="") as stream:
            print(format_report(summarize(read_samples(stream))))
    except (OSError, UnicodeError, csv.Error, ValueError) as error:
        parser.exit(2, f"Cannot read log: {error}\n")


if __name__ == "__main__":
    main()

