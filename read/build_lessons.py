#!/usr/bin/env python3
"""Render read/source/*.md to read/lessons/*.html and rebuild read/index.html.

Needs pandoc (3.x). Run from anywhere: python3 read/build_lessons.py
"""
import html
import pathlib
import re
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent
SRC, OUT = ROOT / "source", ROOT / "lessons"
SITE = "https://learn.societyofmind.co/c++/read/lessons/"
# Search-result summaries, one per lesson. Every source file needs an entry.
DESCRIPTIONS = {
    "01-debugging-and-sanitizers": "Use GDB, AddressSanitizer and UBSan to turn C++ crashes and silent memory errors into reproducible, readable reports.",
    "02-class-invariants": "Design C++ classes whose constructors and APIs make invalid states impossible, with a worked interval example and the Rule of Zero.",
    "05-container-selection": "Choose a C++ container by the operations your code performs, see how std::vector grows, and read complexity as a guide.",
    "06-perfect-forwarding": "How forwarding references, reference collapsing and std::forward pass an argument through while keeping copy or move intent.",
    "07-bounded-storage": "Build a fixed-capacity C++20 container and learn why raw storage and object lifetime must be tracked separately.",
    "10-grid-traversal": "Turn a lidar beam into occupancy-grid cells: three coordinate systems, then Bresenham and Amanatides-Woo ray traversal in C++.",
    "12-condition-variables": "Wait for shared state, not signals: the predicate, lock and notify protocol for std::condition_variable, with a runnable example.",
    "12-cooperative-cancellation": "Stop C++20 threads cleanly with std::jthread, stop_source, stop_token and stop_callback, including waits that can be cancelled.",
    "12-thread-sanitizer": "Find data races with ThreadSanitizer: build a small deliberate race, then read and act on each part of the report.",
    "14-memory-resources-and-rtos": "Make allocation time predictable with std::pmr memory resources, then see what an RTOS adds for real-time control loops.",
    "14-portable-binary-layout": "Design a portable binary file format in C++20 with fixed sizes, explicit byte order and versioning instead of dumping structs.",
    "14-runtime-timing": "Measure when work actually happens: durations, deadlines, jitter and the right C++ clock, with a small timing experiment.",
    "16-nonlinear-estimation-intuition": "Compare the extended and unscented Kalman filters on one range-only tracking problem, then build both in C++.",
    "19-middleware-concepts": "How ROS 2 nodes, topics, QoS policies and executors decide which messages reach your callbacks and when they run.",
    "21-benchmarking": "Treat a C++ benchmark as an experiment: define it first, control noise and report more than one number.",
}
NAV = ('<nav class="site-nav"><a href="../index.html">All Read lessons</a>'
       ' · C++ refresher</nav>\n')


def title_of(md: str) -> str:
    return md.splitlines()[0].removeprefix("# ").strip()


def render(path: pathlib.Path) -> None:
    title = title_of(path.read_text())
    page = subprocess.run(
        ["pandoc", str(path), "-f", "markdown-smart", "-t", "html5", "-s",
         "--no-highlight", "--wrap=none", "--columns=10000", "--css", "../lesson.css",
         "--metadata", f"pagetitle={title}", "--metadata", "lang=en"],
        check=True, capture_output=True, text=True).stdout
    footer = (f'<footer><a href="../source/{path.name}">View Markdown source</a>'
              " · First-party reading edition</footer>\n")
    meta = (f'  <meta name="description" content="{html.escape(DESCRIPTIONS[path.stem])}" />\n'
            f'  <link rel="canonical" href="{SITE}{path.stem}.html" />\n')
    page = page.replace("</title>\n", "</title>\n" + meta, 1)
    page = page.replace("<body>\n", "<body>\n" + NAV, 1)
    page = page.replace("</body>", footer + "</body>", 1)
    (OUT / f"{path.stem}.html").write_text(page)


def index(paths) -> None:
    items = []
    for p in paths:
        day = int(re.match(r"(\d+)-", p.name).group(1))
        t = html.escape(title_of(p.read_text()))
        items.append(f'<li><a href="lessons/{p.stem}.html">{t}</a><br><small>Day {day}'
                     f' · <a href="source/{p.name}">Markdown source</a></small></li>')
    (ROOT / "index.html").write_text(
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<title>First-party Read lessons</title><link rel="stylesheet" href="lesson.css">'
        '</head><body><h1>First-party Read lessons</h1>'
        f'<p>{len(items)} original lessons for the revised 21-day course. '
        'Available as standalone readings; course integration pending.</p><ol>' + "".join(items) +
        '</ol><footer>These are companion lessons for the paired Read/Watch curriculum. '
        'See the <a href="README.md">serving plan</a>.</footer></body></html>')


if __name__ == "__main__":
    lessons = sorted(SRC.glob("*.md"))
    missing = [p.stem for p in lessons if p.stem not in DESCRIPTIONS]
    if missing:
        raise SystemExit("Add a DESCRIPTIONS entry for: " + ", ".join(missing))
    for p in lessons:
        render(p)
    index(lessons)
    print(f"rendered {len(lessons)} lessons")
