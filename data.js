window.PLAN = {
 "title": "C++ refresher · 21-day learning plan",
 "lead": "21 days, 12-hour windows including two hours of breaks. Learn through one conceptual outcome with Read or Watch routes. Depth, building, problem practice and retrieval remain independent.",
 "days": [
  {
   "n": "v2-1",
   "num": 1,
   "theme": "Diagnostic, compilation and tooling",
   "week": 0,
   "label": "Day 1",
   "short": "Day 1",
   "kind": "practice",
   "concepts": [
    {
     "title": "Compilation and linking",
     "id": "concept-1-1",
     "read": "https://www.learncpp.com/cpp-tutorial/introduction-to-the-compiler-linker-and-libraries/",
     "readTitle": "compile/link reading",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "compile/link reading",
       "url": "https://www.learncpp.com/cpp-tutorial/introduction-to-the-compiler-linker-and-libraries/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=3tIqpEmWMLI",
     "watchTitle": "Compiler → Linker",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Compiler",
       "url": "https://www.youtube.com/watch?v=3tIqpEmWMLI"
      },
      {
       "title": "Linker",
       "url": "https://www.youtube.com/watch?v=H4s55GgAg0I"
      }
     ]
    },
    {
     "title": "CMake/CTest",
     "id": "concept-1-2",
     "read": "https://cmake.org/cmake/help/latest/guide/tutorial/Testing%20and%20CTest.html",
     "readTitle": "official tutorial, test section",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "official tutorial, test section",
       "url": "https://cmake.org/cmake/help/latest/guide/tutorial/Testing%20and%20CTest.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=7YcbaupsY8I",
     "watchTitle": "CMake setup → CTest",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "CMake setup",
       "url": "https://www.youtube.com/watch?v=7YcbaupsY8I"
      },
      {
       "title": "CTest",
       "url": "https://www.youtube.com/watch?v=MRcztiUS7Uk&t=180s",
       "range": "03:00–41:27",
       "start": 180,
       "end": 2487
      }
     ]
    },
    {
     "title": "GDB and ASan",
     "id": "concept-1-3",
     "read": "https://learn.societyofmind.co/c++/read/lessons/01-debugging-and-sanitizers.html",
     "readTitle": "First-party article",
     "fallback": "https://sourceware.org/gdb/current/onlinedocs/gdb.html/Sample-Session.html",
     "fallbackTitle": "GDB sample session",
     "readOptions": [
      {
       "title": "GDB sample session",
       "url": "https://sourceware.org/gdb/current/onlinedocs/gdb.html/Sample-Session.html"
      },
      {
       "title": "ASan usage",
       "url": "https://clang.llvm.org/docs/AddressSanitizer.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=MTkDTjdDP3c&t=3201s",
     "watchTitle": "Shah: GDB basics and breakpoints → Shah: pointer errors and AddressSanitizer",
     "watchStatus": "partial",
     "watchEvidence": "Shah's catalog identifies the GDB chapters and ASan compilation/detection. ASan passage transcript extends through 11:35 (actual player 11:45); use Read for report anatomy and additional checks.",
     "slug": "01-debugging-and-sanitizers",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Shah: GDB basics and breakpoints",
       "url": "https://www.youtube.com/watch?v=MTkDTjdDP3c&t=3201s",
       "range": "53:21–1:28:08",
       "start": 3201,
       "end": 5288
      },
      {
       "title": "Shah: pointer errors and AddressSanitizer",
       "url": "https://www.youtube.com/watch?v=DblCoI8oAfQ",
       "range": "00:00–11:35",
       "start": 0,
       "end": 695
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Compile a small C++20 program, deliberately fix compile/link/runtime failures, then configure CMake targets, a test and Debug/sanitizer presets. Never combine two files containing main.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "tour",
     "k": "chapter",
     "x": "1",
     "l": "Ch. 1",
     "t": "The Basics"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/two-sum/\" target=\"_blank\" rel=\"noopener\">1 Two Sum</a>",
    "<a href=\"https://leetcode.com/problems/valid-palindrome/\" target=\"_blank\" rel=\"noopener\">125 Valid Palindrome</a>",
    "<a href=\"https://leetcode.com/problems/best-time-to-buy-and-sell-stock/\" target=\"_blank\" rel=\"noopener\">121 Best Time to Buy and Sell Stock</a>",
    "Explain two compiler errors."
   ],
   "done": "<p>Clean build and tests; diagnose the failures from actual tool output.</p>",
   "slots": {
    "problems": [
     "leetcode-1",
     "leetcode-125",
     "leetcode-121",
     "local-1"
    ]
   },
   "oldNoteKeys": [
    "w1"
   ]
  },
  {
   "n": "v2-2",
   "num": 2,
   "theme": "Classes, lifetime and RAII",
   "week": 0,
   "label": "Day 2",
   "short": "Day 2",
   "kind": "practice",
   "concepts": [
    {
     "title": "Class design and initialization",
     "id": "concept-2-1",
     "read": "https://learn.societyofmind.co/c++/read/lessons/02-class-invariants.html",
     "readTitle": "First-party article",
     "fallback": "https://www.learncpp.com/cpp-tutorial/constructor-member-initializer-lists/",
     "fallbackTitle": "initializer lists",
     "readOptions": [
      {
       "title": "initializer lists",
       "url": "https://www.learncpp.com/cpp-tutorial/constructor-member-initializer-lists/"
      },
      {
       "title": "constructor invariants",
       "url": "https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines#Rc-ctor"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=DIZkD_-9_J8",
     "watchTitle": "Class design and invariants → Cherno: constructor initializer lists",
     "watchStatus": "curated",
     "watchEvidence": "Transcript identifies invariant material at 28:33 and constructor preconditions at 29:40/32:22; the short second passage addresses initializer-list syntax and declaration order at 1:30. Use Read for worked invariant tests.",
     "slug": "02-class-invariants",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Class design and invariants",
       "url": "https://www.youtube.com/watch?v=DIZkD_-9_J8",
       "range": "00:00–34:21",
       "start": 0,
       "end": 2061
      },
      {
       "title": "Cherno: constructor initializer lists",
       "url": "https://www.youtube.com/watch?v=1nfuYMXjZsA",
       "range": "00:00–06:21",
       "start": 0,
       "end": 381
      }
     ]
    },
    {
     "title": "RAII and Rule of Zero",
     "id": "concept-2-2",
     "read": "https://www.learncpp.com/cpp-tutorial/introduction-to-destructors/",
     "readTitle": "destructors",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "destructors",
       "url": "https://www.learncpp.com/cpp-tutorial/introduction-to-destructors/"
      },
      {
       "title": "Rule of Zero",
       "url": "https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines#Rc-zero"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=7Qgd9B1KuMQ",
     "watchTitle": "O'Dwyer resource management",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "O'Dwyer resource management",
       "url": "https://www.youtube.com/watch?v=7Qgd9B1KuMQ"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Noisy lifetime tracer, invariant-bearing vector-backed Stack and scope timer; test empty/invalid states. Use standard RAII.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "tour",
     "k": "chapter",
     "x": "2",
     "l": "Ch. 2",
     "t": "User-Defined Types"
    },
    {
     "b": "tour",
     "k": "chapter",
     "x": "5",
     "l": "Ch. 5",
     "t": "Classes"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/design-parking-system/\" target=\"_blank\" rel=\"noopener\">1603 Design Parking System</a>",
    "<a href=\"https://leetcode.com/problems/min-stack/\" target=\"_blank\" rel=\"noopener\">155 Min Stack</a>",
    "<a href=\"https://leetcode.com/problems/valid-parentheses/\" target=\"_blank\" rel=\"noopener\">20 Valid Parentheses</a>",
    "Predict construction and destruction order."
   ],
   "done": "<p>Explain lifetime vs scope and which pieces own resources; show tests covering invariants.</p>",
   "slots": {
    "problems": [
     "leetcode-1603",
     "leetcode-155",
     "leetcode-20",
     "local-2"
    ]
   },
   "oldNoteKeys": [
    "w2"
   ]
  },
  {
   "n": "v2-3",
   "num": 3,
   "theme": "Values, moves, exceptions and special members",
   "week": 0,
   "label": "Day 3",
   "short": "Day 3",
   "kind": "practice",
   "concepts": [
    {
     "title": "Copy/move and value categories",
     "id": "concept-3-1",
     "read": "https://www.learncpp.com/cpp-tutorial/rvalue-references/",
     "readTitle": "rvalue references",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "rvalue references",
       "url": "https://www.learncpp.com/cpp-tutorial/rvalue-references/"
      },
      {
       "title": "std::move",
       "url": "https://www.learncpp.com/cpp-tutorial/stdmove/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=St0MNEU5b0o",
     "watchTitle": "Iglberger Part 1",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Iglberger Part 1",
       "url": "https://www.youtube.com/watch?v=St0MNEU5b0o"
      }
     ]
    },
    {
     "title": "Special members and guarantees",
     "id": "concept-3-2",
     "read": "https://www.learncpp.com/cpp-tutorial/stdmove_if_noexcept/",
     "readTitle": "move_if_noexcept",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "move_if_noexcept",
       "url": "https://www.learncpp.com/cpp-tutorial/stdmove_if_noexcept/"
      },
      {
       "title": "noexcept",
       "url": "https://www.learncpp.com/cpp-tutorial/exception-specifications-and-noexcept/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=knEaMpytRMA",
     "watchTitle": "Fertig: copy, move and noexcept → Iglberger: exception guarantees",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Fertig: copy, move and noexcept",
       "url": "https://www.youtube.com/watch?v=knEaMpytRMA"
      },
      {
       "title": "Iglberger: exception guarantees",
       "url": "https://www.youtube.com/watch?v=0ojB8c0xUd8&t=1340s",
       "range": "22:20–57:24",
       "start": 1340,
       "end": 3444
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Implement and test a concrete owning buffer, then compare with a Rule-of-Zero vector-backed design; test moved-from, self-assignment and failure paths.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "tour",
     "k": "chapter",
     "x": "4",
     "l": "Ch. 4",
     "t": "Error Handling"
    },
    {
     "b": "tour",
     "k": "chapter",
     "x": "6",
     "l": "Ch. 6",
     "t": "Essential Operations"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "14",
     "l": "Item 14",
     "t": "Declare functions noexcept if they won't emit exceptions"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "17",
     "l": "Item 17",
     "t": "Understand special member function generation"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "23",
     "l": "Item 23",
     "t": "Understand std::move and std::forward"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "29",
     "l": "Item 29",
     "t": "Assume that move operations are not present, not cheap, and not used"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/merge-intervals/\" target=\"_blank\" rel=\"noopener\">56 Merge Intervals</a>",
    "<a href=\"https://leetcode.com/problems/product-of-array-except-self/\" target=\"_blank\" rel=\"noopener\">238 Product Except Self</a>",
    "Trace copies versus moves; reason about exception guarantees."
   ],
   "done": "<p>Predict special-member behavior and state why any noexcept declaration is actually valid.</p>",
   "slots": {
    "problems": [
     "leetcode-56",
     "leetcode-238",
     "local-3"
    ]
   },
   "oldNoteKeys": [
    "1"
   ]
  },
  {
   "n": "v2-4",
   "num": 4,
   "theme": "Memory ownership and smart pointers",
   "week": 0,
   "label": "Day 4",
   "short": "Day 4",
   "kind": "practice",
   "concepts": [
    {
     "title": "Lifetime and allocation",
     "id": "concept-4-1",
     "read": "https://www.learncpp.com/cpp-tutorial/dynamic-memory-allocation-with-new-and-delete/",
     "readTitle": "allocation",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "allocation",
       "url": "https://www.learncpp.com/cpp-tutorial/dynamic-memory-allocation-with-new-and-delete/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=wJ1L2nSIV1s",
     "watchTitle": "Cherno storage walkthrough",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Cherno storage walkthrough",
       "url": "https://www.youtube.com/watch?v=wJ1L2nSIV1s"
      }
     ]
    },
    {
     "title": "Unique/shared/weak ownership",
     "id": "concept-4-2",
     "read": "https://www.learncpp.com/cpp-tutorial/stdunique_ptr/",
     "readTitle": "unique_ptr",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "unique_ptr",
       "url": "https://www.learncpp.com/cpp-tutorial/stdunique_ptr/"
      },
      {
       "title": "shared_ptr",
       "url": "https://www.learncpp.com/cpp-tutorial/stdshared_ptr/"
      },
      {
       "title": "cycles",
       "url": "https://www.learncpp.com/cpp-tutorial/circular-dependency-issues-with-stdshared_ptr-and-stdweak_ptr/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=YokY6HzLkXs",
     "watchTitle": "Olsen: smart pointers",
     "watchStatus": "curated",
     "watchEvidence": "Transcript identifies unique_ptr at 7:22, shared_ptr at 22:04, weak_ptr at 37:01 and non-owning/liveness checks at 37:26–37:35. Use Read/Build for a worked circular-ownership example.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Olsen: smart pointers",
       "url": "https://www.youtube.com/watch?v=YokY6HzLkXs"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Detect an isolated leak on supported tooling, fix with unique_ptr then vector where appropriate; implement a singly owned list, draw an ownership graph and break a shared cycle with weak_ptr.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "tour",
     "k": "section",
     "x": "15.2",
     "l": "§ 15.2",
     "t": "Pointers"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "18",
     "l": "Item 18",
     "t": "Use std::unique_ptr for exclusive-ownership resource management"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "19",
     "l": "Item 19",
     "t": "Use std::shared_ptr for shared-ownership resource management"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "20",
     "l": "Item 20",
     "t": "Use std::weak_ptr for std::shared_ptr-like pointers that can dangle"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "21",
     "l": "Item 21",
     "t": "Prefer std::make_unique and std::make_shared to direct use of new"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/reverse-linked-list/\" target=\"_blank\" rel=\"noopener\">206 Reverse Linked List</a>",
    "<a href=\"https://leetcode.com/problems/merge-two-sorted-lists/\" target=\"_blank\" rel=\"noopener\">21 Merge Two Sorted Lists</a>",
    "<a href=\"https://leetcode.com/problems/linked-list-cycle/\" target=\"_blank\" rel=\"noopener\">141 Linked List Cycle</a>",
    "<a href=\"https://leetcode.com/problems/copy-list-with-random-pointer/\" target=\"_blank\" rel=\"noopener\">138 Copy List with Random Pointer</a>",
    "Draw ownership graph and describe a cycle."
   ],
   "done": "<p>Ownership diagram matches implementation; relevant sanitizers clean; explain when raw pointer/reference is non-owning.</p>",
   "slots": {
    "problems": [
     "leetcode-206",
     "leetcode-21",
     "leetcode-141",
     "leetcode-138",
     "local-4"
    ]
   },
   "oldNoteKeys": [
    "w4"
   ]
  },
  {
   "n": "v2-5",
   "num": 5,
   "theme": "Containers, algorithms and lambdas",
   "week": 0,
   "label": "Day 5",
   "short": "Day 5",
   "kind": "practice",
   "concepts": [
    {
     "title": "Containers and complexity",
     "id": "concept-5-1",
     "read": "https://learn.societyofmind.co/c++/read/lessons/05-container-selection.html",
     "readTitle": "First-party article",
     "fallback": "https://en.cppreference.com/cpp/container",
     "fallbackTitle": "container comparison tables",
     "readOptions": [
      {
       "title": "container comparison tables",
       "url": "https://en.cppreference.com/cpp/container"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=ZMUKa2kWtTk",
     "watchTitle": "Grimm containers · chapter 1 → Grimm containers · chapter 2",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": "05-container-selection",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Grimm containers · chapter 1",
       "url": "https://www.youtube.com/watch?v=ZMUKa2kWtTk",
       "range": "00:00–37:37",
       "start": 0,
       "end": 2257
      },
      {
       "title": "Grimm containers · chapter 2",
       "url": "https://www.youtube.com/watch?v=ZMUKa2kWtTk&t=2731s",
       "range": "45:31–58:41",
       "start": 2731,
       "end": 3521
      }
     ]
    },
    {
     "title": "Iterators and algorithms",
     "id": "concept-5-2",
     "read": "https://www.learncpp.com/cpp-tutorial/introduction-to-iterators/",
     "readTitle": "iterators",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "iterators",
       "url": "https://www.learncpp.com/cpp-tutorial/introduction-to-iterators/"
      },
      {
       "title": "algorithms",
       "url": "https://www.learncpp.com/cpp-tutorial/introduction-to-standard-library-algorithms/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=26aW6aBVpk0",
     "watchTitle": "Josuttis iterators · chapter 1 → Josuttis iterators · chapter 2",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Josuttis iterators · chapter 1",
       "url": "https://www.youtube.com/watch?v=26aW6aBVpk0",
       "range": "00:00–25:42",
       "start": 0,
       "end": 1542
      },
      {
       "title": "Josuttis iterators · chapter 2",
       "url": "https://www.youtube.com/watch?v=26aW6aBVpk0&t=2026s",
       "range": "33:46–47:52",
       "start": 2026,
       "end": 2872
      }
     ]
    },
    {
     "title": "Lambdas and captured state",
     "id": "concept-5-3",
     "read": "https://andreasfertig.com/blog/2020/11/under-the-covers-of-cpp-lambdas-part-2-captures-captures-captures/",
     "readTitle": "Fertig captures",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Fertig captures",
       "url": "https://andreasfertig.com/blog/2020/11/under-the-covers-of-cpp-lambdas-part-2-captures-captures-captures/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=3jCOwajNch0",
     "watchTitle": "Lambdas and captures",
     "watchStatus": "curated",
     "watchEvidence": "Selected transcript covers a returned closure with a dangling local-reference capture at 16:08–16:23, move capture at 16:58 and captured state at 25:54.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Lambdas and captures",
       "url": "https://www.youtube.com/watch?v=3jCOwajNch0",
       "range": "00:00–40:30",
       "start": 0,
       "end": 2430
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Word counter with deterministic tie-break, two dedup strategies and complexity comparison. Write a hash-table invariant sketch for Day 7.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "tour",
     "k": "section",
     "x": "10.2",
     "l": "§ 10.2",
     "t": "Strings"
    },
    {
     "b": "tour",
     "k": "chapter",
     "x": "12",
     "l": "Ch. 12",
     "t": "Containers"
    },
    {
     "b": "tour",
     "k": "chapter",
     "x": "13",
     "l": "Ch. 13",
     "t": "Algorithms"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "31",
     "l": "Item 31",
     "t": "Avoid default capture modes"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "32",
     "l": "Item 32",
     "t": "Use init capture to move objects into closures"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "42",
     "l": "Item 42",
     "t": "Consider emplacement instead of insertion"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/valid-anagram/\" target=\"_blank\" rel=\"noopener\">242 Valid Anagram</a>",
    "<a href=\"https://leetcode.com/problems/contains-duplicate/\" target=\"_blank\" rel=\"noopener\">217 Contains Duplicate</a>",
    "<a href=\"https://leetcode.com/problems/sort-array-by-increasing-frequency/\" target=\"_blank\" rel=\"noopener\">1636 Sort Array by Increasing Frequency</a>",
    "<a href=\"https://leetcode.com/problems/implement-queue-using-stacks/\" target=\"_blank\" rel=\"noopener\">232 Implement Queue using Stacks</a>",
    "<a href=\"https://leetcode.com/problems/lru-cache/\" target=\"_blank\" rel=\"noopener\">146 LRU Cache</a>",
    "<a href=\"https://leetcode.com/problems/group-anagrams/\" target=\"_blank\" rel=\"noopener\">49 Group Anagrams</a>",
    "Compare complexities on empty and adversarial input."
   ],
   "done": "<p>Justify container choice and invalidation implications; handle empty and adversarial inputs.</p>",
   "slots": {
    "problems": [
     "leetcode-242",
     "leetcode-217",
     "leetcode-1636",
     "leetcode-232",
     "leetcode-146",
     "leetcode-49",
     "local-5"
    ]
   },
   "oldNoteKeys": [
    "w3"
   ]
  },
  {
   "n": "v2-6",
   "num": 6,
   "theme": "Templates, deduction and forwarding",
   "week": 0,
   "label": "Day 6",
   "short": "Day 6",
   "kind": "practice",
   "concepts": [
    {
     "title": "Function/class templates and deduction",
     "id": "concept-6-1",
     "read": "https://www.learncpp.com/cpp-tutorial/function-templates/",
     "readTitle": "function templates",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "function templates",
       "url": "https://www.learncpp.com/cpp-tutorial/function-templates/"
      },
      {
       "title": "class templates",
       "url": "https://www.learncpp.com/cpp-tutorial/class-templates/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=VNJ4wiuxJM4",
     "watchTitle": "Fertig Templates Part 1, 1:04:45 verified on player",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Fertig Templates Part 1, 1:04:45 verified on player",
       "url": "https://www.youtube.com/watch?v=VNJ4wiuxJM4"
      }
     ]
    },
    {
     "title": "Forwarding",
     "id": "concept-6-2",
     "read": "https://learn.societyofmind.co/c++/read/lessons/06-perfect-forwarding.html",
     "readTitle": "First-party article",
     "fallback": "https://bajamircea.github.io/coding/cpp/2016/04/07/move-forward.html",
     "fallbackTitle": "move versus forward",
     "readOptions": [
      {
       "title": "move versus forward",
       "url": "https://bajamircea.github.io/coding/cpp/2016/04/07/move-forward.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=pIzaZbKUw2s",
     "watchTitle": "Iglberger: forwarding",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": "06-perfect-forwarding",
     "legacy": [
      "d2-topics-2",
      "d2-videos-1"
     ],
     "watchSteps": [
      {
       "title": "Iglberger: forwarding",
       "url": "https://www.youtube.com/watch?v=pIzaZbKUw2s"
      }
     ]
    },
    {
     "title": "Folds and compile-time branch",
     "id": "concept-6-3",
     "read": "https://www.modernescpp.com/index.php/from-variadic-templates-to-fold-expressions/",
     "readTitle": "folds",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "folds",
       "url": "https://www.modernescpp.com/index.php/from-variadic-templates-to-fold-expressions/"
      },
      {
       "title": "if constexpr",
       "url": "https://www.learncpp.com/cpp-tutorial/constexpr-if-statements/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=lrtngtstZ1g",
     "watchTitle": "Packs and folds → if constexpr",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Packs and folds",
       "url": "https://www.youtube.com/watch?v=lrtngtstZ1g"
      },
      {
       "title": "if constexpr",
       "url": "https://www.youtube.com/watch?v=95CWXtQz8oE"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Generalize the tested concrete Buffer to Buffer&lt;T&gt;; forward constructor arguments; test move-only and throwing types. Compare handwritten behavior to standard containers.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "tour",
     "k": "chapter",
     "x": "7",
     "l": "Ch. 7",
     "t": "Templates"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "24",
     "l": "Item 24",
     "t": "Distinguish universal references from rvalue references"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "25",
     "l": "Item 25",
     "t": "Use std::move on rvalue references, std::forward on universal references"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/implement-trie-prefix-tree/\" target=\"_blank\" rel=\"noopener\">208 Implement Trie</a>",
    "Write a forwarding matrix for lvalue/rvalue, const and move-only inputs."
   ],
   "done": "<p>Explain deduction, cv/ref behavior and what is instantiated; test template behavior across representative types.</p>",
   "slots": {
    "problems": [
     "leetcode-208",
     "local-6"
    ]
   },
   "oldNoteKeys": [
    "2"
   ]
  },
  {
   "n": "v2-7",
   "num": 7,
   "theme": "Concepts, constexpr and generic data structures",
   "week": 0,
   "label": "Day 7",
   "short": "Day 7",
   "kind": "practice",
   "concepts": [
    {
     "title": "Concepts and constant evaluation",
     "id": "concept-7-1",
     "read": "https://www.cppstories.com/2021/concepts-intro/",
     "readTitle": "C++20 concepts",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "C++20 concepts",
       "url": "https://www.cppstories.com/2021/concepts-intro/"
      },
      {
       "title": "consteval",
       "url": "https://www.learncpp.com/cpp-tutorial/constexpr-functions-part-3-and-consteval/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=_FoXWnrGuNU",
     "watchTitle": "Fertig: concepts → Fertig: constant evaluation",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [
      "d4-topics-4",
      "d4-videos-3"
     ],
     "watchSteps": [
      {
       "title": "Fertig: concepts",
       "url": "https://www.youtube.com/watch?v=_FoXWnrGuNU"
      },
      {
       "title": "Fertig: constant evaluation",
       "url": "https://www.youtube.com/watch?v=hLakx0KYiR0&t=1515s",
       "range": "25:15–57:38",
       "start": 1515,
       "end": 3458
      }
     ]
    },
    {
     "title": "Bounded containers",
     "id": "concept-7-2",
     "read": "https://learn.societyofmind.co/c++/read/lessons/07-bounded-storage.html",
     "readTitle": "First-party article",
     "fallback": "https://www.boost.org/doc/libs/1_80_0/doc/html/boost/container/static_vector.html",
     "fallbackTitle": "Boost static_vector",
     "readOptions": [
      {
       "title": "Boost static_vector",
       "url": "https://www.boost.org/doc/libs/1_80_0/doc/html/boost/container/static_vector.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=I8QJLGI0GOE",
     "watchTitle": "Stone fixed capacity · chapter 1 → Stone fixed capacity · chapter 2",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": "07-bounded-storage",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Stone fixed capacity · chapter 1",
       "url": "https://www.youtube.com/watch?v=I8QJLGI0GOE",
       "range": "00:00–16:00",
       "start": 0,
       "end": 960
      },
      {
       "title": "Stone fixed capacity · chapter 2",
       "url": "https://www.youtube.com/watch?v=I8QJLGI0GOE&t=1131s",
       "range": "18:51–24:35",
       "start": 1131,
       "end": 1475
      }
     ]
    },
    {
     "title": "Hash tables",
     "id": "concept-7-3",
     "read": "https://craftinginterpreters.com/hash-tables.html",
     "readTitle": "Crafting Interpreters",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Crafting Interpreters",
       "url": "https://craftinginterpreters.com/hash-tables.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=eBgKVqFUUlA&t=216s",
     "watchTitle": "Hash tables",
     "watchStatus": "curated",
     "watchEvidence": "Selected transcript covers rehashing at 14:32/25:11, tombstone/removal at 28:23/29:09 and resizing at 36:42. Use Read/Build for the implementation checks.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Hash tables",
       "url": "https://www.youtube.com/watch?v=eBgKVqFUUlA&t=216s",
       "range": "03:36–39:50",
       "start": 216,
       "end": 2390
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Build a bounded StaticVector&lt;T,N&gt; with explicitly tested element lifetime. Continue the educational open-addressing HashMap from Day 5 invariants (probe, tombstone, rehash); milestone first correct basic implementation, then advance. CRTP contrast only where it teaches an actual trade-off.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "tour",
     "k": "chapter",
     "x": "8",
     "l": "Ch. 8",
     "t": "Concepts and Generic Programming"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "15",
     "l": "Item 15",
     "t": "Use constexpr whenever possible"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/design-hashmap/\" target=\"_blank\" rel=\"noopener\">706 Design HashMap</a>",
    "<a href=\"https://leetcode.com/problems/design-hashset/\" target=\"_blank\" rel=\"noopener\">705 Design HashSet</a>",
    "Compile-time rejection and boundary tests."
   ],
   "done": "<p>Correct capacity, erase and rehash behavior demonstrated; constraints carry understandable failure messages.</p>",
   "slots": {
    "problems": [
     "leetcode-706",
     "leetcode-705",
     "local-7"
    ]
   },
   "oldNoteKeys": [
    "4"
   ]
  },
  {
   "n": "v2-8",
   "num": 8,
   "theme": "Modern library idioms, views and safety",
   "week": 1,
   "label": "Day 8",
   "short": "Day 8",
   "kind": "practice",
   "concepts": [
    {
     "title": "Views and lifetimes",
     "id": "concept-8-1",
     "read": "https://abseil.io/tips/180",
     "readTitle": "Abseil ownership/lifetime",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Abseil ownership/lifetime",
       "url": "https://abseil.io/tips/180"
      },
      {
       "title": "span",
       "url": "https://www.cppstories.com/2023/span-cpp20/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=PEvkBmuMIr8",
     "watchTitle": "Lopez/Okade",
     "watchStatus": "curated",
     "watchEvidence": "Publisher and selected transcript cover string_view pitfalls (25:13), span (34:38) and a case study (46:18). Selected passage 00:00–54:32; player full 1:03:35.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Lopez/Okade",
       "url": "https://www.youtube.com/watch?v=PEvkBmuMIr8",
       "range": "00:00–54:32",
       "start": 0,
       "end": 3272
      }
     ]
    },
    {
     "title": "Algebraic data types",
     "id": "concept-8-2",
     "read": "https://www.cppstories.com/2018/05/using-optional/",
     "readTitle": "optional",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "optional",
       "url": "https://www.cppstories.com/2018/05/using-optional/"
      },
      {
       "title": "variant/visit",
       "url": "https://www.cppstories.com/2018/06/variant/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=OJzmWqCCZaM",
     "watchTitle": "O'Dwyer, 1:10:15 full",
     "watchStatus": "curated",
     "watchEvidence": "Publisher and checked selection cover pair/tuple, optional and variant/visit. Player duration 1:10:15.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "O'Dwyer, 1:10:15 full",
       "url": "https://www.youtube.com/watch?v=OJzmWqCCZaM"
      }
     ]
    },
    {
     "title": "C++20 ranges",
     "id": "concept-8-3",
     "read": "https://learn.microsoft.com/en-us/cpp/standard-library/ranges?view=msvc-170",
     "readTitle": "standard ranges",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "standard ranges",
       "url": "https://learn.microsoft.com/en-us/cpp/standard-library/ranges?view=msvc-170"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=eJCA2fynzME",
     "watchTitle": "Iglberger",
     "watchStatus": "curated",
     "watchEvidence": "Selected transcript covers C++20 range algorithms (13:30), partition (17:21), stable partition/rotate (24:25) and accumulate (29:08); the selected passage stops before Q&A.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Iglberger",
       "url": "https://www.youtube.com/watch?v=eJCA2fynzME",
       "range": "00:00–51:43",
       "start": 0,
       "end": 3103
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Refactor a data utility to use tested views with explicit lifetimes. Start Waypoint in one repository: add an app target, a test target, a small classroom floor-plan fixture, and module interfaces. Use the <a href=\"https://github.com/ddlyRabbit/knowledge_fountain/tree/main/projects/waypoint\" target=\"_blank\" rel=\"noopener\">Waypoint lab and runnable reference</a> as your project map.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "tour",
     "k": "chapter",
     "x": "14",
     "l": "Ch. 14",
     "t": "Ranges"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/top-k-frequent-elements/\" target=\"_blank\" rel=\"noopener\">347 Top K Frequent Elements</a>",
    "<a href=\"https://leetcode.com/problems/kth-largest-element-in-an-array/\" target=\"_blank\" rel=\"noopener\">215 Kth Largest Element</a>",
    "<a href=\"https://leetcode.com/problems/kth-largest-element-in-a-stream/\" target=\"_blank\" rel=\"noopener\">703 Kth Largest in a Stream</a>",
    "<a href=\"https://leetcode.com/problems/find-median-from-data-stream/\" target=\"_blank\" rel=\"noopener\">295 Find Median from Data Stream</a>",
    "<a href=\"https://leetcode.com/problems/sliding-window-maximum/\" target=\"_blank\" rel=\"noopener\">239 Sliding Window Maximum</a>",
    "<a href=\"https://leetcode.com/problems/kth-smallest-element-in-a-sorted-matrix/\" target=\"_blank\" rel=\"noopener\">378 Kth Smallest in Sorted Matrix</a>",
    "<a href=\"https://leetcode.com/problems/insert-delete-getrandom-o1/\" target=\"_blank\" rel=\"noopener\">380 Insert Delete GetRandom O(1)</a>",
    "<a href=\"https://leetcode.com/problems/lfu-cache/\" target=\"_blank\" rel=\"noopener\">460 LFU Cache</a>",
    "Reproduce and fix a dangling view."
   ],
   "done": "<p>A clean build runs one fixture test; later code lives in this same project.</p>",
   "slots": {
    "problems": [
     "leetcode-347",
     "leetcode-215",
     "leetcode-703",
     "leetcode-295",
     "leetcode-239",
     "leetcode-378",
     "leetcode-380",
     "leetcode-460",
     "local-8"
    ]
   },
   "oldNoteKeys": [
    "3"
   ]
  },
  {
   "n": "v2-9",
   "num": 9,
   "theme": "Frames, transforms and quaternions",
   "week": 1,
   "label": "Day 9",
   "short": "Day 9",
   "kind": "practice",
   "concepts": [
    {
     "title": "Rotation intuition",
     "id": "concept-9-1",
     "read": "https://www.3blue1brown.com/lessons/quaternions-and-3d-rotation/",
     "readTitle": "creator lesson",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "creator lesson",
       "url": "https://www.3blue1brown.com/lessons/quaternions-and-3d-rotation/"
      },
      {
       "title": "interactive explanation",
       "url": "https://eater.net/quaternions"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=zjMuIxRvygQ",
     "watchTitle": "3D rotations",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "3D rotations",
       "url": "https://www.youtube.com/watch?v=zjMuIxRvygQ"
      }
     ]
    },
    {
     "title": "Transforms and rotation matrices",
     "id": "concept-9-2",
     "read": "https://modernrobotics.northwestern.edu/chapters/chapter3/",
     "readTitle": "Modern Robotics Ch. 3",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Modern Robotics Ch. 3",
       "url": "https://modernrobotics.northwestern.edu/chapters/chapter3/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=OZucG1DY_sY",
     "watchTitle": "SO(3), part 1 · 2:54 → SO(3), part 2 · 4:14 → SE(3) · 6:22",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "SO(3), part 1 · 2:54",
       "url": "https://www.youtube.com/watch?v=OZucG1DY_sY"
      },
      {
       "title": "SO(3), part 2 · 4:14",
       "url": "https://www.youtube.com/watch?v=6KIPusOv5fA"
      },
      {
       "title": "SE(3) · 6:22",
       "url": "https://www.youtube.com/watch?v=vlb3P7arbkU"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Define world-to-cell and cell-to-world conventions for the classroom map; use the graphics exercise to check axis and rotation conventions. Write round-trip and edge tests before drawing the map.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "mr",
     "k": "chapter",
     "x": "3",
     "l": "Ch. 3",
     "t": "Rigid-Body Motions"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/max-points-on-a-line/\" target=\"_blank\" rel=\"noopener\">149 Max Points on a Line</a>",
    "<a href=\"https://leetcode.com/problems/rectangle-area/\" target=\"_blank\" rel=\"noopener\">223 Rectangle Area</a>",
    "<a href=\"https://leetcode.com/problems/rotate-image/\" target=\"_blank\" rel=\"noopener\">48 Rotate Image</a>",
    "<a href=\"https://leetcode.com/problems/valid-square/\" target=\"_blank\" rel=\"noopener\">593 Valid Square</a>",
    "<a href=\"https://leetcode.com/problems/check-if-it-is-a-straight-line/\" target=\"_blank\" rel=\"noopener\">1232 Check If It Is a Straight Line</a>",
    "Check abstract coordinate transforms on known examples."
   ],
   "done": "<p>An asymmetric fixture catches swapped axes and off-by-one bounds.</p>",
   "slots": {
    "problems": [
     "leetcode-149",
     "leetcode-223",
     "leetcode-48",
     "leetcode-593",
     "leetcode-1232",
     "local-9"
    ]
   },
   "oldNoteKeys": [
    "8"
   ]
  },
  {
   "n": "v2-10",
   "num": 10,
   "theme": "Occupancy grid and ray-casting",
   "week": 1,
   "label": "Day 10",
   "short": "Day 10",
   "kind": "practice",
   "concepts": [
    {
     "title": "Occupancy and coordinates",
     "id": "concept-10-1",
     "read": "https://learn.societyofmind.co/c++/read/lessons/10-grid-traversal.html",
     "readTitle": "First-party article",
     "fallback": "https://www.mathworks.com/help/nav/ug/occupancy-grids.html",
     "fallbackTitle": "occupancy read",
     "readOptions": [
      {
       "title": "occupancy read",
       "url": "https://www.mathworks.com/help/nav/ug/occupancy-grids.html"
      }
     ],
     "watch": "https://www.mathworks.com/videos/mapping-for-mobile-robots-and-ugv-1633683705814.html",
     "watchTitle": "same-author mapping, 10:01",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": "10-grid-traversal",
     "legacy": [],
     "watchSteps": [
      {
       "title": "same-author mapping, 10:01",
       "url": "https://www.mathworks.com/videos/mapping-for-mobile-robots-and-ugv-1633683705814.html"
      }
     ]
    },
    {
     "title": "Line/voxel traversal",
     "id": "concept-10-2",
     "read": "https://www.cs.utexas.edu/~bajaj/graphics2012/cs354/lectures/lect02.pdf",
     "readTitle": "Bresenham example",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Bresenham example",
       "url": "https://www.cs.utexas.edu/~bajaj/graphics2012/cs354/lectures/lect02.pdf"
      },
      {
       "title": "original traversal paper, targeted",
       "url": "https://www.eecs.yorku.ca/~amana/research/grid.pdf"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=NbSee-XM7WA",
     "watchTitle": "2D DDA walkthrough",
     "watchStatus": "partial",
     "watchEvidence": "2D DDA walkthrough only; it is not Bresenham or the 3D voxel traversal paper. Use Read for those distinct algorithms.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "2D DDA walkthrough",
       "url": "https://www.youtube.com/watch?v=NbSee-XM7WA",
       "range": "00:00–29:03",
       "start": 0,
       "end": 1743
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Build an occupancy grid from the room fixture and expose checked row-major access. Use the first-party grid lesson to trace a sample ray on paper and explain free, occupied, and unknown cells. The required demo uses a known map; sensor-based mapping is an extension.</p>",
   "depth": "Application and source review; no duplicate book checklist.",
   "refs": [],
   "problems": [
    "<a href=\"https://leetcode.com/problems/spiral-matrix/\" target=\"_blank\" rel=\"noopener\">54 Spiral Matrix</a>",
    "Diagnose row/column ordering and boundary cases."
   ],
   "done": "<p>Start, walls, rectangular dimensions, and out-of-bounds cases are covered by tests.</p>",
   "slots": {
    "problems": [
     "leetcode-54",
     "local-10"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "v2-11",
   "num": 11,
   "theme": "Deterministic vehicle simulation and PID",
   "week": 1,
   "label": "Day 11",
   "short": "Day 11",
   "kind": "practice",
   "concepts": [
    {
     "title": "Kinematics",
     "id": "concept-11-1",
     "read": "https://modernrobotics.northwestern.edu/nu-gm-book-resource/13-3-1-modeling-of-nonholonomic-wheeled-mobile-robots/",
     "readTitle": "Lynch companion",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Lynch companion",
       "url": "https://modernrobotics.northwestern.edu/nu-gm-book-resource/13-3-1-modeling-of-nonholonomic-wheeled-mobile-robots/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=fPHVhlRFFCk",
     "watchTitle": "same lecture, official 5:00",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "same lecture, official 5:00",
       "url": "https://www.youtube.com/watch?v=fPHVhlRFFCk"
      }
     ]
    },
    {
     "title": "Fixed step intuition",
     "id": "concept-11-2",
     "read": "https://gafferongames.com/post/fix_your_timestep/",
     "readTitle": "fixed-step versus variable-step sections",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "fixed-step versus variable-step sections",
       "url": "https://gafferongames.com/post/fix_your_timestep/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=lW6ZtvQVzyg",
     "watchTitle": "Romeo illustrated overview",
     "watchStatus": "partial",
     "watchEvidence": "Fixed-step worked context partial",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Romeo illustrated overview",
       "url": "https://www.youtube.com/watch?v=lW6ZtvQVzyg"
      }
     ]
    },
    {
     "title": "PID in practice",
     "id": "concept-11-3",
     "read": "https://www.mathworks.com/discovery/pid-control.html",
     "readTitle": "PID read",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "PID read",
       "url": "https://www.mathworks.com/discovery/pid-control.html"
      },
      {
       "title": "anti-windup",
       "url": "https://www.mathworks.com/help/simulink/slref/anti-windup-control-using-a-pid-controller.html"
      }
     ],
     "watch": "https://www.mathworks.com/videos/understanding-pid-control-part-1-what-is-pid-control--1527089264373.html",
     "watchTitle": "What Is PID Control? (MathWorks · 11:41) → Anti-windup for PID control (MathWorks · 10:43)",
     "watchStatus": "curated",
     "watchEvidence": "Publisher identifies the fundamentals and anti-windup episodes. The remaining series is optional; use Read for the reference implementation.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "What Is PID Control? (MathWorks · 11:41)",
       "url": "https://www.mathworks.com/videos/understanding-pid-control-part-1-what-is-pid-control--1527089264373.html"
      },
      {
       "title": "Anti-windup for PID control (MathWorks · 10:43)",
       "url": "https://www.mathworks.com/videos/understanding-pid-control-part-2-expanding-beyond-a-simple-integral-1528310418260.html"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Add a fixed-step simulator with one legal adjacent cell per tick. Feed it a short scripted move sequence and record accepted moves and blocked moves. Compare fixed versus variable time steps and document why the beginner demo uses a discrete model.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "mr",
     "k": "chapter",
     "x": "11",
     "l": "Ch. 11",
     "t": "Robot Control"
    },
    {
     "b": "mr",
     "k": "chapter",
     "x": "13",
     "l": "Ch. 13",
     "t": "Wheeled Mobile Robots"
    },
    {
     "b": "pr",
     "k": "chapter",
     "x": "5",
     "l": "Ch. 5",
     "t": "Robot Motion"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/robot-bounded-in-circle/\" target=\"_blank\" rel=\"noopener\">1041 Robot Bounded in Circle</a>",
    "<a href=\"https://leetcode.com/problems/walking-robot-simulation/\" target=\"_blank\" rel=\"noopener\">874 Walking Robot Simulation</a>",
    "Explain the assumptions of a toy motion model."
   ],
   "done": "<p>The rover follows a scripted turn and rejects a wall step without changing its pose.</p>",
   "slots": {
    "problems": [
     "leetcode-1041",
     "leetcode-874",
     "local-11"
    ]
   },
   "oldNoteKeys": [
    "11"
   ]
  },
  {
   "n": "v2-12",
   "num": 12,
   "theme": "Concurrency foundations and blocking transport",
   "week": 1,
   "label": "Day 12",
   "short": "Day 12",
   "kind": "practice",
   "concepts": [
    {
     "title": "Threading, locks and CV",
     "id": "concept-12-1",
     "read": "https://learn.societyofmind.co/c++/read/lessons/12-condition-variables.html",
     "readTitle": "First-party article",
     "fallback": "https://timsong-cpp.github.io/cppwp/n4861/thread.condition.condvar",
     "fallbackTitle": "C++20 predicate wait",
     "readOptions": [
      {
       "title": "C++20 predicate wait",
       "url": "https://timsong-cpp.github.io/cppwp/n4861/thread.condition.condvar"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=F6Ipn7gCOsY",
     "watchTitle": "O'Dwyer 1:04:28",
     "watchStatus": "partial",
     "watchEvidence": "The condition-variable selection is unchanged. For the full concurrent shutdown scenario, continue with Read and Build.",
     "slug": "12-condition-variables",
     "legacy": [],
     "watchSteps": [
      {
       "title": "O'Dwyer 1:04:28",
       "url": "https://www.youtube.com/watch?v=F6Ipn7gCOsY"
      }
     ]
    },
    {
     "title": "Cancellation and join",
     "id": "concept-12-2",
     "read": "https://learn.societyofmind.co/c++/read/lessons/12-cooperative-cancellation.html",
     "readTitle": "First-party article",
     "fallback": "https://www.josuttis.com/cppstd20/code/lib/stopcv.cpp.html",
     "fallbackTitle": "Josuttis worked reading",
     "readOptions": [
      {
       "title": "Josuttis worked reading",
       "url": "https://www.josuttis.com/cppstd20/code/lib/stopcv.cpp.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=A7sVFJLJM-A&t=631s",
     "watchTitle": "Cooperative cancellation",
     "watchStatus": "partial",
     "watchEvidence": "For the full concurrent shutdown scenario, continue with Read and Build.",
     "slug": "12-cooperative-cancellation",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Cooperative cancellation",
       "url": "https://www.youtube.com/watch?v=A7sVFJLJM-A&t=631s",
       "range": "10:31–24:08",
       "start": 631,
       "end": 1448
      }
     ]
    },
    {
     "title": "Diagnose races",
     "id": "concept-12-3",
     "read": "https://learn.societyofmind.co/c++/read/lessons/12-thread-sanitizer.html",
     "readTitle": "First-party article",
     "fallback": "https://clang.llvm.org/docs/ThreadSanitizer.html",
     "fallbackTitle": "Clang TSan",
     "readOptions": [
      {
       "title": "Clang TSan",
       "url": "https://clang.llvm.org/docs/ThreadSanitizer.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=SiI3-pJ6MMU",
     "watchTitle": "Greg Law, 10:48",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": "12-thread-sanitizer",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Greg Law, 10:48",
       "url": "https://www.youtube.com/watch?v=SiI3-pJ6MMU"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Build a typed bounded queue for simulator tick records. Make overflow and cancellation policies explicit; test waiting producers and consumers and a clean shutdown before wiring it to telemetry.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "ccia",
     "k": "chapter",
     "x": "3",
     "l": "Ch. 3",
     "t": "Sharing data between threads"
    },
    {
     "b": "ccia",
     "k": "chapter",
     "x": "4",
     "l": "Ch. 4",
     "t": "Synchronizing concurrent operations"
    },
    {
     "b": "ccia",
     "k": "chapter",
     "x": "6",
     "l": "Ch. 6",
     "t": "Designing lock-based concurrent data structures"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/print-in-order/\" target=\"_blank\" rel=\"noopener\">1114 Print in Order</a>",
    "<a href=\"https://leetcode.com/problems/print-foobar-alternately/\" target=\"_blank\" rel=\"noopener\">1115 Print FooBar Alternately</a>",
    "<a href=\"https://leetcode.com/problems/design-bounded-blocking-queue/\" target=\"_blank\" rel=\"noopener\">1188 Bounded Blocking Queue</a>",
    "<a href=\"https://leetcode.com/problems/the-dining-philosophers/\" target=\"_blank\" rel=\"noopener\">1226 Dining Philosophers</a>",
    "Trace clean shutdown and waiting states."
   ],
   "done": "<p>Tests cover overflow, cancelled waits, and terminating without a dangling thread.</p>",
   "slots": {
    "problems": [
     "leetcode-1114",
     "leetcode-1115",
     "leetcode-1188",
     "leetcode-1226",
     "local-12"
    ]
   },
   "oldNoteKeys": [
    "5"
   ]
  },
  {
   "n": "v2-13",
   "num": 13,
   "theme": "Atomics, memory model and SPSC",
   "week": 1,
   "label": "Day 13",
   "short": "Day 13",
   "kind": "practice",
   "concepts": [
    {
     "title": "Memory model",
     "id": "concept-13-1",
     "read": "https://preshing.com/20120913/acquire-and-release-semantics/",
     "readTitle": "acquire/release",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "acquire/release",
       "url": "https://preshing.com/20120913/acquire-and-release-semantics/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=ZQFzMfHIxng",
     "watchTitle": "Pikus atomics",
     "watchStatus": "curated",
     "watchEvidence": "Selected transcript covers memory orders (43:24) and acquire/release (46:10); selected passage stops before Q&A. Player full 1:14:22.",
     "slug": null,
     "legacy": [
      "d5-topics-2",
      "d5-videos-100"
     ],
     "watchSteps": [
      {
       "title": "Pikus atomics",
       "url": "https://www.youtube.com/watch?v=ZQFzMfHIxng",
       "range": "00:00–1:00:05",
       "start": 0,
       "end": 3605
      }
     ]
    },
    {
     "title": "SPSC workable baseline",
     "id": "concept-13-2",
     "read": "https://github.com/CharlesFrasch/cppcon2023",
     "readTitle": "author staged code/tests/slides",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "author staged code/tests/slides",
       "url": "https://github.com/CharlesFrasch/cppcon2023"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=K3P_Lmq6pw0",
     "watchTitle": "Frasch",
     "watchStatus": "curated",
     "watchEvidence": "Publisher and selected transcript cover staged FIFO: circular queue (6:02), thread-safety discussion (16:18–20:11) and benchmarks (46:17). Selected passage stops before Q&A.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Frasch",
       "url": "https://www.youtube.com/watch?v=K3P_Lmq6pw0",
       "range": "00:00–50:50",
       "start": 0,
       "end": 3050
      }
     ]
    },
    {
     "title": "False sharing",
     "id": "concept-13-3",
     "read": "https://coffeebeforearch.github.io/2019/12/28/false-sharing-tutorial.html",
     "readTitle": "author worked text",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "author worked text",
       "url": "https://coffeebeforearch.github.io/2019/12/28/false-sharing-tutorial.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=BP6NxVxDQIs&t=2628s",
     "watchTitle": "Doumler",
     "watchStatus": "curated",
     "watchEvidence": "Selected transcript passage 43:48–48:08 addresses false sharing; publisher describes hardware effects and benchmark examples.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Doumler",
       "url": "https://www.youtube.com/watch?v=BP6NxVxDQIs&t=2628s",
       "range": "43:48–48:08",
       "start": 2628,
       "end": 2888
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Implement an SPSC queue for the same tick records. Check wrap-around, full and empty cases, and object lifetime. Benchmark it against Day 12 on the same workload; keep the simpler transport if the added complexity does not pay off.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "ccia",
     "k": "chapter",
     "x": "5",
     "l": "Ch. 5",
     "t": "The C++ memory model and operations on atomic types"
    },
    {
     "b": "ccia",
     "k": "chapter",
     "x": "7",
     "l": "Ch. 7",
     "t": "Designing lock-free concurrent data structures"
    },
    {
     "b": "emc",
     "k": "item",
     "x": "40",
     "l": "Item 40",
     "t": "Use std::atomic for concurrency, volatile for special memory"
    }
   ],
   "problems": [
    "Trace happens-before; describe benchmark uncertainty."
   ],
   "done": "<p>A repeatable benchmark and queue tests support the transport choice.</p>",
   "slots": {
    "problems": [
     "local-13"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "v2-14",
   "num": 14,
   "theme": "Runtime, telemetry and allocation",
   "week": 1,
   "label": "Day 14",
   "short": "Day 14",
   "kind": "practice",
   "concepts": [
    {
     "title": "Timing principles",
     "id": "concept-14-1",
     "read": "https://learn.societyofmind.co/c++/read/lessons/14-runtime-timing.html",
     "readTitle": "First-party article",
     "fallback": "https://design.ros2.org/articles/realtime_background.html",
     "fallbackTitle": "ROS real-time rationale",
     "readOptions": [
      {
       "title": "ROS real-time rationale",
       "url": "https://design.ros2.org/articles/realtime_background.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=P32hvk8b13M&t=2490s",
     "watchTitle": "Timing principles",
     "watchStatus": "partial",
     "watchEvidence": "Runtime timing coverage is partial; use Read for the worked example.",
     "slug": "14-runtime-timing",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Timing principles",
       "url": "https://www.youtube.com/watch?v=P32hvk8b13M&t=2490s",
       "range": "41:30–53:17",
       "start": 2490,
       "end": 3197
      }
     ]
    },
    {
     "title": "PMR",
     "id": "concept-14-2",
     "read": "https://www.modernescpp.com/index.php/polymorphic-allocators-in-c17/",
     "readTitle": "PMR read",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "PMR read",
       "url": "https://www.modernescpp.com/index.php/polymorphic-allocators-in-c17/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=Zt0q3OEeuB0",
     "watchTitle": "Turner",
     "watchStatus": "curated",
     "watchEvidence": "Selected transcript covers monotonic resources (1:42), pools (4:03), default/null resources (8:47) and allocation tracing (11:27). Stops before advanced chapter at 18:00. Distinct from RTOS scheduling.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Turner",
       "url": "https://www.youtube.com/watch?v=Zt0q3OEeuB0",
       "range": "00:00–18:00",
       "start": 0,
       "end": 1080
      }
     ]
    },
    {
     "title": "Byte-order concept",
     "id": "concept-14-3",
     "read": "https://learn.societyofmind.co/c++/read/lessons/14-portable-binary-layout.html",
     "readTitle": "First-party article",
     "fallback": "https://www.boost.org/doc/libs/latest/libs/endian/doc/html/endian.html",
     "fallbackTitle": "Boost.Endian introduction",
     "readOptions": [
      {
       "title": "Boost.Endian introduction",
       "url": "https://www.boost.org/doc/libs/latest/libs/endian/doc/html/endian.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=8OxtBxXfJHw&t=571s",
     "watchTitle": "Endianness",
     "watchStatus": "partial",
     "watchEvidence": "This selection covers endianness. Use Read for the full portable binary format example.",
     "slug": "14-portable-binary-layout",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Endianness",
       "url": "https://www.youtube.com/watch?v=8OxtBxXfJHw&t=571s",
       "range": "09:31–13:47",
       "start": 571,
       "end": 827
      }
     ]
    },
    {
     "title": "RTOS context",
     "id": "concept-14-4",
     "read": "https://learn.societyofmind.co/c++/read/lessons/14-memory-resources-and-rtos.html",
     "readTitle": "First-party article",
     "fallback": "https://www.modernescpp.com/index.php/polymorphic-allocators-in-c17/",
     "fallbackTitle": "Background: PMR only (overlaps previous concept)",
     "readOptions": [
      {
       "title": "Background: PMR only (overlaps previous concept)",
       "url": "https://www.modernescpp.com/index.php/polymorphic-allocators-in-c17/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=C2xKhxROmhA",
     "watchTitle": "Shawn Hymel — Introduction to RTOS Part 11: Priority Inversion (DigiKey)",
     "watchStatus": "partial",
     "watchEvidence": "Watch focuses on RTOS priority inversion; use the scheduling section of the first-party Read article for context. The PMR section is background for the separate PMR pairing.",
     "slug": "14-memory-resources-and-rtos",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Shawn Hymel — Introduction to RTOS Part 11: Priority Inversion (DigiKey)",
       "url": "https://www.youtube.com/watch?v=C2xKhxROmhA"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Add a timing and telemetry module for Waypoint. Record missed deadlines; test a bounded PMR pool as a separate exercise. Encode tick records with an explicit version, byte order, and field bounds. Do not write raw struct bytes as a file format.</p>",
   "depth": "Application and source review; no duplicate book checklist.",
   "refs": [],
   "problems": [
    "<a href=\"https://leetcode.com/problems/number-of-1-bits/\" target=\"_blank\" rel=\"noopener\">191 Number of 1 Bits</a>",
    "<a href=\"https://leetcode.com/problems/reverse-bits/\" target=\"_blank\" rel=\"noopener\">190 Reverse Bits</a>",
    "<a href=\"https://leetcode.com/problems/sum-of-two-integers/\" target=\"_blank\" rel=\"noopener\">371 Sum of Two Integers</a>",
    "<a href=\"https://leetcode.com/problems/single-number/\" target=\"_blank\" rel=\"noopener\">136 Single Number</a>",
    "<a href=\"https://leetcode.com/problems/task-scheduler/\" target=\"_blank\" rel=\"noopener\">621 Task Scheduler</a>",
    "Compare cache layouts and scheduling assumptions for a desktop application."
   ],
   "done": "<p>Golden bytes round-trip; truncated or unknown-version records fail safely.</p>",
   "slots": {
    "problems": [
     "leetcode-191",
     "leetcode-190",
     "leetcode-371",
     "leetcode-136",
     "leetcode-621",
     "local-14"
    ]
   },
   "oldNoteKeys": [
    "6"
   ]
  },
  {
   "n": "v2-15",
   "num": 15,
   "theme": "Estimation I: uncertainty and linear Kalman filter",
   "week": 2,
   "label": "Day 15",
   "short": "Day 15",
   "kind": "practice",
   "concepts": [
    {
     "title": "Model and uncertainty",
     "id": "concept-15-1",
     "read": "https://www.mathworks.com/help/driving/ug/linear-kalman-filters.html",
     "readTitle": "MathWorks linear KF reading",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "MathWorks linear KF reading",
       "url": "https://www.mathworks.com/help/driving/ug/linear-kalman-filters.html"
      }
     ],
     "watch": "https://uk.mathworks.com/videos/understanding-kalman-filters-part-3-optimal-state-estimator--1490710645421.html",
     "watchTitle": "Part 3 full 6:42",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Part 3 full 6:42",
       "url": "https://uk.mathworks.com/videos/understanding-kalman-filters-part-3-optimal-state-estimator--1490710645421.html"
      }
     ]
    },
    {
     "title": "Predict/update and gain",
     "id": "concept-15-2",
     "read": "https://www.kalmanfilter.net/kalman-filter-tutorial.html",
     "readTitle": "linear sections",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "linear sections",
       "url": "https://www.kalmanfilter.net/kalman-filter-tutorial.html"
      }
     ],
     "watch": "https://www.mathworks.com/videos/understanding-kalman-filters-part-4-optimal-state-estimator-algorithm--1493129749201.html",
     "watchTitle": "Part 4 full 8:36, transcript",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Part 4 full 8:36, transcript",
       "url": "https://www.mathworks.com/videos/understanding-kalman-filters-part-4-optimal-state-estimator-algorithm--1493129749201.html"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Use deterministic noisy odometry to estimate the rover’s cell-space position. Add position observations and compare odometry-only with a simple predict/correct update against simulator ground truth.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "pr",
     "k": "chapter",
     "x": "3",
     "l": "Ch. 3",
     "t": "Gaussian Filters"
    },
    {
     "b": "pr",
     "k": "section",
     "x": "3.2",
     "l": "§ 3.2",
     "t": "The Kalman Filter"
    }
   ],
   "problems": [
    "Hand-run a simple non-navigation statistical example."
   ],
   "done": "<p>A trace shows error and uncertainty before and after correction.</p>",
   "slots": {
    "problems": [
     "local-15"
    ]
   },
   "oldNoteKeys": [
    "9"
   ]
  },
  {
   "n": "v2-16",
   "num": 16,
   "theme": "Estimation II: EKF, UKF and sensor limitations",
   "week": 2,
   "label": "Day 16",
   "short": "Day 16",
   "kind": "practice",
   "concepts": [
    {
     "title": "EKF and UKF compare",
     "id": "concept-16-1",
     "read": "https://learn.societyofmind.co/c++/read/lessons/16-nonlinear-estimation-intuition.html",
     "readTitle": "First-party article",
     "fallback": "https://www.mathworks.com/help/fusion/ug/introduction-to-estimation-filters.html",
     "fallbackTitle": "same-depth MathWorks selection",
     "readOptions": [
      {
       "title": "same-depth MathWorks selection",
       "url": "https://www.mathworks.com/help/fusion/ug/introduction-to-estimation-filters.html"
      }
     ],
     "watch": "https://www.mathworks.com/videos/understanding-kalman-filters-part-5-nonlinear-state-estimators-1495052905460.html",
     "watchTitle": "Part 5 full 7:21, transcript",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": "16-nonlinear-estimation-intuition",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Part 5 full 7:21, transcript",
       "url": "https://www.mathworks.com/videos/understanding-kalman-filters-part-5-nonlinear-state-estimators-1495052905460.html"
      }
     ]
    },
    {
     "title": "VIO architecture and limitations",
     "id": "concept-16-2",
     "read": "https://pgeneva.com/downloads/notes/2021_vins_tutorial_v6_split.pdf",
     "readTitle": "Geneva slides 6–12",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Geneva slides 6–12",
       "url": "https://pgeneva.com/downloads/notes/2021_vins_tutorial_v6_split.pdf"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=xlDbuw6skag&t=2350s",
     "watchTitle": "ICRA workshop",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "ICRA workshop",
       "url": "https://www.youtube.com/watch?v=xlDbuw6skag&t=2350s",
       "range": "39:10–1:43:08",
       "start": 2350,
       "end": 6188
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Withhold two scheduled position observations, then resume them. Record uncertainty during the gap and after correction. Separately compare the linear rover model with the nonlinear estimator example in Read; do not make that extension a dependency of the rover.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "pr",
     "k": "section",
     "x": "3.3",
     "l": "§ 3.3",
     "t": "The Extended Kalman Filter"
    },
    {
     "b": "pr",
     "k": "section",
     "x": "3.4",
     "l": "§ 3.4",
     "t": "The Unscented Kalman Filter"
    },
    {
     "b": "pr",
     "k": "section",
     "x": "7.4",
     "l": "§ 7.4",
     "t": "EKF Localization"
    },
    {
     "b": "labbe",
     "k": "chapter",
     "x": "10",
     "l": "Ch. 10",
     "t": "Unscented Kalman Filter"
    },
    {
     "b": "labbe",
     "k": "chapter",
     "x": "11",
     "l": "Ch. 11",
     "t": "Extended Kalman Filters"
    }
   ],
   "problems": [
    "Compare estimating assumptions at a conceptual level."
   ],
   "done": "<p>Both rover traces reproduce; the report explains what the toy estimate cannot claim.</p>",
   "slots": {
    "problems": [
     "local-16"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "v2-17",
   "num": 17,
   "theme": "Discrete planning: BFS, Dijkstra and A*",
   "week": 2,
   "label": "Day 17",
   "short": "Day 17",
   "kind": "practice",
   "concepts": [
    {
     "title": "BFS, Dijkstra and A*",
     "id": "concept-17-1",
     "read": "https://www.redblobgames.com/pathfinding/a-star/introduction.html",
     "readTitle": "Red Blob interactive chapter sections",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Red Blob interactive chapter sections",
       "url": "https://www.redblobgames.com/pathfinding/a-star/introduction.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=s-CYnVz-uh4",
     "watchTitle": "MIT 6.006: Breadth-first search → Dijkstra → A*",
     "watchStatus": "curated",
     "watchEvidence": "MIT OpenCourseWare identifies the BFS lecture; the existing Dijkstra and A* selections cover the other algorithms. Use Read for the interactive comparison; no exact MIT passage range is claimed.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "MIT 6.006: Breadth-first search",
       "url": "https://www.youtube.com/watch?v=s-CYnVz-uh4"
      },
      {
       "title": "Dijkstra",
       "url": "https://www.youtube.com/watch?v=GazC3A4OQTE"
      },
      {
       "title": "A*",
       "url": "https://www.youtube.com/watch?v=-L-WgKMFuhE"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Build shortest-path search on the same occupancy grid. Start with BFS on unit-cost moves; compare A* on the same fixture as an extension. Test blocked endpoints, unreachable goals and an already-complete route.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "lav",
     "k": "section",
     "x": "2.2",
     "l": "§ 2.2",
     "t": "Searching for Feasible Plans"
    },
    {
     "b": "mr",
     "k": "chapter",
     "x": "10",
     "l": "Ch. 10",
     "t": "Motion Planning"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/number-of-islands/\" target=\"_blank\" rel=\"noopener\">200 Number of Islands</a>",
    "<a href=\"https://leetcode.com/problems/rotting-oranges/\" target=\"_blank\" rel=\"noopener\">994 Rotting Oranges</a>",
    "<a href=\"https://leetcode.com/problems/shortest-path-in-binary-matrix/\" target=\"_blank\" rel=\"noopener\">1091 Shortest Path in Binary Matrix</a>",
    "<a href=\"https://leetcode.com/problems/network-delay-time/\" target=\"_blank\" rel=\"noopener\">743 Network Delay Time</a>",
    "<a href=\"https://leetcode.com/problems/path-with-minimum-effort/\" target=\"_blank\" rel=\"noopener\">1631 Path With Minimum Effort</a>",
    "<a href=\"https://leetcode.com/problems/cheapest-flights-within-k-stops/\" target=\"_blank\" rel=\"noopener\">787 Cheapest Flights Within K Stops</a>",
    "<a href=\"https://leetcode.com/problems/course-schedule/\" target=\"_blank\" rel=\"noopener\">207 Course Schedule</a>",
    "<a href=\"https://leetcode.com/problems/clone-graph/\" target=\"_blank\" rel=\"noopener\">133 Clone Graph</a>",
    "<a href=\"https://leetcode.com/problems/word-search/\" target=\"_blank\" rel=\"noopener\">79 Word Search</a>",
    "Explain costs and complexity for an abstract graph."
   ],
   "done": "<p>Known classroom route has nine legal moves; a disconnected room produces no route.</p>",
   "slots": {
    "problems": [
     "leetcode-200",
     "leetcode-994",
     "leetcode-1091",
     "leetcode-743",
     "leetcode-1631",
     "leetcode-787",
     "leetcode-207",
     "leetcode-133",
     "leetcode-79",
     "local-17"
    ]
   },
   "oldNoteKeys": [
    "10"
   ]
  },
  {
   "n": "v2-18",
   "num": 18,
   "theme": "Sampling and tracking: RRT, RRT* and pure pursuit",
   "week": 2,
   "label": "Day 18",
   "short": "Day 18",
   "kind": "practice",
   "concepts": [
    {
     "title": "RRT/RRT*",
     "id": "concept-18-1",
     "read": "https://modernrobotics.northwestern.edu/nu-gm-book-resource/10-5-sampling-methods-for-motion-planning-part-2-of-2/",
     "readTitle": "Modern Robotics: RRT (Part 2 transcript)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Modern Robotics: RRT (Part 2 transcript)",
       "url": "https://modernrobotics.northwestern.edu/nu-gm-book-resource/10-5-sampling-methods-for-motion-planning-part-2-of-2/"
      },
      {
       "title": "Optional contrast: PRM (Part 1 transcript)",
       "url": "https://modernrobotics.northwestern.edu/nu-gm-book-resource/10-5-sampling-methods-for-motion-planning-part-1-of-2/"
      }
     ],
     "watch": "https://www.mathworks.com/videos/autonomous-navigation-part-4-path-planning-with-a-and-rrt-1594987710455.html",
     "watchTitle": "MathWorks context and examples, 17:54",
     "watchStatus": "curated",
     "watchEvidence": "MathWorks publisher description names RRT and RRT* in an A*/sampling-based overview. Modern Robotics Part 2 is RRT; Part 1 is optional PRM contrast.",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "MathWorks context and examples, 17:54",
       "url": "https://www.mathworks.com/videos/autonomous-navigation-part-4-path-planning-with-a-and-rrt-1594987710455.html"
      }
     ]
    },
    {
     "title": "Nonholonomic paths",
     "id": "concept-18-2",
     "read": "https://modernrobotics.northwestern.edu/nu-gm-book-resource/13-3-3-motion-planning-for-nonholonomic-mobile-robots/",
     "readTitle": "same author transcript and embedded video",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "same author transcript and embedded video",
       "url": "https://modernrobotics.northwestern.edu/nu-gm-book-resource/13-3-3-motion-planning-for-nonholonomic-mobile-robots/"
      }
     ],
     "watch": "https://modernrobotics.northwestern.edu/nu-gm-book-resource/13-3-3-motion-planning-for-nonholonomic-mobile-robots/",
     "watchTitle": "Author's embedded video + transcript",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Author's embedded video + transcript",
       "url": "https://modernrobotics.northwestern.edu/nu-gm-book-resource/13-3-3-motion-planning-for-nonholonomic-mobile-robots/"
      }
     ]
    },
    {
     "title": "Pure pursuit",
     "id": "concept-18-3",
     "read": "https://www.mathworks.com/help/robotics/ug/pure-pursuit-controller.html",
     "readTitle": "same-author concept reading",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "same-author concept reading",
       "url": "https://www.mathworks.com/help/robotics/ug/pure-pursuit-controller.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=zMdoLO4kRKg",
     "watchTitle": "vehicle tracking example",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "vehicle tracking example",
       "url": "https://www.youtube.com/watch?v=zMdoLO4kRKg"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Join the simulator and planner with a one-cell waypoint follower. Advance only after a legal tick and stop clearly if an estimated move and the simulation guard disagree. Contrast other planning and tracking approaches in Read/Watch without depending on them for the demo.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "lav",
     "k": "section",
     "x": "5.5",
     "l": "§ 5.5",
     "t": "Rapidly Exploring Dense Trees"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/k-closest-points-to-origin/\" target=\"_blank\" rel=\"noopener\">973 K Closest Points</a>",
    "Compare research assumptions without implementing navigation or path tracking."
   ],
   "done": "<p>Both nominal and missing-observation runs arrive; an unreachable goal emits no moves.</p>",
   "slots": {
    "problems": [
     "leetcode-973",
     "local-18"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "v2-19",
   "num": 19,
   "theme": "System integration, contracts and ROS 2",
   "week": 2,
   "label": "Day 19",
   "short": "Day 19",
   "kind": "practice",
   "concepts": [
    {
     "title": "Nodes and topics",
     "id": "concept-19-1",
     "read": "https://github.com/ros2/ros2_documentation/blob/jazzy/source/Tutorials/Beginner-CLI-Tools/Understanding-ROS2-Nodes/Understanding-ROS2-Nodes.rst",
     "readTitle": "Jazzy nodes read",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Jazzy nodes read",
       "url": "https://github.com/ros2/ros2_documentation/blob/jazzy/source/Tutorials/Beginner-CLI-Tools/Understanding-ROS2-Nodes/Understanding-ROS2-Nodes.rst"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=Gg25GfA456o&t=699s",
     "watchTitle": "Nodes → Topics",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Nodes",
       "url": "https://www.youtube.com/watch?v=Gg25GfA456o&t=699s",
       "range": "11:39–21:29",
       "start": 699,
       "end": 1289
      },
      {
       "title": "Topics",
       "url": "https://www.youtube.com/watch?v=Gg25GfA456o&t=3815s",
       "range": "1:03:35–1:14:05",
       "start": 3815,
       "end": 4445
      }
     ]
    },
    {
     "title": "Executors, QoS and DDS",
     "id": "concept-19-2",
     "read": "https://learn.societyofmind.co/c++/read/lessons/19-middleware-concepts.html",
     "readTitle": "First-party article",
     "fallback": "https://docs.vulcanexus.org/en/jazzy/ros2_documentation/source/How-To-Guides/Using-callback-groups.html",
     "fallbackTitle": "Jazzy callback groups",
     "readOptions": [
      {
       "title": "Jazzy callback groups",
       "url": "https://docs.vulcanexus.org/en/jazzy/ros2_documentation/source/How-To-Guides/Using-callback-groups.html"
      },
      {
       "title": "Jazzy QoS",
       "url": "https://repo.test.ros2.org/en/jazzy/Concepts/Intermediate/About-Quality-of-Service-Settings.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=csRiu24Tmiw",
     "watchTitle": "The Construct: executors and callback groups → ROSCon 2019: QoS policies and DDS relationship",
     "watchStatus": "partial",
     "watchEvidence": "The Construct selection covers executors/callback groups; ROSCon publisher and slides cover QoS policies and their DDS relationship. The latter reflects ROS 2 Dashing; use Read for current Jazzy behavior and details of DDS middleware. The conference recording's playback/duration was not verified.",
     "slug": "19-middleware-concepts",
     "legacy": [],
     "watchSteps": [
      {
       "title": "The Construct: executors and callback groups",
       "url": "https://www.youtube.com/watch?v=csRiu24Tmiw"
      },
      {
       "title": "ROSCon 2019: QoS policies and DDS relationship",
       "url": "https://vimeo.com/379127762"
      }
     ]
    },
    {
     "title": "Record/replay",
     "id": "concept-19-3",
     "read": "https://github.com/ros2/ros2_documentation/blob/jazzy/source/Tutorials/Beginner-CLI-Tools/Recording-And-Playing-Back-Data/Recording-And-Playing-Back-Data.rst",
     "readTitle": "Jazzy tutorial",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Jazzy tutorial",
       "url": "https://github.com/ros2/ros2_documentation/blob/jazzy/source/Tutorials/Beginner-CLI-Tools/Recording-And-Playing-Back-Data/Recording-And-Playing-Back-Data.rst"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=a-O1qM9_S7k",
     "watchTitle": "00:00–10:07 transcript-supported",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "00:00–10:07 transcript-supported",
       "url": "https://www.youtube.com/watch?v=a-O1qM9_S7k",
       "range": "00:00–10:07",
       "start": 0,
       "end": 607
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Integrate simulator, estimator, route planner, and recorder behind explicit interfaces. Extend the reference with input replay: feed recorded versioned tick inputs into a fresh run and compare outputs. Do the ROS 2 publisher/subscriber lab separately so the main demo builds with only C++20.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "ccia",
     "k": "chapter",
     "x": "8",
     "l": "Ch. 8",
     "t": "Designing concurrent code"
    }
   ],
   "problems": [
    "<a href=\"https://leetcode.com/problems/time-based-key-value-store/\" target=\"_blank\" rel=\"noopener\">981 Time Based Key-Value Store</a>",
    "<a href=\"https://leetcode.com/problems/design-underground-system/\" target=\"_blank\" rel=\"noopener\">1396 Design Underground System</a>",
    "Trace a message from producer to consumer in your architecture diagram; identify ownership, queueing and error boundaries."
   ],
   "done": "<p>The live and replayed traces agree on route, poses, and finish status.</p>",
   "slots": {
    "problems": [
     "leetcode-981",
     "leetcode-1396",
     "retained-local-16-2"
    ]
   },
   "oldNoteKeys": [
    "12"
   ]
  },
  {
   "n": "v2-20",
   "num": 20,
   "theme": "Mastery: debugging, OOP internals and review",
   "week": 2,
   "label": "Day 20",
   "short": "Day 20",
   "kind": "practice",
   "concepts": [
    {
     "title": "Polymorphism and slicing",
     "id": "concept-20-1",
     "read": "https://www.learncpp.com/cpp-tutorial/object-slicing/",
     "readTitle": "slicing",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "slicing",
       "url": "https://www.learncpp.com/cpp-tutorial/object-slicing/"
      },
      {
       "title": "virtual destructor guideline",
       "url": "https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines#Rc-dtor-virtual"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=oUALDqvCbWs&t=800s",
     "watchTitle": "13:20–21:05, worked chapter topics",
     "watchStatus": "curated",
     "watchEvidence": "Curated concept candidate; final playback and alignment review pending",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "13:20–21:05, worked chapter topics",
       "url": "https://www.youtube.com/watch?v=oUALDqvCbWs&t=800s",
       "range": "13:20–21:05",
       "start": 800,
       "end": 1265
      }
     ]
    },
    {
     "title": "UB and evidence",
     "id": "concept-20-2",
     "read": "https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html",
     "readTitle": "UBSan introduction/usage",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "UBSan introduction/usage",
       "url": "https://clang.llvm.org/docs/UndefinedBehaviorSanitizer.html"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=k9N8OrhrSZw",
     "watchTitle": "Pikus context and demonstrations, transcript",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Pikus context and demonstrations, transcript",
       "url": "https://www.youtube.com/watch?v=k9N8OrhrSZw",
       "range": "00:00–32:28",
       "start": 0,
       "end": 1948
      }
     ]
    },
    {
     "title": "Type erasure",
     "id": "concept-20-3",
     "read": "https://quuxplusone.github.io/blog/2019/03/18/what-is-type-erasure/",
     "readTitle": "O'Dwyer exact article",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "O'Dwyer exact article",
       "url": "https://quuxplusone.github.io/blog/2019/03/18/what-is-type-erasure/"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=tbUCHifyT24",
     "watchTitle": "same-author talk,",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "same-author talk,",
       "url": "https://www.youtube.com/watch?v=tbUCHifyT24",
       "range": "00:00–45:33",
       "start": 0,
       "end": 2733
      }
     ]
    },
    {
     "title": "Shared ownership internals",
     "id": "concept-20-4",
     "read": "https://devblogs.microsoft.com/oldnewthing/20230814-00/?p=108597",
     "readTitle": "control block implementation example",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "control block implementation example",
       "url": "https://devblogs.microsoft.com/oldnewthing/20230814-00/?p=108597"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=xGDLkt-jBJ4&t=1069s",
     "watchTitle": "O'Dwyer",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "O'Dwyer",
       "url": "https://www.youtube.com/watch?v=xGDLkt-jBJ4&t=1069s",
       "range": "17:49–47:11",
       "start": 1069,
       "end": 2831
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Find a reproducible fault in Waypoint. Capture a failing trace, write a regression test, then fix it and rerun the nominal, missing-observation, and blocked-room scenarios. Review lifetime and design assumptions.</p>",
   "depth": "Assigned original book sections.",
   "refs": [
    {
     "b": "ccia",
     "k": "chapter",
     "x": "11",
     "l": "Ch. 11",
     "t": "Testing and debugging multithreaded applications"
    }
   ],
   "problems": [
    "Concept Quiz: explain each answer before revealing it"
   ],
   "done": "<p>Before-and-after test evidence shows what was fixed and which failure mode it protects.</p>",
   "slots": {
    "problems": [
     "retained-local-11-3"
    ]
   },
   "oldNoteKeys": [
    "7",
    "14"
   ]
  },
  {
   "n": "v2-21",
   "num": 21,
   "theme": "Reproducible release, documentation and learning review",
   "week": 2,
   "label": "Day 21",
   "short": "Day 21",
   "kind": "practice",
   "concepts": [
    {
     "title": "ADR and trade-offs",
     "id": "concept-21-1",
     "read": "https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions",
     "readTitle": "Nygard original",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Nygard original",
       "url": "https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=Akv39MNdR1M",
     "watchTitle": "Van Dongen full 15:26",
     "watchStatus": "curated",
     "watchEvidence": "Published chapter/publisher or transcript evidence; timing only as stated",
     "slug": null,
     "legacy": [],
     "watchSteps": [
      {
       "title": "Van Dongen full 15:26",
       "url": "https://www.youtube.com/watch?v=Akv39MNdR1M"
      }
     ]
    },
    {
     "title": "Meaningful measurement",
     "id": "concept-21-2",
     "read": "https://learn.societyofmind.co/c++/read/lessons/21-benchmarking.html",
     "readTitle": "First-party article",
     "fallback": "https://github.com/google/benchmark/blob/main/docs/user_guide.md",
     "fallbackTitle": "Google Benchmark timing/repetitions/statistics",
     "readOptions": [
      {
       "title": "Google Benchmark timing/repetitions/statistics",
       "url": "https://github.com/google/benchmark/blob/main/docs/user_guide.md"
      },
      {
       "title": "variance guide",
       "url": "https://github.com/google/benchmark/blob/main/docs/reducing_variance.md"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=nXaxk27zwlk&t=582s",
     "watchTitle": "Carruth: benchmark example and measurement noise",
     "watchStatus": "curated",
     "watchEvidence": "Transcript-grounded passage includes a worked example beginning 11:53 and noise/repeats at 16:49–17:58; full player runtime not verified. Use Read for current reporting and repetition guidance.",
     "slug": "21-benchmarking",
     "legacy": [],
     "watchSteps": [
      {
       "title": "Carruth: benchmark example and measurement noise",
       "url": "https://www.youtube.com/watch?v=nXaxk27zwlk&t=582s",
       "range": "09:42–19:13",
       "start": 582,
       "end": 1153
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Package the Waypoint robotics portfolio: one runnable indoor-rover demo, tests, and traces for normal motion, missing observations, and a blocked route. For the portfolio visual, write a small C++ SVG exporter that reads the existing map and one successful run trace. Draw the walls, start, goal, and the actual path from the recorded positions (include the start before the first tick). Open the SVG in a browser and check that the nine moves match the trace. No chart or animation is required. Document reproducible commands, two design decisions, and simulation limitations.</p>",
   "depth": "Application and source review; no duplicate book checklist.",
   "refs": [],
   "problems": [
    "Implement a hash map or graph traversal from scratch; explain its invariants and complexity.",
    "Write a unit test that fails before a bug fix and passes afterward.",
    "Compare two earlier solutions for clarity, resource usage and edge cases; record the trade-off."
   ],
   "done": "<p>A clean checkout reproduces all three outcomes; the final project is one system, not a folder of exercises.</p>",
   "slots": {
    "problems": [
     "retained-local-18-0",
     "retained-local-18-1",
     "retained-local-18-2"
    ]
   },
   "oldNoteKeys": [
    "13"
   ]
  }
 ],
 "legacy_start": "2026-12-15",
 "booklist": [
  {
   "id": "emc",
   "title": "Effective Modern C++ (Meyers)",
   "unit": "item"
  },
  {
   "id": "tour",
   "title": "A Tour of C++, 3rd ed. (Stroustrup)",
   "unit": "chapter"
  },
  {
   "id": "ccia",
   "title": "C++ Concurrency in Action, 2nd ed. (Williams)",
   "unit": "chapter"
  },
  {
   "id": "pr",
   "title": "Probabilistic Robotics (Thrun, Burgard, Fox)",
   "unit": "chapter"
  },
  {
   "id": "labbe",
   "title": "Kalman and Bayesian Filters in Python (Labbe)",
   "unit": "chapter"
  },
  {
   "id": "lav",
   "title": "Planning Algorithms (LaValle)",
   "unit": "chapter"
  },
  {
   "id": "mr",
   "title": "Modern Robotics (Lynch, Park)",
   "unit": "chapter"
  }
 ],
 "showcase": {
  "head": [
   "Day",
   "Module",
   "Build",
   "Checkpoint"
  ],
  "rows": [
   [
    8,
    "Project scaffold",
    "One build, test target and floor plan",
    "First test passes"
   ],
   [
    9,
    "Coordinates",
    "Define axes and transform between world and grid",
    "Round-trip tests"
   ],
   [
    10,
    "Occupancy map",
    "Represent the room and its walls",
    "Bounds and walls verified"
   ],
   [
    11,
    "Simulator tick",
    "Move one cell per step",
    "Illegal moves rejected"
   ],
   [
    12,
    "Tick transport",
    "Bounded event queue and shutdown",
    "Overload behaves as documented"
   ],
   [
    13,
    "Queue benchmark",
    "Compare SPSC against a mutex queue",
    "Same-workload comparison"
   ],
   [
    14,
    "Telemetry",
    "Versioned tick records and timing",
    "Round-trip and deadline evidence"
   ],
   [
    15,
    "Position estimate",
    "Predict with odometry, correct with observations",
    "Compare with simulated truth"
   ],
   [
    16,
    "Missing observations",
    "Run the same estimator without two early fixes",
    "Uncertainty rises and recovers"
   ],
   [
    17,
    "Route planner",
    "Find a shortest path in the room",
    "Nine legal steps; no route when blocked"
   ],
   [
    18,
    "Waypoint follower",
    "Run the route one simulated step at a time",
    "Arrivals and clean stops"
   ],
   [
    19,
    "Integration and replay",
    "Wire modules together and replay recorded inputs",
    "Repeatable final state"
   ],
   [
    20,
    "Regression lab",
    "Diagnose and fix a reproducible fault",
    "Failing test turns green"
   ],
   [
    21,
    "Robotics portfolio",
    "Package the runnable indoor rover",
    "Clean checkout, traces, tests, and a route SVG"
   ]
  ],
  "intro": "Build one C++20 project: a simulated indoor rover that plans a route through a known room, estimates its position from motion and occasional position readings, and follows that route one cell at a time. The point is to see how mapping, estimation, planning, and control fit together, and to make the result easy to verify: you can rerun it from a clean checkout and draw the rover’s actual path from its recorded trace. No hardware is required."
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
    "What does <code>std::move</code> actually do?",
    "<a href=\"https://bajamircea.github.io/coding/cpp/2016/04/07/move-forward.html\" target=\"_blank\" rel=\"noopener\">std::move vs std::forward</a>"
   ],
   [
    "2",
    "When is a move constructor implicitly deleted?",
    "<a href=\"https://en.cppreference.com/w/cpp/language/rule_of_three.html\" target=\"_blank\" rel=\"noopener\">Rule of 3/5/0</a>"
   ],
   [
    "3",
    "Why does a polymorphic base need a virtual destructor?",
    "<a href=\"https://www.learncpp.com/cpp-tutorial/virtual-destructors-virtual-assignment-and-overriding-virtualization/\" target=\"_blank\" rel=\"noopener\">Virtual destructors</a>"
   ],
   [
    "4",
    "unique_ptr vs shared_ptr: cost and when each fits.",
    "<a href=\"https://devblogs.microsoft.com/oldnewthing/20230814-00/?p=108597\" target=\"_blank\" rel=\"noopener\">shared_ptr layout</a>"
   ],
   [
    "5",
    "How do you break a shared_ptr cycle?",
    "<a href=\"https://www.learncpp.com/cpp-tutorial/circular-dependency-issues-with-stdshared_ptr-and-stdweak_ptr/\" target=\"_blank\" rel=\"noopener\">weak_ptr and cycles</a>"
   ],
   [
    "6",
    "What invalidates vector and unordered_map iterators?",
    "<a href=\"https://en.cppreference.com/cpp/container\" target=\"_blank\" rel=\"noopener\">Iterator invalidation</a>"
   ],
   [
    "7",
    "Why does vector copy instead of move on reallocation sometimes?",
    "<a href=\"https://www.learncpp.com/cpp-tutorial/stdmove_if_noexcept/\" target=\"_blank\" rel=\"noopener\">move_if_noexcept</a>"
   ],
   [
    "8",
    "What is object slicing?",
    "<a href=\"https://www.learncpp.com/cpp-tutorial/object-slicing/\" target=\"_blank\" rel=\"noopener\">Object slicing</a>"
   ],
   [
    "9",
    "Name five kinds of undefined behavior.",
    "<a href=\"https://en.cppreference.com/cpp/language/ub\" target=\"_blank\" rel=\"noopener\">Undefined behavior</a>"
   ],
   [
    "10",
    "volatile vs std::atomic.",
    "<a href=\"https://herbsutter.com/2012/10/16/reader-qa-volatile-again/\" target=\"_blank\" rel=\"noopener\">volatile vs atomic</a>"
   ],
   [
    "11",
    "acquire/release vs seq_cst.",
    "<a href=\"https://preshing.com/20120913/acquire-and-release-semantics/\" target=\"_blank\" rel=\"noopener\">Acquire and release</a>"
   ],
   [
    "12",
    "What is false sharing and how do you avoid it?",
    "<a href=\"https://coffeebeforearch.github.io/2019/12/28/false-sharing-tutorial.html\" target=\"_blank\" rel=\"noopener\">False sharing</a>"
   ],
   [
    "13",
    "How does condition_variable handle spurious wakeups?",
    "<a href=\"https://www.modernescpp.com/index.php/condition-variables/\" target=\"_blank\" rel=\"noopener\">Condition variables</a>"
   ],
   [
    "14",
    "constexpr vs consteval vs const.",
    "<a href=\"https://www.learncpp.com/cpp-tutorial/constexpr-functions/\" target=\"_blank\" rel=\"noopener\">constexpr functions</a>"
   ],
   [
    "15",
    "What do concepts give you over SFINAE?",
    "<a href=\"https://www.cppstories.com/2021/concepts-intro/\" target=\"_blank\" rel=\"noopener\">Concepts intro</a>"
   ],
   [
    "16",
    "How does a virtual call work under the hood?",
    "<a href=\"https://www.learncpp.com/cpp-tutorial/the-virtual-table/\" target=\"_blank\" rel=\"noopener\">The virtual table</a>"
   ],
   [
    "17",
    "Why avoid heap allocation and locks in a hard real-time loop?",
    "<a href=\"http://www.rossbencina.com/code/real-time-audio-programming-101-time-waits-for-nothing\" target=\"_blank\" rel=\"noopener\">Real-time programming 101</a>"
   ],
   [
    "18",
    "What is RAII? Give a lock example.",
    "<a href=\"https://en.cppreference.com/cpp/language/raii\" target=\"_blank\" rel=\"noopener\">RAII</a>"
   ],
   [
    "19",
    "How does std::function store a lambda, and what does it cost?",
    "<a href=\"https://quuxplusone.github.io/blog/2019/03/18/what-is-type-erasure/\" target=\"_blank\" rel=\"noopener\">Type erasure</a>"
   ],
   [
    "20",
    "Why use an error-state EKF for attitude?",
    "<a href=\"https://arxiv.org/abs/1711.02508v1\" target=\"_blank\" rel=\"noopener\">Quaternion kinematics for the ESKF</a>"
   ]
  ]
 },
 "answers": {
  "1": "Nothing moves. <code>std::move</code> is a cast to an rvalue reference (<code>static_cast&lt;T&amp;&amp;&gt;</code>). It lets overload resolution pick the move constructor or move assignment, and that is what transfers the resources.",
  "2": "It isn't declared at all if you declare a copy constructor, copy assignment, move assignment or destructor, so copies get used instead. A defaulted one is defined as deleted when a member or base can't be moved or destroyed.",
  "3": "Deleting a derived object through a base pointer without it is undefined behavior: usually only the base destructor runs and the derived part leaks. A virtual destructor dispatches to the most-derived destructor first.",
  "4": "<code>unique_ptr</code>: one owner, the size of a raw pointer, move-only, no overhead; the default. <code>shared_ptr</code>: shared ownership, two pointers wide plus a control block, and every copy is an atomic increment. Use it only when lifetime is really shared.",
  "5": "Make one side a <code>weak_ptr</code>, usually the back-pointer (child to parent, observer to subject). Call <code>lock()</code> to get a <code>shared_ptr</code> when you need it, and check it isn't empty.",
  "6": "vector: a reallocation invalidates everything; insert or erase without reallocation invalidates from that point on. unordered_map: a rehash invalidates iterators but not references to elements; erase invalidates only the erased element.",
  "7": "When the element's move constructor isn't <code>noexcept</code> and a copy exists. Copying keeps the strong exception guarantee if something throws midway (<code>std::move_if_noexcept</code>). Mark your moves <code>noexcept</code>.",
  "8": "Copying a derived object into a base object by value keeps only the base part, so the derived members and overrides are lost. Pass polymorphic objects by reference or pointer.",
  "9": "Signed integer overflow, out-of-bounds access, dereferencing null or dangling pointers, a data race, use after free or double delete, reading an uninitialized variable, and breaking strict aliasing.",
  "10": "<code>volatile</code> only says every access must really happen (for memory-mapped registers); it gives no atomicity and no ordering between threads. <code>std::atomic</code> gives indivisible operations with memory ordering, so it is the one for sharing data between threads.",
  "11": "Release on a store and acquire on the load that reads it make everything written before the store visible after the load: pairwise ordering. <code>seq_cst</code> also gives one total order of all seq_cst operations across threads, which can cost a full fence.",
  "12": "Two threads write different variables that sit on the same cache line, so the line bounces between cores. Pad or align hot per-thread data to separate lines, for example <code>alignas(64)</code> or <code>std::hardware_destructive_interference_size</code>.",
  "13": "It doesn't; a thread can wake without a notify. Always wait in a loop on a condition, or use <code>cv.wait(lock, pred)</code>, which loops for you.",
  "14": "<code>const</code>: can't change after initialization, which may happen at run time. <code>constexpr</code>: can be evaluated at compile time (a constexpr variable must be). <code>consteval</code>: the function must run at compile time.",
  "15": "Named, readable requirements right in the template signature, clear errors at the call site, and overloading by which constraint is more specific (subsumption), with no <code>enable_if</code> tricks.",
  "16": "Each polymorphic class has a vtable of function pointers and each object holds a pointer to it. A call loads that pointer, reads the slot and calls indirectly, so it usually can't be inlined.",
  "17": "Both can take unbounded time: the allocator may lock or touch new pages, and a lock can block behind a lower-priority thread (priority inversion). Preallocate, and pass data with lock-free queues.",
  "18": "Tie a resource to an object's lifetime: acquire in the constructor, release in the destructor, so cleanup runs on every path, exceptions included. <code>std::lock_guard&lt;std::mutex&gt; g(m);</code> unlocks when <code>g</code> goes out of scope.",
  "19": "It type-erases the lambda: small ones sit in an internal buffer, larger ones go on the heap, and calls go through an indirect pointer. The costs are a possible allocation, no inlining and a copyable callable; use a template parameter in hot code.",
  "20": "A quaternion has four numbers but three degrees of freedom and must stay unit length. The error-state filter estimates a small 3-vector rotation error, which stays near zero and nearly linear with a 3x3 covariance, then folds it into the quaternion and resets."
 },
 "leadList": [
  "21 days, 12-hour windows including two hours of breaks. Learn through one conceptual outcome with Read or Watch routes. Depth, building, problem practice and retrieval remain independent."
 ],
 "leadGroups": [
  {
   "title": "Choose a concept route",
   "items": [
    "Read or Watch a matched outcome; one shared completion checkbox.",
    "Full depth remains independently checkable.",
    "The curated shortlist gives 55 candidate Read/Watch pairs, with 10 focused closure items before publication. Runtime claims are confined to stated evidence."
   ],
   "chips": []
  },
  {
   "title": "Daily time window",
   "items": [
    "Video-first: 3 h concepts, 2 h 15 m depth, 3 h build, 1 h 15 m problems, 30 m recall, 2 h breaks.",
    "Reading-first: 1 h 30 m concepts, 2 h 45 m depth, 3 h 45 m build, 1 h 30 m problems, 30 m recall, 2 h breaks."
   ],
   "chips": []
  }
 ],
 "books": {
  "head": [
   "Book",
   "Use it for"
  ],
  "rows": [
   [
    "Effective Modern C++ (Meyers)",
    "Items 14–15, 17–21, 23–25, 29, 31–32, 40, 42: moves, smart pointers, constexpr, lambdas, atomics"
   ],
   [
    "C++ Concurrency in Action, 2nd ed. (Williams)",
    "Ch. 3–8 and 11: threads, sync, memory model, data structures, testing"
   ],
   [
    "A Tour of C++, 3rd ed. (Stroustrup)",
    "Ch. 4–8, 12–14: errors, classes, templates, concepts, containers, algorithms, ranges"
   ],
   [
    "Probabilistic Robotics (Thrun, Burgard, Fox)",
    "Ch. 3 Gaussian filters, ch. 5 motion, 7.4 EKF localization"
   ],
   [
    "Kalman and Bayesian Filters in Python (Labbe)",
    "Ch. 10 UKF, ch. 11 EKF"
   ],
   [
    "Planning Algorithms (LaValle)",
    "Ch. 2.2 forward search (A*), ch. 5.5 RRTs"
   ],
   [
    "Modern Robotics (Lynch, Park)",
    "Ch. 3 rigid-body motions, ch. 10 planning, ch. 11 control, ch. 13 wheeled robots"
   ]
  ]
 },
 "notes": "Two Eigen links are an older docs mirror because the official pages didn't come up in search. The ROS 2 executors page is from an older ROS release. Problem numbers are LeetCode's.",
 "migration": {
  "version": "v2-21",
  "depth": {
   "tour:chapter:1": [
    {
     "id": "dw1-depth-tour:chapter:1",
     "aggregate": "dw1-depth-0"
    }
   ],
   "tour:chapter:2": [
    {
     "id": "dw2-depth-tour:chapter:2",
     "aggregate": "dw2-depth-0"
    }
   ],
   "tour:section:10.2": [
    {
     "id": "dw2-depth-tour:section:10.2",
     "aggregate": "dw2-depth-0"
    }
   ],
   "tour:chapter:12": [
    {
     "id": "dw3-depth-tour:chapter:12",
     "aggregate": "dw3-depth-0"
    },
    {
     "id": "d3-depth-tour:chapter:12",
     "aggregate": "d3-depth-0"
    }
   ],
   "tour:chapter:13": [
    {
     "id": "dw3-depth-tour:chapter:13",
     "aggregate": "dw3-depth-0"
    },
    {
     "id": "d3-depth-tour:chapter:13",
     "aggregate": "d3-depth-0"
    }
   ],
   "tour:section:15.2": [
    {
     "id": "dw4-depth-tour:section:15.2",
     "aggregate": "dw4-depth-0"
    }
   ],
   "emc:item:17": [
    {
     "id": "d1-depth-emc:item:17",
     "aggregate": "d1-depth-0"
    }
   ],
   "tour:chapter:5": [
    {
     "id": "d1-depth-tour:chapter:5",
     "aggregate": "d1-depth-0"
    }
   ],
   "tour:chapter:6": [
    {
     "id": "d1-depth-tour:chapter:6",
     "aggregate": "d1-depth-0"
    }
   ],
   "emc:item:14": [
    {
     "id": "d2-depth-emc:item:14",
     "aggregate": "d2-depth-0"
    }
   ],
   "emc:item:18": [
    {
     "id": "d2-depth-emc:item:18",
     "aggregate": "d2-depth-0"
    }
   ],
   "emc:item:19": [
    {
     "id": "d2-depth-emc:item:19",
     "aggregate": "d2-depth-0"
    }
   ],
   "emc:item:20": [
    {
     "id": "d2-depth-emc:item:20",
     "aggregate": "d2-depth-0"
    }
   ],
   "emc:item:21": [
    {
     "id": "d2-depth-emc:item:21",
     "aggregate": "d2-depth-0"
    }
   ],
   "emc:item:23": [
    {
     "id": "d2-depth-emc:item:23",
     "aggregate": "d2-depth-0"
    }
   ],
   "emc:item:24": [
    {
     "id": "d2-depth-emc:item:24",
     "aggregate": "d2-depth-0"
    }
   ],
   "emc:item:25": [
    {
     "id": "d2-depth-emc:item:25",
     "aggregate": "d2-depth-0"
    }
   ],
   "emc:item:29": [
    {
     "id": "d2-depth-emc:item:29",
     "aggregate": "d2-depth-0"
    }
   ],
   "tour:chapter:14": [
    {
     "id": "d3-depth-tour:chapter:14",
     "aggregate": "d3-depth-0"
    }
   ],
   "emc:item:42": [
    {
     "id": "d3-depth-emc:item:42",
     "aggregate": "d3-depth-0"
    }
   ],
   "tour:chapter:7": [
    {
     "id": "d4-depth-tour:chapter:7",
     "aggregate": "d4-depth-0"
    }
   ],
   "tour:chapter:8": [
    {
     "id": "d4-depth-tour:chapter:8",
     "aggregate": "d4-depth-0"
    }
   ],
   "emc:item:15": [
    {
     "id": "d4-depth-emc:item:15",
     "aggregate": "d4-depth-0"
    }
   ],
   "ccia:chapter:3": [
    {
     "id": "d5-depth-ccia:chapter:3",
     "aggregate": "d5-depth-0"
    }
   ],
   "ccia:chapter:4": [
    {
     "id": "d5-depth-ccia:chapter:4",
     "aggregate": "d5-depth-0"
    }
   ],
   "ccia:chapter:5": [
    {
     "id": "d5-depth-ccia:chapter:5",
     "aggregate": "d5-depth-0"
    }
   ],
   "ccia:chapter:7": [
    {
     "id": "d5-depth-ccia:chapter:7",
     "aggregate": "d5-depth-0"
    }
   ],
   "emc:item:40": [
    {
     "id": "d5-depth-emc:item:40",
     "aggregate": "d5-depth-0"
    }
   ],
   "ccia:chapter:6": [
    {
     "id": "d6-depth-ccia:chapter:6",
     "aggregate": "d6-depth-0"
    }
   ],
   "tour:chapter:4": [
    {
     "id": "d6-depth-tour:chapter:4",
     "aggregate": "d6-depth-0"
    }
   ],
   "emc:item:31": [
    {
     "id": "d7-depth-emc:item:31",
     "aggregate": "d7-depth-0"
    }
   ],
   "emc:item:32": [
    {
     "id": "d7-depth-emc:item:32",
     "aggregate": "d7-depth-0"
    }
   ],
   "ccia:chapter:11": [
    {
     "id": "d7-depth-ccia:chapter:11",
     "aggregate": "d7-depth-0"
    }
   ],
   "mr:chapter:3": [
    {
     "id": "d8-depth-mr:chapter:3",
     "aggregate": "d8-depth-0"
    }
   ],
   "pr:chapter:3": [
    {
     "id": "d9-depth-pr:chapter:3",
     "aggregate": "d9-depth-0"
    }
   ],
   "pr:section:3.2": [
    {
     "id": "d9-depth-pr:section:3.2",
     "aggregate": "d9-depth-0"
    }
   ],
   "pr:section:3.3": [
    {
     "id": "d9-depth-pr:section:3.3",
     "aggregate": "d9-depth-0"
    }
   ],
   "pr:section:3.4": [
    {
     "id": "d9-depth-pr:section:3.4",
     "aggregate": "d9-depth-0"
    }
   ],
   "pr:section:7.4": [
    {
     "id": "d9-depth-pr:section:7.4",
     "aggregate": "d9-depth-0"
    }
   ],
   "labbe:chapter:10": [
    {
     "id": "d9-depth-labbe:chapter:10",
     "aggregate": "d9-depth-0"
    }
   ],
   "labbe:chapter:11": [
    {
     "id": "d9-depth-labbe:chapter:11",
     "aggregate": "d9-depth-0"
    }
   ],
   "lav:section:2.2": [
    {
     "id": "d10-depth-lav:section:2.2",
     "aggregate": "d10-depth-0"
    }
   ],
   "lav:section:5.5": [
    {
     "id": "d10-depth-lav:section:5.5",
     "aggregate": "d10-depth-0"
    }
   ],
   "mr:chapter:10": [
    {
     "id": "d10-depth-mr:chapter:10",
     "aggregate": "d10-depth-0"
    }
   ],
   "mr:chapter:11": [
    {
     "id": "d11-depth-mr:chapter:11",
     "aggregate": "d11-depth-0"
    }
   ],
   "mr:chapter:13": [
    {
     "id": "d11-depth-mr:chapter:13",
     "aggregate": "d11-depth-0"
    }
   ],
   "pr:chapter:5": [
    {
     "id": "d11-depth-pr:chapter:5",
     "aggregate": "d11-depth-0"
    }
   ],
   "ccia:chapter:8": [
    {
     "id": "d12-depth-ccia:chapter:8",
     "aggregate": "d12-depth-0"
    }
   ]
  },
  "problems": {
   "1": [
    "dw1-problems-0",
    "d2-problems-3"
   ],
   "20": [
    "d1-problems-2"
   ],
   "21": [
    "dw4-problems-1"
   ],
   "48": [
    "d8-problems-2"
   ],
   "49": [
    "d13-problems-0"
   ],
   "54": [
    "d8-problems-3"
   ],
   "56": [
    "d1-problems-3"
   ],
   "79": [
    "d13-problems-3"
   ],
   "121": [
    "dw1-problems-2"
   ],
   "125": [
    "dw1-problems-1"
   ],
   "133": [
    "d13-problems-2"
   ],
   "136": [
    "d6-problems-3"
   ],
   "138": [
    "d2-problems-2"
   ],
   "141": [
    "dw4-problems-2"
   ],
   "146": [
    "d1-problems-0"
   ],
   "149": [
    "d8-problems-0"
   ],
   "155": [
    "d1-problems-1"
   ],
   "190": [
    "d6-problems-1"
   ],
   "191": [
    "d6-problems-0"
   ],
   "200": [
    "d3-problems-0"
   ],
   "206": [
    "dw4-problems-0"
   ],
   "207": [
    "d9-problems-2"
   ],
   "208": [
    "d7-problems-0"
   ],
   "215": [
    "d3-problems-3"
   ],
   "217": [
    "dw3-problems-1"
   ],
   "223": [
    "d8-problems-1"
   ],
   "232": [
    "dw2-problems-1",
    "d4-problems-2"
   ],
   "238": [
    "d13-problems-1"
   ],
   "239": [
    "d4-problems-3"
   ],
   "242": [
    "dw3-problems-0"
   ],
   "295": [
    "d4-problems-1"
   ],
   "347": [
    "d3-problems-2"
   ],
   "371": [
    "d6-problems-2"
   ],
   "378": [
    "d9-problems-3"
   ],
   "380": [
    "d7-problems-1"
   ],
   "460": [
    "d7-problems-2"
   ],
   "593": [
    "d11-problems-0"
   ],
   "621": [
    "d9-problems-1"
   ],
   "703": [
    "d4-problems-0"
   ],
   "705": [
    "dw2-problems-0",
    "d2-problems-1"
   ],
   "706": [
    "d2-problems-0"
   ],
   "743": [
    "d10-problems-1"
   ],
   "787": [
    "d10-problems-3"
   ],
   "874": [
    "d11-problems-3"
   ],
   "973": [
    "d9-problems-0"
   ],
   "981": [
    "d12-problems-0"
   ],
   "994": [
    "d3-problems-1"
   ],
   "1041": [
    "d11-problems-2"
   ],
   "1091": [
    "d10-problems-0"
   ],
   "1114": [
    "d5-problems-0"
   ],
   "1115": [
    "d5-problems-1"
   ],
   "1188": [
    "d5-problems-2"
   ],
   "1226": [
    "d5-problems-3"
   ],
   "1232": [
    "d11-problems-1"
   ],
   "1396": [
    "d12-problems-1"
   ],
   "1603": [
    "dw2-problems-2"
   ],
   "1631": [
    "d10-problems-2"
   ],
   "1636": [
    "dw3-problems-2"
   ]
  },
  "notes": {
   "1": "v2-3",
   "2": "v2-6",
   "3": "v2-8",
   "4": "v2-7",
   "5": "v2-12",
   "6": "v2-14",
   "7": "v2-20",
   "8": "v2-9",
   "9": "v2-15",
   "10": "v2-17",
   "11": "v2-11",
   "12": "v2-19",
   "13": "v2-21",
   "14": "v2-20",
   "w1": "v2-1",
   "w2": "v2-2",
   "w4": "v2-4",
   "w3": "v2-5"
  },
  "localProblems": {
   "retained-local-16-2": [
    "d12-problems-eng-v1-0"
   ],
   "retained-local-11-3": [
    "d7-problems-eng-v1-0"
   ],
   "retained-local-18-0": [
    "d14-problems-eng-v1-0"
   ],
   "retained-local-18-1": [
    "d14-problems-eng-v1-1"
   ],
   "retained-local-18-2": [
    "d14-problems-eng-v1-2"
   ]
  }
 },
 "curriculumEvidence": {
  "source": "https://github.com/ddlyRabbit/knowledge_fountain/tree/main/projects/waypoint",
  "closure": [
   "Class invariants",
   "Capture lifetime",
   "Hash-table removal/rehashing",
   "Fixed-step concept",
   "Complete concurrent shutdown",
   "Runtime timing",
   "Portable binary formats",
   "Version-matched middleware",
   "Restricted EPFL replacement",
   "Course-specific release walkthrough"
  ]
 }
};
