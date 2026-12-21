window.PLAN = {
 "title": "Multi-robot planning and coordination",
 "lead": "Follow the lecture order of CMU 16-891 (Spring 2026) with public videos, papers and code: MAPF, task allocation, robust execution, robot dynamics, decentralized planning, lifelong planning and multi-agent learning.",
 "days": [
  {
   "n": "mrp-setup",
   "num": 1,
   "theme": "Set up the course container",
   "week": 0,
   "label": "Setup",
   "short": "Setup",
   "kind": "warmup",
   "concepts": [],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Set up the course container</p><p>Use the <a href=\"https://github.com/ddlyRabbit/multi-robot-planning-starter\" target=\"_blank\" rel=\"noopener\">course starter</a> to prepare the labs and capstone. Allow about 20 GB of free disk space and 8 GB of memory. On Windows, run the Ubuntu commands in WSL 2.</p><p>Step 0 · Install Git</p><p>On Ubuntu, run the following command.</p><p><code>sudo apt-get update &amp;&amp; sudo apt-get install -y git</code></p><p>On macOS (Intel or Apple silicon), run <code>xcode-select --install</code>. Install <a href=\"https://brew.sh\" target=\"_blank\" rel=\"noopener\">Homebrew</a> using the command on its home page.</p><p>Step 1 · Get the starter</p><p><code>git clone https://github.com/ddlyRabbit/multi-robot-planning-starter.git</code></p><p><code>cd multi-robot-planning-starter</code></p><p>Step 2 · Run setup</p><p><code>./setup.sh</code></p><p>The script installs Docker Engine on Ubuntu if needed. On macOS it uses a running Docker Desktop or sets up Colima.</p><p>It downloads the prebuilt course container and pinned LSMART image, makes <code>results/</code> writable and mounts the starter folder at <code>/work</code>. If the course image download fails, the script builds it from the Dockerfile.</p><p>Wait for <code>All checks passed</code> on the last line. See the starter README for troubleshooting.</p><p>Step 3 · Start a session</p><p>From the starter folder, choose a shell or JupyterLab. You can edit the same files on your computer.</p><p><code>./mrp shell</code></p><p><code>./mrp jupyter</code></p><p>Lab requirements</p><p>Python 3.10 covers Lectures 0–2, 4, 6, 8 and 17–19. Lectures 3, 5, 7 and 12 also use the bundled C++ tools LaCAM3, libMultiRobotPlanning and RVO2.</p><p>Lectures 9, 15, 16 and the capstone use LSMART. Its Intel image runs more slowly under emulation on Apple silicon.</p><p>Lecture 10 (db-CBS) and Lecture 13 (GCBF+) require separate installations.</p><p>Verification · 21 December 2026</p><p>On a fresh Ubuntu 24.04 x86-64 machine, <code>./setup.sh</code> downloaded the published course container and LSMART and passed all twelve checks in under two minutes. The local build also passed.</p><p>The container built and ran the lab tools on ARM Linux. The macOS setup script, including Colima or Docker Desktop installation, has yet to be tested.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p><code>./setup.sh</code> ends with All checks passed, and <code>./mrp shell</code> opens a shell in the course container with your starter folder at <code>/work</code>.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l00",
   "num": 2,
   "theme": "Overview: coordinating robot teams",
   "week": 0,
   "label": "Lecture 0",
   "short": "Lecture 0",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l00-mapf-problem",
     "title": "The multi-agent path finding problem",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/stern-2019",
     "readTitle": "Stern et al., MAPF: definitions, variants and benchmarks (SoCS 2019)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=L1BxmQYzkMg",
     "watchTitle": "Thomas Nobes: Welcome to MAPF",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Thomas Nobes: Welcome to MAPF",
       "url": "https://www.youtube.com/watch?v=L1BxmQYzkMg"
      },
      {
       "title": "Optional: Thomas Nobes: Classical MAPF Defined",
       "url": "https://www.youtube.com/watch?v=Ror724rtsUA"
      }
     ]
    },
    {
     "id": "mrp-l00-why-fleets",
     "title": "Why real fleets need MAPF",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/mapf-tutorial-overview",
     "readTitle": "AAAI-22 MAPF tutorial: overview (Koenig)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=H3wRCZf_Mrs",
     "watchTitle": "AAMAS-22 tutorial on recent advances in MAPF by Jiaoyang Li, Daniel Harabor, Sven Koenig and Ariel Felner (2:11:02). Watch it once now as a map of Lectures 1 to 5 and 9; its slides are under Course PDFs",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "AAMAS-22 tutorial on recent advances in MAPF by Jiaoyang Li, Daniel Harabor, Sven Koenig and Ariel Felner (2:11:02). Watch it once now as a map of Lectures 1 to 5 and 9; its slides are under Course PDFs",
       "url": "https://www.youtube.com/watch?v=H3wRCZf_Mrs"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Load and draw a MovingAI map</p><p>Download one map and its scenario file from the <a href=\"https://movingai.com/benchmarks/mapf.html\" target=\"_blank\" rel=\"noopener\">MovingAI MAPF benchmarks</a>. Write a loader that prints the grid size, the number of free cells and the first ten start and goal pairs, then draws the map with those starts and goals marked.</p><p>In the starter, write it in <code>mapf/io.py</code> and draw with <code>mapf/viz.py</code>; <code>./mrp test</code> checks it.</p>",
   "depth": "Optional. Add the full handbook or just Chapter 53 under Course PDFs. You can correct the starting page after upload.",
   "refs": [
    {
     "b": "springer-handbook",
     "k": "chapter",
     "x": "53",
     "l": "Ch. 53",
     "t": "Multiple Mobile Robot Systems"
    }
   ],
   "problems": [],
   "done": "<p>You can state the classical MAPF problem, the vertex and edge conflicts it forbids, and the difference between sum-of-costs and makespan. Your loader reads a benchmark scenario and draws it.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l01",
   "num": 3,
   "theme": "MAPF: A*-based optimal methods",
   "week": 0,
   "label": "Lecture 1",
   "short": "Lecture 1",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l01-joint-astar",
     "title": "A* in the joint state space",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/mapf-tutorial-astar#page=21",
     "readTitle": "AAAI-22 MAPF tutorial (Felner): A* in the joint state space, from slide 21",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Stern et al., MAPF: definitions, variants and benchmarks (SoCS 2019)",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/stern-2019"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=Owr81kViRMg",
     "watchTitle": "Thomas Nobes: The Centralised method for solving MAPF problems",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Thomas Nobes: The Centralised method for solving MAPF problems",
       "url": "https://www.youtube.com/watch?v=Owr81kViRMg"
      }
     ]
    },
    {
     "id": "mrp-l01-od-id",
     "title": "Operator decomposition and independence detection",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/mapf-tutorial-astar#page=24",
     "readTitle": "AAAI-22 MAPF tutorial (Felner): independence detection and operator decomposition, from slide 24",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=Iu60H4m9Z10",
     "watchTitle": "Thomas Nobes: Operator Decomposition (OD)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Thomas Nobes: Operator Decomposition (OD)",
       "url": "https://www.youtube.com/watch?v=Iu60H4m9Z10"
      },
      {
       "title": "Optional: Thomas Nobes: Independence Detection (ID)",
       "url": "https://www.youtube.com/watch?v=WTjYnPOsxVE"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Implement space-time A*</p><p>Start the <a href=\"https://idm-lab.org/project-p/project-content.html\" target=\"_blank\" rel=\"noopener\">MAPF class project</a> by Hönig, Li and Koenig (Python 3 starter code with gaps to fill). Implement space-time A* for one agent with vertex and edge constraints, about 2 hours in the handout.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>Your space-time A* finds the shortest path for one agent that avoids every given constraint, including waiting in place when it must.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l02",
   "num": 4,
   "theme": "MAPF: conflict-based search",
   "week": 0,
   "label": "Lecture 2",
   "short": "Lecture 2",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l02-cbs",
     "title": "Conflict-based search",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/sharon-2015",
     "readTitle": "Sharon et al., Conflict-based search for optimal MAPF (Artificial Intelligence, 2015)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=zBmNa0sMduc",
     "watchTitle": "Thomas Nobes: Conflict Based Search (CBS)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Thomas Nobes: Conflict Based Search (CBS)",
       "url": "https://www.youtube.com/watch?v=zBmNa0sMduc"
      },
      {
       "title": "Optional: Preview Okumura's talk, watched in full on Lecture 5: A*, (E)CBS, PP and LNS2 at 11:24–19:50",
       "url": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=684s",
       "start": 684,
       "end": 1190,
       "range": "11:24–19:50"
      }
     ]
    },
    {
     "id": "mrp-l02-cbs-speedups",
     "title": "Making CBS faster",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/mapf-tutorial-cbs#page=8",
     "readTitle": "AAAI-22 MAPF tutorial (Li): CBS improvements, from disjoint splitting on slide 8",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Sharon et al., CBS, for the original algorithm",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/sharon-2015"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=Gwg11ckMjh4",
     "watchTitle": "Thomas Nobes: Speedup CBS by 100x with Disjoint Splitting",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Thomas Nobes: Speedup CBS by 100x with Disjoint Splitting",
       "url": "https://www.youtube.com/watch?v=Gwg11ckMjh4"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Compare prioritized planning with CBS</p><p>Continue the <a href=\"https://idm-lab.org/project-p/project-content.html\" target=\"_blank\" rel=\"noopener\">MAPF class project</a>: implement prioritized planning, then conflict-based search on top of your space-time A*. Test both on the provided instances and on one MovingAI map.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>CBS returns optimal sum-of-costs solutions on the small instances, and you can show an instance where prioritized planning fails but CBS succeeds.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l03",
   "num": 5,
   "theme": "MAPF: bounded-suboptimal methods",
   "week": 0,
   "label": "Lecture 3",
   "short": "Lecture 3",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l03-ecbs",
     "title": "Focal search and ECBS",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/li-2021-eecbs",
     "readTitle": "Li, Ruml and Koenig, EECBS: a bounded-suboptimal search for MAPF (AAAI 2021). Section 3 explains focal search and ECBS before EECBS improves on them",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Barer et al., Suboptimal variants of CBS (SoCS 2014), the original ECBS paper (publisher’s site)",
       "url": "https://ojs.aaai.org/index.php/SOCS/article/view/18315"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=p6SMDfbIzMQ",
     "watchTitle": "Thomas Nobes: Focal Search (prioritize a secondary objective)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Thomas Nobes: Focal Search (prioritize a secondary objective)",
       "url": "https://www.youtube.com/watch?v=p6SMDfbIzMQ"
      },
      {
       "title": "Optional: Thomas Nobes: Enhanced Conflict Based Search (ECBS)",
       "url": "https://www.youtube.com/watch?v=3duIGoZPuL8"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Measure the cost of faster search with ECBS</p><p>Turn your CBS into ECBS with a focal list ordered by the number of conflicts. Run it with suboptimality bounds 1.0, 1.2 and 1.5 and record runtime and cost. Compare with the ECBS in <a href=\"https://github.com/whoenig/libMultiRobotPlanning\" target=\"_blank\" rel=\"noopener\">libMultiRobotPlanning</a> (C++, MIT) on its benchmark files.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can show the runtime and cost trade-off as the bound grows, and every ECBS solution stays within its bound of the optimal cost.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l04",
   "num": 6,
   "theme": "MAPF: unbounded search-based methods",
   "week": 0,
   "label": "Lecture 4",
   "short": "Lecture 4",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l04-pp-pbs",
     "title": "Prioritized planning and priority-based search",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/ma-2019",
     "readTitle": "Ma et al., Searching with consistent prioritization for MAPF (AAAI 2019)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=9XIPCn4CzOA",
     "watchTitle": "Thomas Nobes: The Easiest MAPF Algorithm: Prioritised Planning",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Thomas Nobes: The Easiest MAPF Algorithm: Prioritised Planning",
       "url": "https://www.youtube.com/watch?v=9XIPCn4CzOA"
      }
     ]
    },
    {
     "id": "mrp-l04-lns",
     "title": "Large neighbourhood search and congestion",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/mapf-tutorial-lns",
     "readTitle": "AAAI-22 MAPF tutorial: MAPF-LNS2 (Li et al.)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=1868s",
     "watchTitle": "Optional: Preview Okumura's talk, watched in full on Lecture 5: solution quality, LNS and congestion at 31:08–38:58",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Optional: Preview Okumura's talk, watched in full on Lecture 5: solution quality, LNS and congestion at 31:08–38:58",
       "url": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=1868s",
       "start": 1868,
       "end": 2338,
       "range": "31:08–38:58"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Test how agent order affects success</p><p>Run prioritized planning with 20 random agent orders on one map and plot the success rate as agents increase. Then add priority-based search (branch on the order of two colliding agents) and compare.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain why a fixed order can fail on a solvable instance, and PBS solves instances that your random-order planner misses.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l05",
   "num": 7,
   "theme": "MAPF: extremely scalable methods",
   "week": 0,
   "label": "Lecture 5",
   "short": "Lecture 5",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l05-pibt-lacam",
     "title": "PIBT and LaCAM",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/okumura-2019",
     "readTitle": "Okumura et al., Priority inheritance with backtracking (PIBT)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Okumura, LaCAM: search-based algorithm for quick MAPF (AAAI 2023)",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/okumura-2023"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0",
     "watchTitle": "Keisuke Okumura: Upgrading MAPF for the Real World (1:05:05). PIBT and LaCAM are at 19:50–31:08; the rest previews Lectures 10, 16 and 19",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: Upgrading MAPF for the Real World (1:05:05). PIBT and LaCAM are at 19:50–31:08; the rest previews Lectures 10, 16 and 19",
       "url": "https://www.youtube.com/watch?v=XeZTyUS8ZF0"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Benchmark CBS, ECBS and LaCAM3</p><p>Build <a href=\"https://github.com/Kei18/lacam3\" target=\"_blank\" rel=\"noopener\">LaCAM3</a> (C++17, MIT; it ships MovingAI maps and scenarios).</p><p>First compare solvers fairly: on random-32-32-10 with the bundled random-1 scenario, take the first 10, 20, 30, 40 and 50 agents, and run your CBS, your ECBS (w = 1.2) and LaCAM3 on exactly those instances with the same 60-second timeout. Record success, runtime and sum-of-costs; LaCAM3 keeps improving its solution while time remains, so note its time to the first solution too.</p><p>In the comparison table, record the largest count each solver finished within 60 seconds. Separately, run only LaCAM3 at 100, 300 and 450 agents (the scenario has 461 start and goal pairs). Do not count those runs as head-to-head wins: the other solvers were not tested on them.</p><p>Optional: watch 1,000 robots on the large warehouse map in the LSMART demo on its project page.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You have one table that compares the three solvers on identical instances under one timeout, and a separate list of how many agents each could handle.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l06",
   "num": 8,
   "theme": "Task planning: multi-robot task allocation",
   "week": 1,
   "label": "Lecture 6",
   "short": "Lecture 6",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l06-mrta",
     "title": "Multi-robot task allocation",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/alirezazadeh-2024",
     "readTitle": "Alirezazadeh and Alexandre, A survey on task allocation and scheduling in robotic network systems (2024)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=pWPZfmqcJA4",
     "watchTitle": "Amanda Prorok, Cambridge Mobile Robot Systems, Lecture 8: Multi-Robot Assignment Methods (1:03:08)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Amanda Prorok, Cambridge Mobile Robot Systems, Lecture 8: Multi-Robot Assignment Methods (1:03:08)",
       "url": "https://www.youtube.com/watch?v=pWPZfmqcJA4"
      }
     ]
    },
    {
     "id": "mrp-l06-learned-allocation",
     "title": "Learned scheduling for robot teams",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/wang-2020",
     "readTitle": "Wang and Gombolay, Learning to dynamically coordinate multi-robot teams in graph attention networks (2020)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=3I_5MXsDgls",
     "watchTitle": "Matthew Gombolay, GNNs for Multi-Robot Teaming (AAMAS 2022), 1:30:07. It assumes graph neural networks, which come up again in Lectures 18 and 19 (full video; this topic is at 40:14–1:11:40)",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Matthew Gombolay, GNNs for Multi-Robot Teaming (AAMAS 2022), 1:30:07. It assumes graph neural networks, which come up again in Lectures 18 and 19 (full video; this topic is at 40:14–1:11:40)",
       "url": "https://www.youtube.com/watch?v=3I_5MXsDgls"
      },
      {
       "title": "Optional: Shinkyu Park: Multi-Robot Task Allocation Games in Dynamically Changing Environments",
       "url": "https://www.youtube.com/watch?v=C5Tt8vY-OeY"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Assign eight robots to eight tasks</p><p>Place 8 robots and 8 tasks on a MovingAI map and use your space-time A* distances as costs. Solve the assignment optimally with the Hungarian method (<code>scipy.optimize.linear_sum_assignment</code>), then with a greedy single-item auction. Compare total cost and the worst single trip.</p>",
   "depth": "<p>Optional. Add your copy of the paper under Course PDFs.</p>",
   "refs": [
    {
     "b": "korsah-2013",
     "k": "section",
     "x": "1",
     "l": "Full paper",
     "t": "A comprehensive taxonomy for multi-robot task allocation"
    }
   ],
   "problems": [],
   "done": "<p>You can place a problem in the allocation taxonomy (single- or multi-task robots, instantaneous or time-extended), and you know how far the auction is from optimal on your instances.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l07",
   "num": 9,
   "theme": "Task planning: combined task and path planning",
   "week": 1,
   "label": "Lecture 7",
   "short": "Lecture 7",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l07-tapf",
     "title": "Target assignment and path finding (TAPF)",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/ma-2016",
     "readTitle": "Ma and Koenig, Optimal target assignment and path finding for teams of agents (AAMAS 2016)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=wwY_7PyL2IY",
     "watchTitle": "Hang Ma, ICAPS 2021 dissertation award talk: Target Assignment and Path Planning for Teams of Agents",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Hang Ma, ICAPS 2021 dissertation award talk: Target Assignment and Path Planning for Teams of Agents",
       "url": "https://www.youtube.com/watch?v=wwY_7PyL2IY"
      },
      {
       "title": "Optional: Christian Henkel (IROS 2019): An Optimal Algorithm to Solve the Combined Task Allocation and Path Finding Problem",
       "url": "https://www.youtube.com/watch?v=TyR1LDJwlbA"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Compare joint and sequential assignment</p><p>Build <a href=\"https://github.com/whoenig/libMultiRobotPlanning\" target=\"_blank\" rel=\"noopener\">libMultiRobotPlanning</a> and run CBS-TA and ECBS-TA on its benchmark files. Compare against your own pipeline from Lecture 6: assign first with the Hungarian method, then plan with CBS. Record when the joint solver finds a cheaper plan.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can show at least one instance where solving assignment and paths together beats assigning first.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l08",
   "num": 10,
   "theme": "Planning under uncertainty: robust MAPF",
   "week": 2,
   "label": "Lecture 8",
   "short": "Lecture 8",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l08-robust-mapf",
     "title": "Plans that tolerate delays",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/atzmon-2018",
     "readTitle": "Atzmon et al., Robust multi-agent path finding (SoCS 2018): k-robust plans and k-robust CBS",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Okumura et al., Time-independent planning for multiple moving agents (AAAI 2021)",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/okumura-2021"
      },
      {
       "title": "Optional: Okumura et al., Offline time-independent multi-agent path planning (IJCAI 2022)",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/okumura-2022"
      },
      {
       "title": "Optional: AAAI-22 MAPF tutorial (Koenig): robust planning with CBS, slide 2",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/mapf-tutorial-robust#page=2"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=-p59f3epO1M",
     "watchTitle": "Keisuke Okumura: Offline Time-Independent Multiagent Path Planning (demo, a different approach to delays)",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: Offline Time-Independent Multiagent Path Planning (demo, a different approach to delays)",
       "url": "https://www.youtube.com/watch?v=-p59f3epO1M"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Test how CBS handles delays</p><p>Extend your CBS to k-robust CBS: two agents conflict if one enters a cell within k steps of the other. Run k = 0, 1, 2 and record the extra cost, then simulate random one-step delays and count collisions for each k.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can show that collisions under delays fall as k grows, and what that robustness costs in plan length.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l09",
   "num": 11,
   "theme": "Planning under uncertainty: robust execution",
   "week": 2,
   "label": "Lecture 9",
   "short": "Lecture 9",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l09-adg",
     "title": "Executing plans with action dependency graphs",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/hoenig-2019",
     "readTitle": "Hönig et al., Persistent and robust execution of MAPF schedules in warehouses (RA-L 2019)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: AAAI-22 MAPF tutorial (Koenig): robust plan execution, slide 7",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/mapf-tutorial-robust#page=7"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=EkfmFfDh9N0&t=6735s",
     "watchTitle": "Optional: Preview the LSMART part of the IROS 2026 tutorial, watched on Lecture 15 (LSMART executes plans with action dependency graphs)",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Optional: Preview the LSMART part of the IROS 2026 tutorial, watched on Lecture 15 (LSMART executes plans with action dependency graphs)",
       "url": "https://www.youtube.com/watch?v=EkfmFfDh9N0&t=6735s",
       "start": 6735,
       "end": 7418,
       "range": "1:52:15–2:03:38"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Trace robot waits in LSMART</p><p>Run <a href=\"https://smart-mapf.github.io/lifelong-smart/index.html\" target=\"_blank\" rel=\"noopener\">LSMART</a> (MIT; Docker image with a browser visualizer, see the <a href=\"https://github.com/smart-mapf/lifelong-smart\" target=\"_blank\" rel=\"noopener\">repository</a>) on its warehouse map <code>maps/kiva_large_w_mode.json</code> with 50 robots and the browser visualizer.</p><p>In the course starter, run <code>./mrp viz --num_agents=50</code> and open <code>http://localhost:3000</code>.</p><p>LSMART always executes plans through an action dependency graph, and its robots have real acceleration and turning, so they run late on their own; there is no switch to turn delays or the graph off.</p><p>Find one robot that waits before entering a shared cell. Note the two robots, the cell, and which robot passes first; explain why that ordering avoids a collision. Then watch the same map with 200 robots. Compare the number of visible waits over the same viewing interval. A one-way wait is not necessarily a deadlock.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain how the action dependency graph keeps the passing order safe when robots run late, and why more robots mean more waiting.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l10",
   "num": 12,
   "theme": "Planning with robot dynamics: MAPF-based methods",
   "week": 2,
   "label": "Lecture 10",
   "short": "Lecture 10",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l10-kinodynamic-mapf",
     "title": "Kinodynamic MAPF with motion primitives",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/moldagalieva-2024",
     "readTitle": "Moldagalieva et al., db-CBS: discontinuity-bounded CBS (ICRA 2024)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=3170s",
     "watchTitle": "Optional: Revisit Okumura's talk, watched in full on Lecture 5: multi-robot planning and control (LF, db-LaCAM) at 52:50–1:02:46",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Optional: Revisit Okumura's talk, watched in full on Lecture 5: multi-robot planning and control (LF, db-LaCAM) at 52:50–1:02:46",
       "url": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=3170s",
       "start": 3170,
       "end": 3766,
       "range": "52:50–1:02:46"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Run the optional db-CBS benchmarks</p><p>Optional, heavy setup: build <a href=\"https://github.com/IMRCLab/db-CBS\" target=\"_blank\" rel=\"noopener\">db-CBS</a> (C++, MIT, tested on Ubuntu 22.04; needs its submodules and downloaded motion primitives) and run its benchmark script. If the setup is too much, write a short comparison of grid MAPF plans against the kinodynamic plans in the paper's figures.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain why a grid plan is not directly executable by a car-like or drone robot, and what db-CBS changes in CBS to fix that.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l11",
   "num": 13,
   "theme": "Planning with robot dynamics: sampling-based methods",
   "week": 2,
   "label": "Lecture 11",
   "short": "Lecture 11",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l11-sampling-mrmp",
     "title": "Sampling-based multi-robot motion planning",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/le-2019",
     "readTitle": "Le and Plaku, Cooperative, dynamics-based and abstraction-guided multi-robot motion planning (JAIR 2018)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=CtJ2p_kWXwE",
     "watchTitle": "Duong Le and Erion Plaku, ICAPS 2017: Cooperative Multi-Robot Sampling-Based Motion Planning with Dynamics",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Duong Le and Erion Plaku, ICAPS 2017: Cooperative Multi-Robot Sampling-Based Motion Planning with Dynamics",
       "url": "https://www.youtube.com/watch?v=CtJ2p_kWXwE"
      },
      {
       "title": "Optional: PRACSYS: Scalable Asymptotically Optimal Multi-Robot Motion Planning (dRRT*) demo",
       "url": "https://www.youtube.com/watch?v=X5xGgv_TJFM"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Plan for two disc robots with a sampling-based planner</p><p>In the course starter, add <code>mapf/sampling.py</code>. Model two disc robots of radius 0.3 in a 10 × 10 square split by a wall with a single gap 1.0 wide. Place their starts and goals so both must pass through the gap in opposite directions.</p><p>Composite planner: run RRT in the four-dimensional joint space of both centres, and check robot–wall and robot–robot clearance along every edge. Decoupled planner: plan robot 1 alone with RRT, move it along its path at unit speed, then plan robot 2 in (x, y, t) with robot 1 as a moving obstacle.</p><p>Run each planner with seeds 0 to 19 and a 30-second limit. Record success, runtime and path length, and plot one solution from each.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain why the composite planner is complete in principle but slows as robots are added, and show a seed where the decoupled planner fails because robot 1 holds the gap.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l12",
   "num": 14,
   "theme": "Decentralized planning: no and global communication",
   "week": 3,
   "label": "Lecture 12",
   "short": "Lecture 12",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l12-orca",
     "title": "Reciprocal collision avoidance (ORCA)",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/vandenberg-2011",
     "readTitle": "van den Berg et al., Reciprocal n-body collision avoidance (ISRR 2009)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=0pSkpUtLH74",
     "watchTitle": "Clemson CPSC 8810 Motion Planning: Local Navigation with ORCA",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Clemson CPSC 8810 Motion Planning: Local Navigation with ORCA",
       "url": "https://www.youtube.com/watch?v=0pSkpUtLH74"
      }
     ]
    },
    {
     "id": "mrp-l12-collective",
     "title": "Decentralized planning with communication",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/li-2020-gnn",
     "readTitle": "Li, Gama, Ribeiro and Prorok, Graph neural networks for decentralized multi-robot path planning (IROS 2020)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Leet et al., Shard systems: scalable, robust and persistent MAPF (AAAI 2022), on global communication (publisher’s site)",
       "url": "https://ojs.aaai.org/index.php/AAAI/article/view/21170"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=abVLo_yTJ8s",
     "watchTitle": "Amanda Prorok, Cambridge Mobile Robot Systems, Lecture 7: Multi-Robot Systems and Collective Motion (1:06:59)",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Amanda Prorok, Cambridge Mobile Robot Systems, Lecture 7: Multi-Robot Systems and Collective Motion (1:06:59)",
       "url": "https://www.youtube.com/watch?v=abVLo_yTJ8s"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Test a corridor swap with RVO2</p><p>Build <a href=\"https://github.com/snape/RVO2\" target=\"_blank\" rel=\"noopener\">RVO2</a> (C++, Apache 2.0) and run its examples. Then set up a narrow-corridor swap with 10 agents, count deadlocks and compare with your CBS plan on the same layout. A lighter Python option: <code>pip install vmas</code> and run its navigation scenario.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can show where purely reactive avoidance deadlocks and where a centralized plan does not.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l13",
   "num": 15,
   "theme": "Decentralized planning: local communication",
   "week": 3,
   "label": "Lecture 13",
   "short": "Lecture 13",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l13-gcbf",
     "title": "Graph control barrier functions",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/zhang-2025",
     "readTitle": "Zhang et al., GCBF+: neural graph control barrier functions (T-RO 2025)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=_0hXrOjgfLI",
     "watchTitle": "Chuchu Fan, ICRA 2025: Graph Control Barrier Function for Large-Scale Multi-Agent Safe Control",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Chuchu Fan, ICRA 2025: Graph Control Barrier Function for Large-Scale Multi-Agent Safe Control",
       "url": "https://www.youtube.com/watch?v=_0hXrOjgfLI"
      },
      {
       "title": "Optional: Chuchu Fan (GRaDS Lab, longer version of the same talk)",
       "url": "https://www.youtube.com/watch?v=r-foAvYM9Bo"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Evaluate GCBF+ at three team sizes</p><p>Install <a href=\"https://github.com/MIT-REALM/gcbfplus\" target=\"_blank\" rel=\"noopener\">GCBF+</a> (JAX, MIT, pretrained models included). Test the pretrained DoubleIntegrator model with 8, 16 and 32 agents and record the safety and goal-reaching rates. Compare with its decentralized CBF-QP baseline.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain what a control barrier function guarantees, and you have safety rates for GCBF+ and the baseline as agents increase.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l14",
   "num": 16,
   "theme": "Decentralized planning: distributed PP and distributed CSP",
   "week": 3,
   "label": "Lecture 14",
   "short": "Lecture 14",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l14-distributed",
     "title": "Distributed planning and constraint satisfaction",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/cap-2015",
     "readTitle": "Čáp et al., Prioritized planning algorithms for trajectory coordination of multiple mobile robots (T-ASE 2015), including asynchronous decentralized prioritized planning",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Patwardhan et al., Distributing collaborative multi-robot planning with Gaussian belief propagation (RA-L 2023)",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/patwardhan-2023"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=j28zE3kPiNY",
     "watchTitle": "José Vidal: Asynchronous Backtracking Algorithm",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "José Vidal: Asynchronous Backtracking Algorithm",
       "url": "https://www.youtube.com/watch?v=j28zE3kPiNY"
      },
      {
       "title": "Optional: Revisit Thomas Nobes on prioritised planning from Lecture 4, the centralized version that distributed PP splits up",
       "url": "https://www.youtube.com/watch?v=9XIPCn4CzOA"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Run asynchronous backtracking with message-passing agents</p><p>Implement asynchronous backtracking (ABT), as in the Watch, for graph 3-colouring. Make each node an agent with its own inbox. Agents exchange only <code>ok?</code> and <code>nogood</code> messages through a scheduler that interleaves agents in a seeded random order but keeps the order of messages between any two agents.</p><p>Test on a 10-node ring with three chords, a 20-node random graph (edge probability 0.2, seed 1) that is 3-colourable, and a 4-clique, which has none. Check every colouring, count messages until no agent changes, and compare with centralized backtracking on the same graphs.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>ABT returns valid colourings, reports the 4-clique as unsolvable, and you can say how the delivery order changed the number of messages.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l15",
   "num": 17,
   "theme": "Lifelong and online planning: task and path planning",
   "week": 4,
   "label": "Lecture 15",
   "short": "Lecture 15",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l15-lifelong",
     "title": "Lifelong MAPF and pickup-and-delivery",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/li-2021",
     "readTitle": "Li et al., Lifelong MAPF in large-scale warehouses (AAAI 2021)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Ma et al., Lifelong MAPF for online pickup and delivery tasks (AAMAS 2017)",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/ma-2017"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=EkfmFfDh9N0&t=6735s",
     "watchTitle": "IROS 2026 MAPF tutorial: the LSMART hands-on part (1:52:15 to the end)",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "IROS 2026 MAPF tutorial: the LSMART hands-on part (1:52:15 to the end)",
       "url": "https://www.youtube.com/watch?v=EkfmFfDh9N0&t=6735s",
       "start": 6735,
       "end": 7418,
       "range": "1:52:15–2:03:38"
      },
      {
       "title": "Optional: Revisit Hang Ma's talk from Lecture 7 for pickup and delivery",
       "url": "https://www.youtube.com/watch?v=wwY_7PyL2IY"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Compare planning windows in LSMART</p><p>Run <a href=\"https://smart-mapf.github.io/lifelong-smart/index.html\" target=\"_blank\" rel=\"noopener\">LSMART</a> headless on <code>maps/kiva_large_w_mode.json</code> with the RHCR planner and 150 robots, then compare the default planning window with <code>--planning_window=40</code> on seeds 1 to 3.</p><p>LSMART never uses a window shorter than the distance robots cover between planner calls (10 steps by default), so values below 10 change nothing. Read <code>throughput</code> and <code>cpu_runtime</code> from the stats file.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain the rolling-horizon idea, and you have throughput numbers for two planning windows.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l16",
   "num": 18,
   "theme": "Lifelong and online planning: interleaving planning and execution",
   "week": 4,
   "label": "Lecture 16",
   "short": "Lecture 16",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l16-interleave",
     "title": "Replanning while robots move",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/feng-2024",
     "readTitle": "Feng et al., A real-time rescheduling algorithm for multi-robot plan execution (ICAPS 2024)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=439s",
     "watchTitle": "Optional: Revisit Okumura's talk, watched in full on Lecture 5: the feedback loop between planner and robots at 7:19–11:24",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Optional: Revisit Okumura's talk, watched in full on Lecture 5: the feedback loop between planner and robots at 7:19–11:24",
       "url": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=439s",
       "start": 439,
       "end": 684,
       "range": "7:19–11:24"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Vary the planner call interval</p><p>In LSMART on the same map and seeds, compare calling the planner every 1, 2 and 4 simulated seconds (<code>--sim_window_tick=10</code>, <code>20</code>, <code>40</code>) with the event-based policy (<code>--planner_invoke_policy=no_action</code>, which replans when a robot runs low on graph actions). Record <code>throughput</code> and <code>n_planner_invokes</code> from the stats file.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can say when replanning often pays off and when the planner's time becomes the bottleneck.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l17",
   "num": 19,
   "theme": "Learning: multi-agent reinforcement learning",
   "week": 5,
   "label": "Lecture 17",
   "short": "Lecture 17",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l17-marl",
     "title": "Multi-agent RL foundations",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/albrecht-2024#page=30",
     "readTitle": "MARL book · Chapters 1–5 · Foundations of multi-agent reinforcement learning",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: MARL book chapter 6: foundational algorithms (joint-action learning, agent modelling, policy-based learning)",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/albrecht-2024#page=144"
      },
      {
       "title": "Slides · Ch. 1–2 · Introduction and reinforcement learning",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/marl-ch1"
      },
      {
       "title": "Slides · Ch. 3 · Games",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/marl-ch3"
      },
      {
       "title": "Slides · Ch. 4 · Solution concepts",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/marl-ch4"
      },
      {
       "title": "Slides · Ch. 5 · MARL in games",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/marl-ch5"
      },
      {
       "title": "Slides · Ch. 6 · Foundational algorithms",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/marl-ch6"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=QfYx5q0Q75M",
     "watchTitle": "Stefano Albrecht, IIIA-CSIC MARL course, Session 1 (3:06:23): MARL applications and concepts, then RL basics",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Stefano Albrecht, IIIA-CSIC MARL course, Session 1 (3:06:23): MARL applications and concepts, then RL basics",
       "url": "https://www.youtube.com/watch?v=QfYx5q0Q75M"
      },
      {
       "title": "Optional: Stefano Albrecht, IIIA-CSIC MARL course, Session 2 (2:35:47): solution concepts such as Nash equilibrium, then centralized and independent learning",
       "url": "https://www.youtube.com/watch?v=uYKYb2iqcYY"
      },
      {
       "title": "Optional: MATLAB Tech Talks: Introduction to Multi-Agent Reinforcement Learning (14:44, a short overview)",
       "url": "https://www.youtube.com/watch?v=qgb0gyrpiGk"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Plot independent Q-learning updates</p><p>Start the <a href=\"https://github.com/marl-book/marl-book-exercises\" target=\"_blank\" rel=\"noopener\">MARL textbook exercises</a> (Python 3.10) with independent Q-learning on the Prisoners' Dilemma. Plot how each agent's action values move as the other agent learns. For a quick sandbox, <code>pip install pettingzoo</code> also works.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain why independent learners face a non-stationary problem, and name the solution concept (such as a Nash equilibrium) that your learners reach or miss.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l18",
   "num": 20,
   "theme": "Learning: deep MARL with centralized critics, and imitation",
   "week": 5,
   "label": "Lecture 18, part 1",
   "short": "Lecture 18 (1)",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l18-deep-marl",
     "title": "Deep MARL and centralized training",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/albrecht-2024#page=212",
     "readTitle": "MARL book · Chapter 8 and sections 9.1–9.4 · Deep RL and centralized training",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: MARL book chapter 7: deep learning, if you need the neural-network basics first",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/albrecht-2024#page=190"
      },
      {
       "title": "Slides · Ch. 7 · Deep learning",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/marl-ch7"
      },
      {
       "title": "Slides · Ch. 8 · Deep reinforcement learning",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/marl-ch8"
      },
      {
       "title": "Slides · Ch. 9 · Deep MARL, part 1",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/marl-ch9-part1"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=P1M1wCOxxEk",
     "watchTitle": "Stefano Albrecht, IIIA-CSIC MARL course, Session 3 (2:42:05): deep RL, then deep MARL from 1:24:00 (training modes, independent learners, centralized critics, counterfactual baselines)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Stefano Albrecht, IIIA-CSIC MARL course, Session 3 (2:42:05): deep RL, then deep MARL from 1:24:00 (training modes, independent learners, centralized critics, counterfactual baselines)",
       "url": "https://www.youtube.com/watch?v=P1M1wCOxxEk"
      },
      {
       "title": "Optional: Christopher Amato: A Short Introduction to Cooperative Multi-Agent RL (2025, 1:33:16)",
       "url": "https://www.youtube.com/watch?v=OQmJwBmwBzY"
      }
     ]
    },
    {
     "id": "mrp-l18-primal",
     "title": "Learning MAPF policies from RL and demonstrations",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/sartoretti-2019",
     "readTitle": "Sartoretti et al., PRIMAL: pathfinding via reinforcement and imitation multi-agent learning (RA-L 2019)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=Be-oWm9YXEo",
     "watchTitle": "Guillaume Sartoretti: PRIMAL supplemental video",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Guillaume Sartoretti: PRIMAL supplemental video",
       "url": "https://www.youtube.com/watch?v=Be-oWm9YXEo"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Compare independent and centralized critics</p><p>In the <a href=\"https://github.com/marl-book/marl-book-exercises\" target=\"_blank\" rel=\"noopener\">MARL textbook exercises</a>, train independent A2C and A2C with a centralised critic on Level-Based Foraging, with the same seeds, and plot both learning curves. The book's <a href=\"https://github.com/marl-book/codebase\" target=\"_blank\" rel=\"noopener\">codebase</a> has reference implementations to check against.</p><p>Then install POGEMA (<code>pip install pogema</code>, needs Python 3.11 or older) and run random agents on a 16 by 16 grid to see the MAPF environment that learned planners train on.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>Your plots show what the centralised critic changes, and you can explain how PRIMAL combines RL with imitation of a centralized planner.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l18b",
   "num": 21,
   "theme": "Learning: value decomposition (VDN and QMIX)",
   "week": 5,
   "label": "Lecture 18, part 2",
   "short": "Lecture 18 (2)",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l18b-value-decomp",
     "title": "Value decomposition: VDN and QMIX",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/albrecht-2024#page=271",
     "readTitle": "MARL book · Sections 9.5–9.7 and Chapter 10 · Value decomposition and MARL in practice",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Slides · Ch. 9 · Deep MARL, part 2",
       "url": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/marl-ch9-part2"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=wdJeN8-Upwg",
     "watchTitle": "Stefano Albrecht, IIIA-CSIC MARL course, Session 4 (2:33:52): value decomposition, VDN and QMIX in the first 36 minutes, then agent modelling, parameter sharing and self-play",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Stefano Albrecht, IIIA-CSIC MARL course, Session 4 (2:33:52): value decomposition, VDN and QMIX in the first 36 minutes, then agent modelling, parameter sharing and self-play",
       "url": "https://www.youtube.com/watch?v=wdJeN8-Upwg"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Compare IDQN, VDN and QMIX</p><p>Follow on from the centralised-critic lab in the <a href=\"https://github.com/marl-book/marl-book-exercises\" target=\"_blank\" rel=\"noopener\">MARL textbook exercises</a>: train IDQN, VDN and QMIX on the same Level-Based Foraging task and seeds, and plot the three learning curves. Check a matrix game where VDN's sum cannot represent the joint values and see whether QMIX does better.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain what VDN and QMIX each assume about the joint value, why both let agents act greedily on their own values, and where your plots show the difference.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l19",
   "num": 22,
   "theme": "Learning: leveraging learning with heuristic search",
   "week": 5,
   "label": "Lecture 19",
   "short": "Lecture 19",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l19-learn-search",
     "title": "Learning to guide MAPF search",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/huang-2021",
     "readTitle": "Huang et al., Learning to resolve conflicts for MAPF with CBS (AAAI 2021)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=2338s",
     "watchTitle": "Optional: Revisit Okumura's talk, watched in full on Lecture 5: learning and search (GNN, LaGAT, HMAGAT) at 38:58–52:50",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Optional: Revisit Okumura's talk, watched in full on Lecture 5: learning and search (GNN, LaGAT, HMAGAT) at 38:58–52:50",
       "url": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=2338s",
       "start": 2338,
       "end": 3170,
       "range": "38:58–52:50"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Test two CBS conflict selection rules</p><p>In your own CBS from Lecture 2, compare two ways to pick the conflict to split: the first conflict found, and the conflict at the earliest timestep (or one of your own). Run both on the same instances and record nodes expanded and runtime.</p><p>Optional: log a few features of each conflict and the subtree size it led to, and fit a small ranking model, as Huang et al. do.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain where a learned model helps a search-based solver (which conflict to split, which agent goes first) without giving up the search's guarantees.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l20",
   "num": 23,
   "theme": "Applications: multi-arm assembly",
   "week": 6,
   "label": "Applications",
   "short": "Applications",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l20-multi-arm",
     "title": "Coordinating several arms in one workspace",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/shaoul-2024",
     "readTitle": "Shaoul et al., Accelerating search-based planning for multi-robot manipulation (ICAPS 2024)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "",
     "watchTitle": ""
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Coordinate two planar arms with your CBS</p><p>Model two 2-link planar arms (links 1.0 and 0.8 long, bases 1.5 apart) that share a workspace. Discretize each arm’s joint space into a 36 × 36 grid of 10° steps and block configurations that hit a fixed box.</p><p>Choose starts and goals that make the arms’ links cross paths. Plan with your CBS from Lecture 2, where two arms conflict at a time step if any of their link segments intersect. Check segment intersection, not grid cells.</p><p>Compare with joint A* over the four-dimensional grid: record runtime, nodes expanded and sum of costs, and animate one solution.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>Your CBS returns collision-free trajectories for both arms, and you can say when splitting on arm–arm conflicts beats joint A*.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-capstone-1",
   "num": 24,
   "theme": "Capstone: a lifelong warehouse planner",
   "week": 6,
   "label": "Capstone 1",
   "short": "Capstone 1",
   "kind": "project",
   "concepts": [
    {
     "id": "mrp-cap1-baseline",
     "title": "A warehouse fleet you can measure",
     "read": "https://smart-mapf.github.io/lifelong-smart/index.html",
     "readTitle": "LSMART project page and install guide",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=EkfmFfDh9N0&t=6735s",
     "watchTitle": "Optional: Revisit the LSMART part of the IROS 2026 tutorial, watched on Lecture 15",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Optional: Revisit the LSMART part of the IROS 2026 tutorial, watched on Lecture 15",
       "url": "https://www.youtube.com/watch?v=EkfmFfDh9N0&t=6735s",
       "start": 6735,
       "end": 7418,
       "range": "1:52:15–2:03:38"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Measure baseline warehouse throughput</p><p>Run <a href=\"https://smart-mapf.github.io/lifelong-smart/index.html\" target=\"_blank\" rel=\"noopener\">LSMART</a> headless from the pinned Docker image, which is the one this course was tested with.</p><p>Run one seed</p><p>From the course starter folder, after Env Setup, run:</p><p><code>./mrp lsmart first-n100-s1 --num_agents=100 --sim_duration=6000 --seed=1</code></p><p>Open <code>results/first-n100-s1.json</code> and check that it contains <code>throughput</code> and <code>cpu_runtime</code>. The starter uses the pinned image and makes the output folder writable. Write options as <code>--name=value</code>.</p><p>Compare fleet sizes</p><p>Run the three seeds for the 100-robot fleet first, then compare at 200 and 300 robots.</p><p><code>./capstone/run_baseline.sh 100</code></p><p><code>./capstone/run_baseline.sh 200 300</code></p><p>Results are in <code>results/baseline/</code>. Before using the summary, check the table shows three seeds at each fleet size and that no requested run reported an error. Report the mean and standard deviation of <code>throughput</code> (finished tasks per simulated second). If your machine has spare cores, set <code>JOBS=3</code> to run up to three at once.</p><p>Reference results</p><p>The course's own runs on 21 December 2026 gave mean throughput 1.49 at 100 robots (seeds 1 to 3: 1.50, 1.48, 1.50), 1.23 at 200 robots (1.21, 1.31, 1.16) and 1.05 at 300 robots (seed 1 only), with no run marked congested. A 100-robot run took about a minute and a 200-robot run about six on a 4-core machine. Two runs with the same seed can differ by a few tasks, so compare means over seeds.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You have a reproducible baseline: one script that runs every configuration, and a throughput table that shows how adding robots lowers throughput.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-capstone-2",
   "num": 25,
   "theme": "Capstone: execution, learning and write-up",
   "week": 6,
   "label": "Capstone 2",
   "short": "Capstone 2",
   "kind": "project",
   "concepts": [
    {
     "id": "mrp-cap2-improve",
     "title": "Changing one planner setting and measuring it",
     "read": "https://api.societyofmind.co/courses/private-multi-robot-planning/books/li-2021",
     "readTitle": "Li et al., Lifelong MAPF in large-scale warehouses (AAAI 2021): the rolling-horizon planner LSMART runs",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: LSMART project page",
       "url": "https://smart-mapf.github.io/lifelong-smart/index.html"
      }
     ],
     "watch": "",
     "watchTitle": ""
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Evaluate one planner change</p><p>Change one planner setting and measure it against your baseline on the same map and seeds.</p><p>Start with the planning window at 100 robots: the default against <code>--planning_window=40</code>. Use the 100-robot baseline from Day 24. If you skipped it, run that batch first.</p><p><code>./capstone/run_variant.sh window40 100 --planning_window=40</code></p><p>Compare the rows for 100 robots using exactly seeds 1, 2 and 3 on both sides. In the course's runs this raised mean throughput from 1.49 to 1.52 (1.52, 1.50, 1.55) while <code>cpu_runtime</code> rose from about 60 to about 145 seconds, so report both.</p><p>Calling the planner half as often (<code>--sim_window_tick=40</code>) halved <code>n_planner_invokes</code> from 300 to 150 for a mean of 1.48.</p><p>Changing the fallback planner (<code>--backup_solver=GuidedPIBT</code>) only matters when the fallback runs: check that <code>n_rule_based_calls</code> is above 0 before you compare. Delays come from LSMART's own robot dynamics.</p><p>Report mean and spread over seeds, and say whether the difference is larger than the spread. Write a two-page note on what changed and why.</p><p>Stretch work</p><p>Repeat at 200 robots, plug your own planner into the <a href=\"https://github.com/MAPF-Competition/Start-Kit\" target=\"_blank\" rel=\"noopener\">League of Robot Runners start kit</a>, or add a learned component.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You have a short write-up with a throughput table for the baseline and your change, across all seeds, and an explanation of the difference.</p>",
   "slots": {},
   "oldNoteKeys": []
  }
 ],
 "legacy_start": "",
 "booklist": [
  {
   "id": "stern-2019",
   "title": "Stern et al., MAPF: definitions, variants and benchmarks (SoCS 2019)",
   "unit": "PDF"
  },
  {
   "id": "mapf-tutorial-overview",
   "title": "AAAI-22 MAPF tutorial: overview (Koenig)",
   "unit": "PDF"
  },
  {
   "id": "mapf-tutorial-astar",
   "title": "AAAI-22 MAPF tutorial: introduction and A*-based search (Felner)",
   "unit": "PDF"
  },
  {
   "id": "mapf-tutorial-cbs",
   "title": "AAAI-22 MAPF tutorial: planning with CBS (Li)",
   "unit": "PDF"
  },
  {
   "id": "mapf-tutorial-lns",
   "title": "AAAI-22 MAPF tutorial: MAPF-LNS2 (Li et al.)",
   "unit": "PDF"
  },
  {
   "id": "mapf-tutorial-robust",
   "title": "AAAI-22 MAPF tutorial: robust planning and execution (Koenig)",
   "unit": "PDF"
  },
  {
   "id": "sharon-2015",
   "title": "Sharon et al., Conflict-based search for optimal MAPF (Artificial Intelligence, 2015)",
   "unit": "PDF"
  },
  {
   "id": "li-2021-eecbs",
   "title": "Li, Ruml and Koenig, EECBS: a bounded-suboptimal search for MAPF (AAAI 2021)",
   "unit": "PDF"
  },
  {
   "id": "ma-2019",
   "title": "Ma et al., Searching with consistent prioritization for MAPF (AAAI 2019)",
   "unit": "PDF"
  },
  {
   "id": "okumura-2019",
   "title": "Okumura et al., Priority inheritance with backtracking (PIBT)",
   "unit": "PDF"
  },
  {
   "id": "okumura-2023",
   "title": "Okumura, LaCAM: search-based algorithm for quick MAPF (AAAI 2023)",
   "unit": "PDF"
  },
  {
   "id": "alirezazadeh-2024",
   "title": "Alirezazadeh and Alexandre, A survey on task allocation and scheduling in robotic network systems",
   "unit": "PDF"
  },
  {
   "id": "wang-2020",
   "title": "Wang and Gombolay, Learning to dynamically coordinate multi-robot teams in graph attention networks",
   "unit": "PDF"
  },
  {
   "id": "ma-2016",
   "title": "Ma and Koenig, Optimal target assignment and path finding for teams of agents (AAMAS 2016)",
   "unit": "PDF"
  },
  {
   "id": "atzmon-2018",
   "title": "Atzmon et al., Robust multi-agent path finding (SoCS 2018)",
   "unit": "PDF"
  },
  {
   "id": "okumura-2021",
   "title": "Okumura et al., Time-independent planning for multiple moving agents (AAAI 2021)",
   "unit": "PDF"
  },
  {
   "id": "okumura-2022",
   "title": "Okumura et al., Offline time-independent multi-agent path planning (IJCAI 2022)",
   "unit": "PDF"
  },
  {
   "id": "hoenig-2019",
   "title": "Hönig et al., Persistent and robust execution of MAPF schedules in warehouses (RA-L 2019)",
   "unit": "PDF"
  },
  {
   "id": "moldagalieva-2024",
   "title": "Moldagalieva et al., db-CBS: discontinuity-bounded CBS (ICRA 2024)",
   "unit": "PDF"
  },
  {
   "id": "le-2019",
   "title": "Le and Plaku, Cooperative, dynamics-based and abstraction-guided multi-robot motion planning (JAIR 2018)",
   "unit": "PDF"
  },
  {
   "id": "vandenberg-2011",
   "title": "van den Berg et al., Reciprocal n-body collision avoidance (ISRR 2009)",
   "unit": "PDF"
  },
  {
   "id": "li-2020-gnn",
   "title": "Li, Gama, Ribeiro and Prorok, Graph neural networks for decentralized multi-robot path planning (IROS 2020)",
   "unit": "PDF"
  },
  {
   "id": "zhang-2025",
   "title": "Zhang et al., GCBF+: neural graph control barrier functions (T-RO 2025)",
   "unit": "PDF"
  },
  {
   "id": "cap-2015",
   "title": "Čáp et al., Prioritized planning algorithms for trajectory coordination of multiple mobile robots (T-ASE 2015)",
   "unit": "PDF"
  },
  {
   "id": "patwardhan-2023",
   "title": "Patwardhan et al., Distributing collaborative multi-robot planning with Gaussian belief propagation (RA-L 2023)",
   "unit": "PDF"
  },
  {
   "id": "li-2021",
   "title": "Li et al., Lifelong MAPF in large-scale warehouses (AAAI 2021)",
   "unit": "PDF"
  },
  {
   "id": "ma-2017",
   "title": "Ma et al., Lifelong MAPF for online pickup and delivery tasks (AAMAS 2017)",
   "unit": "PDF"
  },
  {
   "id": "feng-2024",
   "title": "Feng et al., A real-time rescheduling algorithm for multi-robot plan execution (ICAPS 2024)",
   "unit": "PDF"
  },
  {
   "id": "albrecht-2024",
   "title": "Albrecht, Christianos and Schäfer, Multi-Agent Reinforcement Learning: Foundations and Modern Approaches (MIT Press 2024)",
   "unit": "PDF"
  },
  {
   "id": "sartoretti-2019",
   "title": "Sartoretti et al., PRIMAL: pathfinding via reinforcement and imitation multi-agent learning (RA-L 2019)",
   "unit": "PDF"
  },
  {
   "id": "huang-2021",
   "title": "Huang et al., Learning to resolve conflicts for MAPF with CBS (AAAI 2021)",
   "unit": "PDF"
  },
  {
   "id": "shaoul-2024",
   "title": "Shaoul et al., Accelerating search-based planning for multi-robot manipulation (ICAPS 2024)",
   "unit": "PDF"
  },
  {
   "id": "marl-ch1",
   "title": "MARL Slides · Ch. 1–2 · Introduction and reinforcement learning",
   "unit": "PDF"
  },
  {
   "id": "marl-ch3",
   "title": "MARL Slides · Ch. 3 · Games",
   "unit": "PDF"
  },
  {
   "id": "marl-ch4",
   "title": "MARL Slides · Ch. 4 · Solution concepts",
   "unit": "PDF"
  },
  {
   "id": "marl-ch5",
   "title": "MARL Slides · Ch. 5 · MARL in games",
   "unit": "PDF"
  },
  {
   "id": "marl-ch6",
   "title": "MARL Slides · Ch. 6 · Foundational algorithms",
   "unit": "PDF"
  },
  {
   "id": "marl-ch7",
   "title": "MARL Slides · Ch. 7 · Deep learning",
   "unit": "PDF"
  },
  {
   "id": "marl-ch8",
   "title": "MARL Slides · Ch. 8 · Deep reinforcement learning",
   "unit": "PDF"
  },
  {
   "id": "marl-ch9-part1",
   "title": "MARL Slides · Ch. 9 · Deep MARL, part 1",
   "unit": "PDF"
  },
  {
   "id": "marl-ch9-part2",
   "title": "MARL Slides · Ch. 9 · Deep MARL, part 2",
   "unit": "PDF"
  },
  {
   "id": "springer-handbook",
   "title": "Springer Handbook of Robotics, 2nd edition (2016): your copy",
   "unit": "your copy"
  },
  {
   "id": "korsah-2013",
   "title": "Korsah, Stentz and Dias, A comprehensive taxonomy for multi-robot task allocation (IJRR 2013): your copy",
   "unit": "your copy"
  }
 ],
 "showcase": {
  "head": [
   "Day",
   "Warehouse planning capstone",
   "Build",
   "Outcome"
  ],
  "rows": [
   [
    24,
    "Warehouse fleet baseline",
    "LSMART runs across robot counts and seeds",
    "A reproducible throughput table"
   ],
   [
    25,
    "One planner change, measured",
    "Same map and seeds, one setting changed",
    "A short write-up with results"
   ]
  ],
  "intro": "Measure and improve a lifelong warehouse fleet in LSMART, the simulator used in the IROS 2026 tutorial. It builds on Lectures 5, 9, 15 and 16."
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
    "Stern et al. define several kinds of conflict. What are vertex, edge, swapping and following conflicts, and which does classical MAPF usually forbid?",
    "Stern et al. 2019"
   ],
   [
    "2",
    "How do sum-of-costs and makespan differ, and can one solution be optimal for both?",
    "Stern et al. 2019"
   ],
   [
    "3",
    "Why does joint-space A* stop scaling past a few agents?",
    "AAAI-22 MAPF tutorial slides"
   ],
   [
    "4",
    "What do operator decomposition (OD) and independence detection (ID) each fix in joint A*, and do they keep optimality?",
    "AAAI-22 MAPF tutorial slides"
   ],
   [
    "5",
    "What does CBS branch on, and why does that keep it optimal?",
    "Sharon et al. 2015 (CBS)"
   ],
   [
    "6",
    "What is a cardinal conflict, and why should CBS split cardinal conflicts first?",
    "AAAI-22 MAPF tutorial slides"
   ],
   [
    "7",
    "On what kind of instance can CBS be much slower than A*-based search, and what does meta-agent CBS do about it?",
    "Sharon et al. 2015 (CBS)"
   ],
   [
    "8",
    "ECBS uses focal search at two levels. What does each level do, and what bound does the final solution keep?",
    "Li et al. 2021 (EECBS)"
   ],
   [
    "9",
    "What does the focal list in ECBS trade away, and what bound does it keep?",
    "Li et al. 2021 (EECBS)"
   ],
   [
    "10",
    "Why is prioritized planning with a fixed order incomplete? Give a situation where it fails on a solvable instance.",
    "Ma et al. 2019 (PBS)"
   ],
   [
    "11",
    "What does priority-based search (PBS) search over, and what does it give up?",
    "Ma et al. 2019 (PBS)"
   ],
   [
    "12",
    "How does large neighbourhood search (LNS) improve a MAPF solution?",
    "AAAI-22 MAPF tutorial slides"
   ],
   [
    "13",
    "How does priority inheritance with backtracking (PIBT) choose moves in one step, and what does it guarantee?",
    "Okumura et al. (PIBT)"
   ],
   [
    "14",
    "How is LaCAM built, and what does it add to PIBT?",
    "Okumura 2023 (LaCAM)"
   ],
   [
    "15",
    "Place the classic assignment problem in Korsah et al.'s taxonomy, and name an algorithm that solves it optimally.",
    "Korsah et al. 2013 (your copy)"
   ],
   [
    "16",
    "Why can a single-item auction, which sells tasks one at a time to the cheapest bidder, give a worse total cost than optimal assignment?",
    "Korsah et al. 2013 (your copy)"
   ],
   [
    "17",
    "Why can solving assignment and paths together beat assigning first?",
    "Ma and Koenig 2016 (TAPF)"
   ],
   [
    "18",
    "What does CBM do for target assignment and path finding, and which objective is it optimal for?",
    "Ma and Koenig 2016 (TAPF)"
   ],
   [
    "19",
    "What is a k-robust plan, and when do two agents conflict in k-robust CBS?",
    "Atzmon et al. 2018"
   ],
   [
    "20",
    "How do k-robust plans and action-dependency-graph execution handle delays differently?",
    "Hönig et al. 2019"
   ],
   [
    "21",
    "What does an action dependency graph protect when robots run late?",
    "Hönig et al. 2019"
   ],
   [
    "22",
    "What are the two kinds of edges in an action dependency graph, and why can it not deadlock?",
    "Hönig et al. 2019"
   ],
   [
    "23",
    "Why can't a car-like robot follow a grid MAPF plan, and how does db-CBS deal with that?",
    "Moldagalieva et al. 2024 (db-CBS)"
   ],
   [
    "24",
    "What does dRRT* search, and what guarantee does it have?",
    "Le and Plaku 2018"
   ],
   [
    "25",
    "What does reciprocity mean in ORCA, and where does ORCA fail?",
    "van den Berg et al. (ORCA)"
   ],
   [
    "26",
    "What condition keeps a control barrier function safe, and what does GCBF+ add for many agents?",
    "Zhang et al. 2025 (GCBF+)"
   ],
   [
    "27",
    "How does asynchronous decentralized prioritized planning work?",
    "Čáp et al. 2015"
   ],
   [
    "28",
    "In asynchronous backtracking for distributed constraint satisfaction, which messages flow in which direction?",
    "Čáp et al. 2015"
   ],
   [
    "29",
    "What do the window w and the replanning period h mean in rolling-horizon collision resolution, and what goes wrong if w is too small?",
    "Li et al. 2021 (RHCR)"
   ],
   [
    "30",
    "What makes a pickup-and-delivery instance well-formed, and why does it matter?",
    "Ma et al. 2017 (MAPD)"
   ],
   [
    "31",
    "Rather than replanning paths, what does real-time rescheduling change while robots run late?",
    "Feng et al. 2024"
   ],
   [
    "32",
    "Why do independent learners face a non-stationary problem?",
    "MARL book"
   ],
   [
    "33",
    "What is a Nash equilibrium, and why is equilibrium selection a problem in MARL?",
    "MARL book"
   ],
   [
    "34",
    "What is centralized training with decentralized execution, and why use it?",
    "MARL book"
   ],
   [
    "35",
    "What do VDN and QMIX each assume about the joint action value, and why does that matter?",
    "MARL book"
   ],
   [
    "36",
    "What does a counterfactual baseline, as in COMA, solve?",
    "MARL book"
   ],
   [
    "37",
    "How does PRIMAL combine reinforcement and imitation learning for MAPF?",
    "Sartoretti et al. 2019 (PRIMAL)"
   ],
   [
    "38",
    "What do Huang et al. learn inside CBS, and why does CBS stay optimal?",
    "Huang et al. 2021"
   ],
   [
    "39",
    "What makes multi-arm planning harder than grid MAPF, and how do Shaoul et al. speed it up?",
    "Shaoul et al. 2024"
   ],
   [
    "40",
    "How does LSMART measure throughput, and why compare across several seeds?",
    "<a href=\"https://smart-mapf.github.io/lifelong-smart/index.html\" target=\"_blank\" rel=\"noopener\">LSMART page</a>"
   ]
  ]
 },
 "answers": {
  "1": "Vertex: two agents in the same vertex at the same time. Edge: two agents traverse the same edge in the same direction at the same time. Swapping: two agents traverse the same edge in opposite directions at the same time. Following: an agent moves into a vertex that another agent left in the same step. Classical MAPF usually forbids vertex and swapping conflicts and allows following.",
  "2": "Sum-of-costs adds up every agent's arrival time at its goal (counting until it stops leaving the goal); makespan is the time the last agent arrives. They can disagree: making one agent wait to let others pass may lower one and raise the other, so an optimal solution for one objective need not be optimal for the other.",
  "3": "The joint state space grows exponentially with the number of agents, and the branching factor is the product of every agent's moves: on a 4-connected grid with waiting, 5 to the power k for k agents.",
  "4": "OD moves one agent at a time, so each node has about 5 children instead of 5 to the power k, and the heuristic can prune intermediate nodes early. ID plans agents alone, merges only groups whose paths conflict, and replans those groups jointly, so the cost is exponential in the largest group rather than in all agents. Both keep optimality.",
  "5": "It finds one conflict and branches into two child nodes, each forbidding one agent from the conflicting move, so no optimal solution is cut from both branches.",
  "6": "A conflict is cardinal when replanning either agent around it raises that agent's cost, so both children have a higher cost than the parent. Splitting it first raises the constraint tree's lower bound fastest, which shrinks the search.",
  "7": "Where a few agents conflict many times in a tight area, the constraint tree grows exponentially with the number of conflicts, while joint A* over those few agents stays small. Meta-agent CBS merges agents that conflict often into one meta-agent and plans them jointly.",
  "8": "The low level runs a focal search per agent that prefers paths with fewer conflicts among those within w of the best f-value. The high level runs a focal search over constraint-tree nodes whose cost is within w of the lowest lower bound, preferring nodes with fewer conflicts. The returned solution costs at most w times the optimum.",
  "9": "It expands nodes with fewer conflicts first among those within a factor w of the lowest cost, so the solution can cost up to w times the optimum.",
  "10": "Each agent must avoid every higher-priority agent's whole path. If a high-priority agent's goal sits in a corridor that a lower-priority agent must pass through, the high-priority agent parks there and blocks it, although planning the other agent first would solve the instance.",
  "11": "It searches over partial priority orderings: at each conflict it branches on which of the two agents gets priority, and plans the lower one around the higher one. It is neither complete nor optimal in general, but it scales far better than CBS and usually finds good solutions.",
  "12": "Start from any solution, pick a small group of agents (randomly, around one agent's delays, or around a busy map area), delete their paths, replan them around the others (often with prioritized planning), and keep the change if sum-of-costs falls. Repeating this gives an anytime improvement.",
  "13": "Agents pick next vertices in priority order. If an agent wants a vertex held by a lower-priority agent, that agent inherits the priority and must move first; if it cannot, it reports back and the first agent tries its next choice. Priorities grow while an agent is away from its goal. On graphs where every pair of adjacent vertices lies on a cycle, every agent reaches its goal eventually, but PIBT is not complete for one-shot MAPF.",
  "14": "LaCAM searches over whole configurations (one vertex per agent). Its low level adds constraints lazily, and it uses PIBT to generate the next configuration that obeys them. Because it can revisit configurations with new constraints, it is complete: it finds a solution if one exists.",
  "15": "Single-task robots, single-robot tasks, instantaneous assignment (ST-SR-IA) with independent utilities. The Hungarian method solves it optimally in O(n cubed).",
  "16": "Each round gives one task to the robot with the cheapest bid, without looking ahead. An early cheap pick can leave a later task only to robots that are far away, so the sum of costs can be much higher than the Hungarian solution.",
  "17": "The cheapest assignment by distance can force paths that collide and need long detours; a joint search counts those detours when choosing the assignment.",
  "18": "CBM uses CBS between teams at the high level and min-cost max-flow inside each team at the low level, where agents in a team are interchangeable. It finds makespan-optimal solutions.",
  "19": "A plan that stays valid if each agent is delayed by up to k steps. Two agents have a k-delay conflict when they occupy the same vertex at times less than or equal to k apart; k-robust CBS branches on such conflicts with constraints over that time range.",
  "20": "k-robust plans pay up front: they spread agents out in time and cost more, but stay safe only for delays up to k. ADG execution keeps an ordinary plan and makes robots wait for each other at run time, so it stays safe for delays of any size, at the price of waiting and the need to share progress.",
  "21": "The order in which robots pass through shared cells, so a delayed robot makes the others wait instead of colliding.",
  "22": "Type-1 edges link one robot's consecutive actions. Type-2 edges make a robot's action that enters a location wait for another robot's action that left it earlier in the plan. All edges point forward in plan time, so the graph has no cycles and some action can always run.",
  "23": "Grid moves ignore the robot's dynamics: it cannot turn in place or stop instantly. db-CBS plans with motion primitives in its low-level search and allows small, bounded gaps between primitives, then repairs the joint plan with trajectory optimization, tightening the bound over iterations.",
  "24": "It searches an implicit product of each robot's own roadmap, so it never builds the full composite roadmap. It is asymptotically optimal: with more samples the solution cost converges to the optimum.",
  "25": "Each agent assumes the other will take half the responsibility for avoiding a collision, and picks the velocity closest to its preferred one that stays out of the resulting half-planes, by solving a small linear program. It is local and reactive, so agents can deadlock in narrow corridors or symmetric swaps.",
  "26": "If h(x) is at least 0 in the safe set, choosing controls with dh/dt + alpha(h) at least 0 keeps the set forward invariant. GCBF+ learns h with a graph neural network over the neighbours each agent senses, so one function works for any number of nearby agents.",
  "27": "Each robot plans around the trajectories of higher-priority robots it has heard about and broadcasts its own. When it receives a higher-priority trajectory that conflicts with its plan, it replans. Lower-priority robots react in turn until nobody changes.",
  "28": "Agents are ordered. An agent sends its current value to lower-priority neighbours (ok? messages). An agent that finds no consistent value sends a nogood, a combination of higher agents' values that cannot work, up to a higher-priority agent, which then changes its value.",
  "29": "Every h steps, the planner resolves collisions only within the next w steps (h at most w) and lets paths beyond that overlap. Small w makes each call fast, but robots may plan into traps they only see later, which can cause deadlocks and lower throughput.",
  "30": "Every task location and parking spot can be reached without passing through other endpoints, so robots can park at endpoints without blocking each other. Under that condition the token-passing algorithms are guaranteed to finish every task.",
  "31": "It keeps the paths and changes the order in which robots pass shared locations, choosing the order that cuts total delay, so the plan adapts at run time without a full replan.",
  "32": "Each agent's environment includes the other agents, whose policies change as they learn, so the transition and reward it sees keep shifting.",
  "33": "A joint policy where no agent can gain by changing its own policy alone. Games often have several equilibria with different returns, and independent learners may settle on a poor one or fail to agree on the same one.",
  "34": "Agents learn with access to extra information, such as the global state or other agents' actions, often through a shared critic, but act at run time only on their own observations. It eases learning while keeping execution practical for robots.",
  "35": "VDN writes the joint value as a sum of per-agent values. QMIX allows any mix that is monotonic in each agent's value, using a mixing network conditioned on the state. Both keep the property that each agent's greedy action together forms the greedy joint action, so agents can act on their own values.",
  "36": "Credit assignment with a shared reward: the central critic compares the value of an agent's action with the value averaged over its other actions while the rest stay fixed, so each agent sees how much its own choice mattered.",
  "37": "Agents learn a decentralized policy from a local field of view with reinforcement learning, and part of the time they imitate a centralized planner's solutions. Shaping penalties, such as one for blocking other agents, help them learn to cooperate.",
  "38": "A ranking model that picks which conflict to split, trained to imitate an expensive oracle that tries every conflict. The choice of conflict changes only how fast CBS finishes, not which solutions it can return, so optimality is kept.",
  "39": "Arms move in continuous, high-dimensional joint spaces with expensive collision checks, so each low-level search is costly. The method reuses search effort from earlier, similar searches within the same planning run, so repeated replanning around new constraints is faster.",
  "40": "Throughput is finished tasks per simulated second. Task order, starting positions and run-time delays change with the seed, so a single run can mislead; compare mean and spread over the same seeds for every setting."
 },
 "leadList": [
  "25 days covering setup, Lectures 0–19, a second lab for Lecture 18, multi-arm assembly and a two-day capstone. All papers and videos are public."
 ],
 "leadGroups": [
  {
   "title": "How this course works",
   "items": [
    "Each day follows one lecture of CMU 16-891 (Spring 2026) in CMU’s order. CMU’s slides, recordings and assignments are not public, so every Read, Watch and Build comes from other public sources. Lecture 18 is split over two days because it covers two sessions of the MARL lectures.",
    "Every Read opens in Learn’s PDF reader, where you can annotate it. Lectures that use the same document open it at the right page. Two optional Depth books can’t be hosted: add your own copies under Course PDFs.",
    "Each topic has one core Read and one core Watch, listed first. Anything marked Optional is extra. Watch links the full public lecture or talk; where only part of it is on the topic, the title gives that part’s time range.",
    "Every lecture has a Build using public starter code, libraries or your own solvers from earlier days. Paper discussions and guest lectures are left out because none of them are public."
   ],
   "chips": [
    "25 days",
    "Annotatable PDFs",
    "Capstone"
   ]
  },
  {
   "title": "Known gaps",
   "items": [
    "The IROS 2026 tutorial recording has no chapters. The course links only its LSMART part, which starts at 1:52:15 according to LSMART's own page.",
    "Each long video is watched in full once. Other days that touch the same material only offer an optional pointer back (or ahead) to that part, so Lectures 9, 10, 16 and 19 and Capstone 1 are reading-led. Watch for Lectures 8, 11 and 14 covers only part of the topic, and the multi-arm assembly day has no video.",
    "The capstone was run end to end from the pinned LSMART image on 21 December 2026 (baseline at 100, 200 and 300 robots; planning window, planner call rate, fallback planner and rotation tested at 100 robots). The browser visualizer was opened through the course starter. The Lecture 16 event-based policy was not run.",
    "The setup script passed all its checks from scratch on Ubuntu 24.04, and the course container built and ran on ARM Linux. The script has not been run on a Mac yet."
   ],
   "chips": []
  }
 ],
 "books": {
  "head": [
   "Reference",
   "Assignment"
  ],
  "rows": [
   [
    "Albrecht, Christianos and Schäfer, Multi-Agent Reinforcement Learning (MIT Press 2024)",
    "Chapters 1 to 5 with Lecture 17; chapters 7 to 10 with Lecture 18"
   ],
   [
    "AAAI-22 tutorial on recent advances in MAPF (five slide decks)",
    "Lectures 0 to 4, 8 and 9"
   ],
   [
    "Stern et al., MAPF definitions and benchmarks",
    "Lectures 0 and 1"
   ],
   [
    "Springer Handbook of Robotics, chapter 53 (your copy)",
    "Optional, Lecture 0"
   ],
   [
    "Korsah et al., MRTA taxonomy (your copy)",
    "Optional, Lecture 6"
   ],
   [
    "<a href=\"https://github.com/marl-book/slides\" target=\"_blank\" rel=\"noopener\">Original slides</a> for Multi-Agent Reinforcement Learning by Stefano V. Albrecht, Filippos Christianos and Lukas Schäfer",
    "Lecture 17 and both parts of Lecture 18"
   ]
  ]
 },
 "notes": "Record runtime, cost and success rate for every solver you run; later days compare against them.",
 "migration": {
  "version": "multi-robot-planning-v1",
  "depth": {},
  "problems": {},
  "notes": {},
  "localProblems": {}
 }
};
