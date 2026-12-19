window.PLAN = {
 "title": "Python for robotics",
 "lead": "Build a tested report from a simulated rover log in two short sessions.",
 "days": [
  {
   "n": "py-telemetry-day-1",
   "num": 1,
   "theme": "From sample readings to a summary",
   "week": 0,
   "label": "Day 1",
   "short": "Day 1",
   "kind": "practice",
   "concepts": [
    {
     "id": "py-telemetry-functions-and-returns",
     "title": "Functions that return values",
     "slug": "functions-and-returns",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/functions-and-returns.html",
     "readTitle": "Course lesson",
     "fallback": "https://docs.python.org/3/tutorial/controlflow.html#defining-functions",
     "fallbackTitle": "Python tutorial: defining functions",
     "readOptions": [
      {
       "title": "Python tutorial: defining functions",
       "url": "https://docs.python.org/3/tutorial/controlflow.html#defining-functions"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=JP7ITIXGpHk&t=5174s",
     "watchTitle": "CS50P: define functions, scope and return values",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "CS50P: define functions, scope and return values",
       "url": "https://www.youtube.com/watch?v=JP7ITIXGpHk&t=5174s",
       "start": 5174,
       "end": 6309,
       "range": "1:26:14–1:45:09"
      }
     ]
    },
    {
     "id": "py-telemetry-aggregate-samples",
     "title": "Aggregate samples with a dictionary",
     "slug": "aggregate-samples",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/aggregate-samples.html",
     "readTitle": "Course lesson",
     "fallback": "https://docs.python.org/3/tutorial/datastructures.html#dictionaries",
     "fallbackTitle": "Python tutorial: dictionaries",
     "readOptions": [
      {
       "title": "Python tutorial: dictionaries",
       "url": "https://docs.python.org/3/tutorial/datastructures.html#dictionaries"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=-7xg8pGcP6w&t=3176s",
     "watchTitle": "CS50P: iterate over dictionaries and lists of records",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "CS50P: iterate over dictionaries and lists of records",
       "url": "https://www.youtube.com/watch?v=-7xg8pGcP6w&t=3176s",
       "start": 3176,
       "end": 3902,
       "range": "52:56–1:05:02"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Write the in-memory summary from the two readings. Feed in front readings 120 and 80, and left readings 70 and 90, in centimeters. Compute counts and averages, then print each sensor in alphabetical order. Try an empty list and a valid zero reading.</p>",
   "depth": "Optional: read Chapter 10 of <a href=\"https://allendowney.github.io/ThinkPython/\" target=\"_blank\" rel=\"noopener\">Think Python, 3rd edition</a>. The book is available online; no PDF upload is required.",
   "refs": [
    {
     "b": "think-python",
     "k": "chapter",
     "x": "10",
     "l": "Ch. 10",
     "t": "Dictionaries"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/running-sum-of-1d-array/\" target=\"_blank\" rel=\"noopener\">1480 Running Sum of 1d Array</a>"
   ],
   "done": "<p>Front shows two samples at 100.0 cm and left shows two at 80.0 cm. Empty input returns an empty summary, not an error or fabricated zero.</p>",
   "slots": {
    "problems": [
     "leetcode-1480"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "py-telemetry-day-2",
   "num": 2,
   "theme": "From CSV to a tested report",
   "week": 0,
   "label": "Day 2",
   "short": "Day 2",
   "kind": "practice",
   "concepts": [
    {
     "id": "py-telemetry-read-validate-csv",
     "title": "Read and validate CSV telemetry",
     "slug": "read-validate-csv",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/read-validate-csv.html",
     "readTitle": "Course lesson",
     "fallback": "https://docs.python.org/3/library/csv.html#csv.DictReader",
     "fallbackTitle": "Python reference: csv.DictReader",
     "readOptions": [
      {
       "title": "Python reference: csv.DictReader",
       "url": "https://docs.python.org/3/library/csv.html#csv.DictReader"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=KD-Yoel6EVQ&t=4069s",
     "watchTitle": "CS50P: use csv.DictReader",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "CS50P: use csv.DictReader",
       "url": "https://www.youtube.com/watch?v=KD-Yoel6EVQ&t=4069s",
       "start": 4069,
       "end": 4445,
       "range": "1:07:49–1:14:05"
      }
     ]
    },
    {
     "id": "py-telemetry-test-the-report",
     "title": "Test the report at its boundaries",
     "slug": "test-the-report",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/test-the-report.html",
     "readTitle": "Course lesson",
     "fallback": "https://docs.python.org/3/library/unittest.html#basic-example",
     "fallbackTitle": "Python reference: unittest basic example",
     "readOptions": [
      {
       "title": "Python reference: unittest basic example",
       "url": "https://docs.python.org/3/library/unittest.html#basic-example"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=tIrcxwLqzjQ&t=620s",
     "watchTitle": "CS50P: assertions and failed tests",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "CS50P: assertions and failed tests",
       "url": "https://www.youtube.com/watch?v=tIrcxwLqzjQ&t=620s",
       "start": 620,
       "end": 1018,
       "range": "10:20–16:58"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Extend the summary to accept a CSV log with the header <code>sensor,range_cm</code>. Handle wrong headers and bad ranges without printing a partial report. Run <a href=\"https://github.com/ddlyRabbit/knowledge_fountain/tree/main/python-robotics/examples\" target=\"_blank\" rel=\"noopener\">the example and tests</a> with only the Python standard library.</p>",
   "depth": "Optional: read Chapter 13 of <a href=\"https://allendowney.github.io/ThinkPython/\" target=\"_blank\" rel=\"noopener\">Think Python, 3rd edition</a>. The book is available online; no PDF upload is required.",
   "refs": [
    {
     "b": "think-python",
     "k": "chapter",
     "x": "13",
     "l": "Ch. 13",
     "t": "Files and Databases"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/valid-palindrome/\" target=\"_blank\" rel=\"noopener\">125 Valid Palindrome</a>"
   ],
   "done": "<p>The sample report matches Day 1. Header-only input reports no samples. A malformed row fails with a clear message and leaves stdout empty.</p>",
   "slots": {
    "problems": [
     "leetcode-125"
    ]
   },
   "oldNoteKeys": []
  }
 ],
 "legacy_start": "",
 "booklist": [
  {
   "id": "think-python",
   "title": "Think Python, 3rd edition",
   "unit": "chapter"
  }
 ],
 "showcase": {
  "head": [
   "Day",
   "Module",
   "Build",
   "Outcome"
  ],
  "rows": [
   [
    1,
    "Summarize readings",
    "Functions and dictionaries",
    "Per-sensor counts and averages"
   ],
   [
    2,
    "Report from a file",
    "CSV validation and automated tests",
    "A repeatable command-line report"
   ]
  ],
  "intro": "Use Python to turn simulated indoor rover readings into a small, repeatable telemetry report. No hardware or external packages are needed."
 },
 "bank": {
  "head": [
   "#",
   "Question",
   "Read"
  ],
  "rows": [
   [
    "1",
    "Why should a missing average be represented by None instead of zero?",
    "<a href=\"https://learn.societyofmind.co/python-robotics/read/lessons/functions-and-returns.html\" target=\"_blank\" rel=\"noopener\">Functions and returns</a>"
   ],
   [
    "2",
    "Why does csv.DictReader need a separate conversion step for numeric fields?",
    "<a href=\"https://learn.societyofmind.co/python-robotics/read/lessons/read-validate-csv.html\" target=\"_blank\" rel=\"noopener\">Validate CSV</a>"
   ]
  ]
 },
 "answers": {
  "1": "A sensor may validly report 0 cm. None preserves the distinction between an empty series and a measured zero.",
  "2": "CSV cells are read as strings. Convert the range with int and reject invalid or out-of-range text before aggregation."
 },
 "leadList": [
  "Two 60–90 minute sessions. Python 3.10 or newer; no external packages."
 ],
 "leadGroups": [
  {
   "title": "How to use this course",
   "items": [
    "Read the course lesson or watch the selected Harvard CS50P excerpt. Videos teach the general concepts; the worked rover examples are in Read.",
    "Build on Day 1, then extend the same program on Day 2. Problems are separate short Python practice.",
    "Depth is optional. No hardware, ROS installation, or book upload is required."
   ],
   "chips": [
    "Two sessions",
    "Python 3.10+",
    "Standard library"
   ]
  }
 ],
 "books": {
  "head": [
   "Reference",
   "Assignment"
  ],
  "rows": [
   [
    "<a href=\"https://allendowney.github.io/ThinkPython/\" target=\"_blank\" rel=\"noopener\">Think Python, 3rd edition</a>",
    "Optional Chapters 10 and 13"
   ]
  ]
 },
 "notes": "Compare expected and actual output as you build.",
 "migration": {
  "version": "python-telemetry-v1",
  "depth": {},
  "problems": {},
  "notes": {},
  "localProblems": {}
 }
};
