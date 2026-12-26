window.PLAN = {
 "title": "Python for robotics",
 "lead": "Five independent Colab labs for Python practice. Start on any day with a fresh CPU runtime.",
 "days": [
  {
   "n": "py-telemetry-day-1",
   "num": 1,
   "theme": "Clean a telemetry log with Python",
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
      },
      {
       "title": "Think Python (PDF) · Ch. 6: Fruitful functions",
       "url": "https://greenteapress.com/thinkpython2/thinkpython2.pdf#page=73"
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
      },
      {
       "title": "Think Python (PDF) · Ch. 11: Dictionaries",
       "url": "https://greenteapress.com/thinkpython2/thinkpython2.pdf#page=125"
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
     "title": "Clean a telemetry log with Python",
     "slug": "files-and-pandas",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/files-and-pandas.html",
     "readTitle": "Hands-on lab",
     "fallback": "https://pandas.pydata.org/docs/getting_started/intro_tutorials/02_read_write.html",
     "fallbackTitle": "pandas: reading and writing tabular data",
     "readOptions": [
      {
       "title": "pandas: reading and writing tabular data",
       "url": "https://pandas.pydata.org/docs/getting_started/intro_tutorials/02_read_write.html"
      },
      {
       "title": "Think Python (PDF) · Ch. 14: Files",
       "url": "https://greenteapress.com/thinkpython2/thinkpython2.pdf#page=159"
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
   "build": "",
   "depth": "Optional: read <a href=\"https://allendowney.github.io/ThinkPython/chap10.html\" target=\"_blank\" rel=\"noopener\">Think Python, 3rd edition — Chapter 10: Dictionaries</a>. The book is available online; no PDF upload is required.",
   "refs": [],
   "problems": [
    "<p>Optional warm-up: <a href=\"https://leetcode.com/problems/running-sum-of-1d-array/\" target=\"_blank\" rel=\"noopener\">1480 Running Sum of 1d Array</a></p>",
    "<p>Clean a telemetry log with Python · 10 exercises with checks.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/74eb873fe663b9e21dc721c9b45b64c729fabb3d/python-robotics/notebooks/01-python-files.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>The standard Python and pandas summaries agree for 12 episodes. Invalid inputs and measured zeroes pass the checks.</p>",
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
   "theme": "Shape and debug NumPy arrays",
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
      },
      {
       "title": "Think Python (PDF) · 14.2: Reading and writing files",
       "url": "https://greenteapress.com/thinkpython2/thinkpython2.pdf#page=159"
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
      },
      {
       "title": "Think Python (PDF) · Appendix A: Debugging",
       "url": "https://greenteapress.com/thinkpython2/thinkpython2.pdf#page=215"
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
     "id": "py-telemetry-numpy-arrays",
     "title": "Shape and debug NumPy arrays",
     "slug": "numpy-arrays",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/numpy-arrays.html",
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
   "build": "",
   "depth": "Optional: read <a href=\"https://allendowney.github.io/ThinkPython/chap13.html\" target=\"_blank\" rel=\"noopener\">Think Python, 3rd edition — Chapter 13: Files and Databases</a>. The book is available online; no PDF upload is required.",
   "refs": [],
   "problems": [
    "<p>Optional warm-up: <a href=\"https://leetcode.com/problems/valid-palindrome/\" target=\"_blank\" rel=\"noopener\">125 Valid Palindrome</a></p>",
    "<p>Shape and debug NumPy arrays · 10 exercises with checks.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/74eb873fe663b9e21dc721c9b45b64c729fabb3d/python-robotics/notebooks/02-numpy-arrays.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Your batch has shape (12, 20, 2). A seeded sample gives repeatable results and your predictions match all 240 targets.</p>",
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
   "theme": "Collect and replay trajectories",
   "week": 0,
   "label": "Day 3",
   "short": "Day 3",
   "kind": "practice",
   "concepts": [
    {
     "id": "py-telemetry-classes-and-arrays",
     "title": "Collect and replay trajectories",
     "slug": "classes-and-arrays",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/classes-and-arrays.html",
     "readTitle": "Hands-on lab",
     "fallback": "https://gymnasium.farama.org/api/env/",
     "fallbackTitle": "Gymnasium environment API",
     "readOptions": [
      {
       "title": "Gymnasium environment API",
       "url": "https://gymnasium.farama.org/api/env/"
      },
      {
       "title": "Think Python (PDF) · Ch. 15: Classes and objects",
       "url": "https://greenteapress.com/thinkpython2/thinkpython2.pdf#page=169"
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
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Collect and replay trajectories · 10 exercises with checks.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/74eb873fe663b9e21dc721c9b45b64c729fabb3d/python-robotics/notebooks/03-environment-loops.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Changing an action changes the next Pendulum observation. Replay follows the log, scores each command and truncates at step 20.</p>",
   "slots": {
    "problems": [
     "colab-lab-3"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "py-telemetry-day-4",
   "num": 4,
   "theme": "Train and reload a PyTorch model",
   "week": 0,
   "label": "Day 4",
   "short": "Day 4",
   "kind": "practice",
   "concepts": [
    {
     "id": "py-telemetry-pytorch-policy",
     "title": "Train and reload a PyTorch model",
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
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Train and reload a PyTorch model · 11 exercises with checks.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/74eb873fe663b9e21dc721c9b45b64c729fabb3d/python-robotics/notebooks/04-pytorch-training.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Both models beat their own baselines. The loss plot and the CPU checkpoint checks pass.</p>",
   "slots": {
    "problems": [
     "colab-lab-4"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "py-telemetry-day-5",
   "num": 5,
   "theme": "Run reproducible Python experiments",
   "week": 0,
   "label": "Day 5",
   "short": "Day 5",
   "kind": "practice",
   "concepts": [
    {
     "id": "py-telemetry-experiment-scripts",
     "title": "Run reproducible Python experiments",
     "slug": "experiment-scripts",
     "read": "https://learn.societyofmind.co/python-robotics/read/lessons/experiment-scripts.html",
     "readTitle": "Hands-on lab",
     "fallback": "https://docs.python.org/3/howto/argparse.html",
     "fallbackTitle": "Python argparse tutorial",
     "readOptions": [
      {
       "title": "Python argparse tutorial",
       "url": "https://docs.python.org/3/howto/argparse.html"
      },
      {
       "title": "Think Python (PDF) · 14.9: Writing modules",
       "url": "https://greenteapress.com/thinkpython2/thinkpython2.pdf#page=165"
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
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Run reproducible Python experiments · 10 exercises with checks.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/74eb873fe663b9e21dc721c9b45b64c729fabb3d/python-robotics/notebooks/05-experiment-scripts.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>The two scripts run in a new process. Matching seeds give identical logged losses and changing the seed changes the curve.</p>",
   "slots": {
    "problems": [
     "colab-lab-5"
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
  },
  {
   "id": "think-python-2e",
   "title": "Think Python, 2nd edition",
   "unit": "personal-pdf:https://greenteapress.com/thinkpython2/thinkpython2.pdf"
  }
 ],
 "showcase": {
  "head": [
   "Day",
   "Python labs",
   "Skills",
   "Outcome"
  ],
  "rows": [
   [
    1,
    "Clean a telemetry log with Python",
    "Files, collections, dataclasses and pandas",
    "Validate a log, compare two summaries and export a report."
   ],
   [
    2,
    "Shape and debug NumPy arrays",
    "Broadcasting, indexing and matrix operations",
    "Turn a flat CSV into a batch of episodes and verify a vectorised calculation."
   ],
   [
    3,
    "Collect and replay trajectories",
    "Gymnasium, NumPy and Matplotlib",
    "Collect an action-dependent Gymnasium trajectory and compare it with a fixed recording."
   ],
   [
    4,
    "Train and reload a PyTorch model",
    "PyTorch minibatches, evaluation and checkpoints",
    "Fit a linear baseline, train a nonlinear model in minibatches and verify its saved weights."
   ],
   [
    5,
    "Run reproducible Python experiments",
    "Modules, argparse, autograd and TensorBoard",
    "Build a two-file experiment, run it from the command line and inspect TensorBoard logs."
   ]
  ],
  "intro": "Five independent Colab labs for Python practice. Start on any day with a fresh CPU runtime."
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
   ],
   [
    "4",
    "Why can subtracting a vector of shape (N,) from a column of shape (N,1) produce N squared values?",
    "<a href=\"https://learn.societyofmind.co/python-robotics/read/lessons/numpy-arrays.html\" target=\"_blank\" rel=\"noopener\">Shape and debug NumPy arrays</a>"
   ],
   [
    "5",
    "When should a Gymnasium loop reset?",
    "<a href=\"https://learn.societyofmind.co/python-robotics/read/lessons/classes-and-arrays.html\" target=\"_blank\" rel=\"noopener\">Collect and replay trajectories</a>"
   ],
   [
    "6",
    "Why protect main with a name guard?",
    "<a href=\"https://learn.societyofmind.co/python-robotics/read/lessons/experiment-scripts.html\" target=\"_blank\" rel=\"noopener\">Run reproducible Python experiments</a>"
   ]
  ]
 },
 "answers": {
  "1": "A sensor may validly report 0 cm. None preserves the distinction between an empty series and a measured zero.",
  "2": "CSV cells are read as strings. Convert the range with int and reject invalid or out-of-range text before aggregation.",
  "3": "Adjacent observations in the same episode are correlated. Keeping an entire episode on one side of the split tests performance on a held-out run rather than one held-out row.",
  "4": "Broadcasting aligns trailing axes. Reshape the vector into a column before subtracting.",
  "5": "Reset after either terminated or truncated becomes true.",
  "6": "Importing the module should define functions without parsing arguments or launching a run."
 },
 "leadList": [
  "Five independent labs, 2–3 hours each. Complete 51 exercises in a browser with no hardware or GPU requirements."
 ],
 "leadGroups": [
  {
   "title": "How to use this course",
   "items": [
    "Sign in on Learn web and choose Set up my notebooks to copy all five starters to Google Drive. Open your personal copies on web or Android after sync.",
    "Start on any day. Each notebook supplies its own data. Work through the numbered tasks in order and run the check after each change.",
    "Under Problems, open Read · Hands-on lab alongside the Colab notebook. Earlier clips and warm-ups are optional. Download generated files before resetting Colab."
   ],
   "chips": [
    "51 exercises",
    "Colab and Google Drive",
    "CPU compatible"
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
   ],
   [
    "<a href=\"https://greenteapress.com/wp/think-python-2e/\" target=\"_blank\" rel=\"noopener\">Think Python, 2nd edition</a> by Allen B. Downey (PDF, CC BY-NC 3.0)",
    "Chapters 6, 11, 14, 15 and Appendix A, opened from each day"
   ]
  ]
 },
 "notes": "Compare expected and actual output as you work through each exercise.",
 "migration": {
  "version": "python-telemetry-v1",
  "depth": {},
  "problems": {},
  "notes": {},
  "localProblems": {}
 }
};
