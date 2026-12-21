window.PLAN = {
 "title": "Python for robotics",
 "lead": "Three independent Colab labs: clean a simulated rover log, build a replay environment, and train a tiny policy.",
 "days": [
  {
   "n": "py-telemetry-day-1",
   "num": 1,
   "theme": "Files, functions and telemetry tables",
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
    },
    {
     "id": "py-telemetry-files-and-pandas",
     "title": "Clean a telemetry log with pandas",
     "slug": "files-and-pandas",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/files-and-pandas.html",
     "readTitle": "Hands-on lab",
     "fallback": "https://pandas.pydata.org/docs/getting_started/intro_tutorials/02_read_write.html",
     "fallbackTitle": "pandas: reading and writing tabular data",
     "readOptions": [
      {
       "title": "pandas: reading and writing tabular data",
       "url": "https://pandas.pydata.org/docs/getting_started/intro_tutorials/02_read_write.html"
      }
     ],
     "watch": "",
     "watchTitle": "",
     "watchStatus": "none",
     "watchSteps": []
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Open the Day 1 notebook under Problems. Implement <code>load_log(path, max_cm)</code> and <code>summarize_log(rows)</code> with the included CSV and JSON. Validate numeric fields, preserve measured zeroes, and export per-episode summaries.</p>",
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
    "<p>Optional warm-up: <a href=\"https://leetcode.com/problems/running-sum-of-1d-array/\" target=\"_blank\" rel=\"noopener\">1480 Running Sum of 1d Array</a></p>",
    "<p>Clean a rover log. Includes starter code, its own CSV and JSON fixture, and output checks.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/37f75cd8120f1b5b399c5df310dab2adcbdb855d/python-robotics/notebooks/01-files-and-pandas.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>The clean fixture has 240 rows in 12 episodes. The malformed test input produces 239 accepted rows and 1 rejected row. Reopening your summary shows 12 rows and 20 samples per episode for the clean fixture.</p>",
   "slots": {
    "problems": [
     "leetcode-1480",
     "colab-lab-1"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "py-telemetry-day-2",
   "num": 2,
   "theme": "CSV to rover episodes: classes and arrays",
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
    },
    {
     "id": "py-telemetry-classes-and-arrays",
     "title": "Build episode objects and NumPy arrays",
     "slug": "classes-and-arrays",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/classes-and-arrays.html",
     "readTitle": "Hands-on lab",
     "fallback": "https://numpy.org/doc/stable/user/absolute_beginners.html",
     "fallbackTitle": "NumPy: the absolute basics",
     "readOptions": [
      {
       "title": "NumPy: the absolute basics",
       "url": "https://numpy.org/doc/stable/user/absolute_beginners.html"
      }
     ],
     "watch": "",
     "watchTitle": "",
     "watchStatus": "none",
     "watchSteps": []
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Open the Day 2 notebook under Problems. Use its own CSV to define an <code>Episode</code> dataclass, produce paired NumPy arrays and plot steering. Derive <code>RoverReplayEnv</code> from <code>gymnasium.Env</code> and implement <code>reset</code> and <code>step</code> to replay one episode.</p>",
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
    "<p>Optional warm-up: <a href=\"https://leetcode.com/problems/valid-palindrome/\" target=\"_blank\" rel=\"noopener\">125 Valid Palindrome</a></p>",
    "<p>Build an episode replay. Includes starter code, its own CSV and JSON fixture, and output checks.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/37f75cd8120f1b5b399c5df310dab2adcbdb855d/python-robotics/notebooks/02-classes-and-replay.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>One episode produces observations shaped (20, 2) and controls shaped (20, 1). Resetting twice with the same seed gives the same starting observation. A 20-step replay truncates and requires a reset. The plot has units on both axes.</p>",
   "slots": {
    "problems": [
     "leetcode-125",
     "colab-lab-2"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "py-telemetry-day-3",
   "num": 3,
   "theme": "Train and run a tiny PyTorch policy",
   "week": 0,
   "label": "Day 3",
   "short": "Day 3",
   "kind": "practice",
   "concepts": [
    {
     "id": "py-telemetry-pytorch-policy",
     "title": "Fit a tiny policy and check it in replay",
     "slug": "pytorch-policy",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/pytorch-policy.html",
     "readTitle": "Hands-on lab",
     "fallback": "https://docs.pytorch.org/tutorials/beginner/basics/intro.html",
     "fallbackTitle": "PyTorch: Learn the Basics",
     "readOptions": [
      {
       "title": "PyTorch: Learn the Basics",
       "url": "https://docs.pytorch.org/tutorials/beginner/basics/intro.html"
      }
     ],
     "watch": "",
     "watchTitle": "",
     "watchStatus": "none",
     "watchSteps": []
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Open the Day 3 notebook under Problems. Train a CPU PyTorch <code>nn.Module</code> to predict steering from its included rover log. Split by complete episode, compare against a constant predictor, save and reload the model, and try single observations from a held-out run.</p>",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Train a tiny steering policy. Includes starter code, its own CSV and JSON fixture, and output checks.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/37f75cd8120f1b5b399c5df310dab2adcbdb855d/python-robotics/notebooks/03-pytorch-policy.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>No held-out episodes are used for training. The model beats a constant baseline, reproduces its predictions after reload, and handles 20 single-observation inputs. The replay checks the interface, not closed-loop steering.</p>",
   "slots": {
    "problems": [
     "colab-lab-3"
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
    "Clean telemetry",
    "Files, functions and pandas",
    "A validated log and a per-episode CSV report"
   ],
   [
    2,
    "Replay an episode",
    "Dataclasses, NumPy and Gymnasium",
    "A tested replay environment and a plot"
   ],
   [
    3,
    "Fit a tiny policy",
    "PyTorch training and evaluation",
    "A saved model and held-out error comparison"
   ]
  ],
  "intro": "Use the same rover theme in three independent coding labs. Each starter notebook includes its own synthetic fixture, so start on any day. No hardware, ROS setup or GPU."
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
   ],
   [
    "3",
    "Why split by whole episode before training instead of shuffling individual rows?",
    "<a href=\"https://learn.societyofmind.co/python-robotics/read/lessons/pytorch-policy.html\" target=\"_blank\" rel=\"noopener\">Fit a tiny policy</a>"
   ]
  ]
 },
 "answers": {
  "1": "A sensor may validly report 0 cm. None preserves the distinction between an empty series and a measured zero.",
  "2": "CSV cells are read as strings. Convert the range with int and reject invalid or out-of-range text before aggregation.",
  "3": "Adjacent observations in the same episode are correlated. Keeping an entire episode on one side of the split tests performance on a held-out run rather than one held-out row."
 },
 "leadList": [
  "Three independent 2–3 hour Colab labs. Each notebook generates its own practice files. No GPU, hardware or local setup required."
 ],
 "leadGroups": [
  {
   "title": "How to use this course",
   "items": [
    "On Learn web, choose Set up my notebooks to copy all three starters into your Google Drive. Then use Open my notebook in Colab from each exercise, including on Android after sync.",
    "Each notebook generates its own CSV and JSON in the Colab runtime. You do not need another notebook, an upload, or a Google Drive mount.",
    "Start with the exercise and code as you read. Reference material and the old warm-up clips are optional. We use PyTorch to match the robotics-learning assignments."
   ],
   "chips": [
    "Three independent labs",
    "Colab and Google Drive",
    "CPU only"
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
