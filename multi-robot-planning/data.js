window.PLAN = {
 "title": "Multi-robot planning and coordination",
 "lead": "Follow the lecture order of CMU 16-891 (Spring 2026) with public videos, papers and code: MAPF, task allocation, robust execution, robot dynamics, decentralized planning, lifelong planning and multi-agent learning.",
 "days": [
  {
   "n": "mrp-l00",
   "num": 1,
   "theme": "Overview: coordinating robot teams",
   "week": 0,
   "label": "Lecture 0",
   "short": "Lecture 0",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l00-mapf-problem",
     "title": "The multi-agent path finding problem",
     "read": "https://arxiv.org/abs/1906.08291",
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
       "title": "Thomas Nobes: Classical MAPF Defined",
       "url": "https://www.youtube.com/watch?v=Ror724rtsUA"
      }
     ]
    },
    {
     "id": "mrp-l00-why-fleets",
     "title": "Why real fleets need MAPF",
     "read": "https://mapf.info/index.php/Tutorial/Start",
     "readTitle": "AAAI-22 tutorial on recent advances in MAPF: MAPF overview slides",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=96s",
     "watchTitle": "Keisuke Okumura: Upgrading MAPF for the Real World — motivation and the feedback loop",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: Upgrading MAPF for the Real World — motivation and the feedback loop",
       "url": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=96s",
       "start": 96,
       "end": 684,
       "range": "1:36–11:24"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Download one map and its scenario file from the <a href=\"https://movingai.com/benchmarks/mapf.html\" target=\"_blank\" rel=\"noopener\">MovingAI MAPF benchmarks</a>. Write a loader that prints the grid size, the number of free cells and the first ten start and goal pairs, then draws the map with those starts and goals marked.</p>",
   "depth": "<p>Optional: the chapter Multiple Mobile Robot Systems in the Springer Handbook of Robotics (2016), if you have access.</p>",
   "refs": [],
   "problems": [],
   "done": "<p>You can state the classical MAPF problem, the vertex and edge conflicts it forbids, and the difference between sum-of-costs and makespan. Your loader reads a benchmark scenario and draws it.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l01",
   "num": 2,
   "theme": "MAPF: A*-based optimal methods",
   "week": 0,
   "label": "Lecture 1",
   "short": "Lecture 1",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l01-joint-astar",
     "title": "A* in the joint state space",
     "read": "https://mapf.info/index.php/Tutorial/Start",
     "readTitle": "AAAI-22 MAPF tutorial: planning slides",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Stern et al., MAPF definitions and benchmarks",
       "url": "https://arxiv.org/abs/1906.08291"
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
     "read": "https://mapf.info/index.php/Tutorial/Start",
     "readTitle": "AAAI-22 MAPF tutorial: planning slides",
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
       "title": "Thomas Nobes: Independence Detection (ID)",
       "url": "https://www.youtube.com/watch?v=WTjYnPOsxVE"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Start the <a href=\"https://idm-lab.org/project-p/project-content.html\" target=\"_blank\" rel=\"noopener\">MAPF class project</a> by Hönig, Li and Koenig (Python 3 starter code with gaps to fill). Implement space-time A* for one agent with vertex and edge constraints, about 2 hours in the handout.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>Your space-time A* finds the shortest path for one agent that avoids every given constraint, including waiting in place when it must.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l02",
   "num": 3,
   "theme": "MAPF: conflict-based search",
   "week": 0,
   "label": "Lecture 2",
   "short": "Lecture 2",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l02-cbs",
     "title": "Conflict-based search",
     "read": "https://people.engr.tamu.edu/guni/pistar/Papers/CBS-AIJ15.pdf",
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
       "title": "Keisuke Okumura: quick summary of A*, (E)CBS, PP and LNS2",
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
     "read": "https://people.engr.tamu.edu/guni/pistar/Papers/CBS-AIJ15.pdf",
     "readTitle": "Sharon et al., CBS (Artificial Intelligence, 2015)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "AAAI-22 MAPF tutorial slides",
       "url": "https://mapf.info/index.php/Tutorial/Start"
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
   "build": "<p>Continue the <a href=\"https://idm-lab.org/project-p/project-content.html\" target=\"_blank\" rel=\"noopener\">MAPF class project</a>: implement prioritized planning, then conflict-based search on top of your space-time A*. Test both on the provided instances and on one MovingAI map.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>CBS returns optimal sum-of-costs solutions on the small instances, and you can show an instance where prioritized planning fails but CBS succeeds.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l03",
   "num": 4,
   "theme": "MAPF: bounded-suboptimal methods",
   "week": 0,
   "label": "Lecture 3",
   "short": "Lecture 3",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l03-ecbs",
     "title": "Focal search and ECBS",
     "read": "https://ojs.aaai.org/index.php/SOCS/article/view/18315",
     "readTitle": "Barer et al., Suboptimal variants of CBS (SoCS 2014)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=p6SMDfbIzMQ",
     "watchTitle": "Thomas Nobes: Focal Search (prioritize a secondary objective)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Thomas Nobes: Focal Search (prioritize a secondary objective)",
       "url": "https://www.youtube.com/watch?v=p6SMDfbIzMQ"
      },
      {
       "title": "Thomas Nobes: Enhanced Conflict Based Search (ECBS)",
       "url": "https://www.youtube.com/watch?v=3duIGoZPuL8"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Turn your CBS into ECBS with a focal list ordered by the number of conflicts. Run it with suboptimality bounds 1.0, 1.2 and 1.5 and record runtime and cost. Compare with the ECBS in <a href=\"https://github.com/whoenig/libMultiRobotPlanning\" target=\"_blank\" rel=\"noopener\">libMultiRobotPlanning</a> (C++, MIT) on its benchmark files.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can show the runtime and cost trade-off as the bound grows, and every ECBS solution stays within its bound of the optimal cost.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l04",
   "num": 5,
   "theme": "MAPF: unbounded search-based methods",
   "week": 0,
   "label": "Lecture 4",
   "short": "Lecture 4",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l04-pp-pbs",
     "title": "Prioritized planning and priority-based search",
     "read": "https://arxiv.org/abs/1812.06356",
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
     "read": "https://mapf.info/index.php/Tutorial/Start",
     "readTitle": "AAAI-22 MAPF tutorial: scalability slides (LNS)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=1868s",
     "watchTitle": "Keisuke Okumura: improving solution quality, LNS and congestion",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: improving solution quality, LNS and congestion",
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
   "build": "<p>Run prioritized planning with 20 random agent orders on one map and plot the success rate as agents increase. Then add priority-based search (branch on the order of two colliding agents) and compare.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain why a fixed order can fail on a solvable instance, and PBS solves instances that your random-order planner misses.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l05",
   "num": 6,
   "theme": "MAPF: extremely scalable methods",
   "week": 0,
   "label": "Lecture 5",
   "short": "Lecture 5",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l05-pibt-lacam",
     "title": "PIBT and LaCAM",
     "read": "https://arxiv.org/abs/1901.11282",
     "readTitle": "Okumura et al., Priority inheritance with backtracking (PIBT)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Okumura, LaCAM: search-based algorithm for quick MAPF",
       "url": "https://arxiv.org/abs/2211.13432"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=1190s",
     "watchTitle": "Keisuke Okumura: ultra-lightweight methods, PIBT and LaCAM",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: ultra-lightweight methods, PIBT and LaCAM",
       "url": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=1190s",
       "start": 1190,
       "end": 1868,
       "range": "19:50–31:08"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Build <a href=\"https://github.com/Kei18/lacam3\" target=\"_blank\" rel=\"noopener\">LaCAM3</a> (C++17, MIT; it ships MovingAI maps and scenarios) and run it on random-32-32-10 with 100, 300 and 1,000 agents. Compare runtime and sum-of-costs with your CBS and ECBS on the largest instance each can solve.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You have a table of agents against runtime and cost for CBS, ECBS and LaCAM, and you can say where each one stops scaling.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l06",
   "num": 7,
   "theme": "Task planning: multi-robot task allocation",
   "week": 1,
   "label": "Lecture 6",
   "short": "Lecture 6",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l06-mrta",
     "title": "Multi-robot task allocation",
     "read": "https://www.ri.cmu.edu/publications/a-comprehensive-taxonomy-for-multi-robot-task-allocation",
     "readTitle": "Korsah, Stentz and Dias, A comprehensive taxonomy for multi-robot task allocation (IJRR 2013)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=pWPZfmqcJA4",
     "watchTitle": "Amanda Prorok, Cambridge Mobile Robot Systems, Lecture 8: Multi-Robot Assignment Methods",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Amanda Prorok, Cambridge Mobile Robot Systems, Lecture 8: Multi-Robot Assignment Methods",
       "url": "https://www.youtube.com/watch?v=pWPZfmqcJA4"
      }
     ]
    },
    {
     "id": "mrp-l06-learned-allocation",
     "title": "Learned scheduling for robot teams",
     "read": "https://www.ri.cmu.edu/publications/a-comprehensive-taxonomy-for-multi-robot-task-allocation",
     "readTitle": "Korsah et al., MRTA taxonomy (IJRR 2013)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=3I_5MXsDgls&t=2414s",
     "watchTitle": "Matthew Gombolay, GNNs for Multi-Robot Teaming (AAMAS 2022): GNN for robot scheduling",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Matthew Gombolay, GNNs for Multi-Robot Teaming (AAMAS 2022): GNN for robot scheduling",
       "url": "https://www.youtube.com/watch?v=3I_5MXsDgls&t=2414s",
       "start": 2414,
       "end": 4300,
       "range": "40:14–1:11:40"
      },
      {
       "title": "Shinkyu Park: Multi-Robot Task Allocation Games in Dynamically Changing Environments",
       "url": "https://www.youtube.com/watch?v=C5Tt8vY-OeY"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Place 8 robots and 8 tasks on a MovingAI map and use your space-time A* distances as costs. Solve the assignment optimally with the Hungarian method (<code>scipy.optimize.linear_sum_assignment</code>), then with a greedy single-item auction. Compare total cost and the worst single trip.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can place a problem in the allocation taxonomy (single- or multi-task robots, instantaneous or time-extended), and you know how far the auction is from optimal on your instances.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l07",
   "num": 8,
   "theme": "Task planning: combined task and path planning",
   "week": 1,
   "label": "Lecture 7",
   "short": "Lecture 7",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l07-tapf",
     "title": "Target assignment and path finding (TAPF)",
     "read": "https://arxiv.org/abs/1612.05693",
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
       "title": "Christian Henkel (IROS 2019): An Optimal Algorithm to Solve the Combined Task Allocation and Path Finding Problem",
       "url": "https://www.youtube.com/watch?v=TyR1LDJwlbA"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Build <a href=\"https://github.com/whoenig/libMultiRobotPlanning\" target=\"_blank\" rel=\"noopener\">libMultiRobotPlanning</a> and run CBS-TA and ECBS-TA on its benchmark files. Compare against your own pipeline from Lecture 6: assign first with the Hungarian method, then plan with CBS. Record when the joint solver finds a cheaper plan.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can show at least one instance where solving assignment and paths together beats assigning first.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l08",
   "num": 9,
   "theme": "Planning under uncertainty: robust MAPF",
   "week": 2,
   "label": "Lecture 8",
   "short": "Lecture 8",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l08-robust-mapf",
     "title": "Plans that tolerate delays",
     "read": "https://arxiv.org/abs/2005.13187",
     "readTitle": "Okumura et al., Time-independent planning for multiple moving agents (AAAI 2021)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Okumura et al., Offline time-independent multi-agent path planning (IJCAI 2022)",
       "url": "https://arxiv.org/abs/2105.07132"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=-p59f3epO1M",
     "watchTitle": "Keisuke Okumura: Offline Time-Independent Multiagent Path Planning (demo)",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: Offline Time-Independent Multiagent Path Planning (demo)",
       "url": "https://www.youtube.com/watch?v=-p59f3epO1M"
      },
      {
       "title": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the robust-execution session",
       "url": "https://www.youtube.com/watch?v=EkfmFfDh9N0"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Extend your CBS to k-robust CBS: two agents conflict if one enters a cell within k steps of the other. Run k = 0, 1, 2 and record the extra cost, then simulate random one-step delays and count collisions for each k.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can show that collisions under delays fall as k grows, and what that robustness costs in plan length.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l09",
   "num": 10,
   "theme": "Planning under uncertainty: robust execution",
   "week": 2,
   "label": "Lecture 9",
   "short": "Lecture 9",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l09-adg",
     "title": "Executing plans with action dependency graphs",
     "read": "https://act.usc.edu/publications/Hoenig_RAL2019.pdf",
     "readTitle": "Hönig et al., Persistent and robust execution of MAPF schedules in warehouses (RA-L 2019)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "AAAI-22 MAPF tutorial: execution slides",
       "url": "https://mapf.info/index.php/Tutorial/Start"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=EkfmFfDh9N0",
     "watchTitle": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the robust-execution session",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the robust-execution session",
       "url": "https://www.youtube.com/watch?v=EkfmFfDh9N0"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Run <a href=\"https://smart-mapf.github.io/lifelong-smart/index.html\" target=\"_blank\" rel=\"noopener\">LSMART</a> (MIT; Docker image with a browser visualizer, see the <a href=\"https://github.com/smart-mapf/lifelong-smart\" target=\"_blank\" rel=\"noopener\">repository</a>) on a warehouse map. Turn on execution delays and compare plan execution with and without the action dependency graph.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain how the action dependency graph keeps the passing order safe when robots run late, and you have LSMART runs that show it.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l10",
   "num": 11,
   "theme": "Planning with robot dynamics: MAPF-based methods",
   "week": 2,
   "label": "Lecture 10",
   "short": "Lecture 10",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l10-kinodynamic-mapf",
     "title": "Kinodynamic MAPF with motion primitives",
     "read": "https://arxiv.org/abs/2309.16445",
     "readTitle": "Moldagalieva et al., db-CBS: discontinuity-bounded CBS for multi-robot kinodynamic planning (ICRA 2024)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=3170s",
     "watchTitle": "Keisuke Okumura: multi-robot planning and control (LF, db-LaCAM)",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: multi-robot planning and control (LF, db-LaCAM)",
       "url": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=3170s",
       "start": 3170,
       "end": 3766,
       "range": "52:50–1:02:46"
      },
      {
       "title": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the MAPF with robot dynamics session",
       "url": "https://www.youtube.com/watch?v=EkfmFfDh9N0"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Optional, heavy setup: build <a href=\"https://github.com/IMRCLab/db-CBS\" target=\"_blank\" rel=\"noopener\">db-CBS</a> (C++, MIT, tested on Ubuntu 22.04; needs its submodules and downloaded motion primitives) and run its benchmark script. If the setup is too much, write a short comparison of grid MAPF plans against the kinodynamic plans in the paper's figures.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain why a grid plan is not directly executable by a car-like or drone robot, and what db-CBS changes in CBS to fix that.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l11",
   "num": 12,
   "theme": "Planning with robot dynamics: sampling-based methods",
   "week": 2,
   "label": "Lecture 11",
   "short": "Lecture 11",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l11-sampling-mrmp",
     "title": "Sampling-based multi-robot motion planning",
     "read": "https://jair.org/index.php/jair/article/view/11244",
     "readTitle": "Le and Plaku, Cooperative, dynamics-based and abstraction-guided multi-robot motion planning (JAIR)",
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
       "title": "PRACSYS: Scalable Asymptotically Optimal Multi-Robot Motion Planning (dRRT*) demo",
       "url": "https://www.youtube.com/watch?v=X5xGgv_TJFM"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>No ready public exercise covers this lecture yet. Use Read for this topic, and spend the time on the previous Build or the capstone.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can contrast composite-space sampling (dRRT*) with decoupled search over sampled roadmaps, and say when each scales.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l12",
   "num": 13,
   "theme": "Decentralized planning: no and global communication",
   "week": 3,
   "label": "Lecture 12",
   "short": "Lecture 12",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l12-orca",
     "title": "Reciprocal collision avoidance (ORCA)",
     "read": "https://gamma.cs.unc.edu/ORCA/",
     "readTitle": "van den Berg et al., Optimal reciprocal collision avoidance (ORCA project page)",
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
     "title": "Reactive teams and shard systems",
     "read": "https://ojs.aaai.org/index.php/AAAI/article/view/21170/20919",
     "readTitle": "Leet et al., Shard systems: scalable, robust and persistent MAPF (AAAI 2022)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=abVLo_yTJ8s",
     "watchTitle": "Amanda Prorok, Cambridge Mobile Robot Systems, Lecture 7: Multi-Robot Systems and Collective Motion",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Amanda Prorok, Cambridge Mobile Robot Systems, Lecture 7: Multi-Robot Systems and Collective Motion",
       "url": "https://www.youtube.com/watch?v=abVLo_yTJ8s"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Build <a href=\"https://github.com/snape/RVO2\" target=\"_blank\" rel=\"noopener\">RVO2</a> (C++, Apache 2.0) and run its examples. Then set up a narrow-corridor swap with 10 agents, count deadlocks and compare with your CBS plan on the same layout. A lighter Python option: <code>pip install vmas</code> and run its navigation scenario.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can show where purely reactive avoidance deadlocks and where a centralized plan does not.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l13",
   "num": 14,
   "theme": "Decentralized planning: local communication",
   "week": 3,
   "label": "Lecture 13",
   "short": "Lecture 13",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l13-gcbf",
     "title": "Graph control barrier functions",
     "read": "https://arxiv.org/abs/2401.14554",
     "readTitle": "Zhang et al., GCBF+: neural graph control barrier functions for distributed safe multi-agent control (T-RO 2025)",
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
       "title": "Chuchu Fan (GRaDS Lab, longer version of the same talk)",
       "url": "https://www.youtube.com/watch?v=r-foAvYM9Bo"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Install <a href=\"https://github.com/MIT-REALM/gcbfplus\" target=\"_blank\" rel=\"noopener\">GCBF+</a> (JAX, MIT, pretrained models included). Test the pretrained DoubleIntegrator model with 8, 16 and 32 agents and record the safety and goal-reaching rates. Compare with its decentralized CBF-QP baseline.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain what a control barrier function guarantees, and you have safety rates for GCBF+ and the baseline as agents increase.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l14",
   "num": 15,
   "theme": "Decentralized planning: distributed PP and distributed CSP",
   "week": 3,
   "label": "Lecture 14",
   "short": "Lecture 14",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l14-distributed",
     "title": "Distributed planning and constraint satisfaction",
     "read": "https://arxiv.org/abs/2203.11618",
     "readTitle": "Patwardhan et al., Distributing collaborative multi-robot planning with Gaussian belief propagation (RA-L 2023)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=j28zE3kPiNY",
     "watchTitle": "José Vidal: Asynchronous Backtracking Algorithm",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "José Vidal: Asynchronous Backtracking Algorithm",
       "url": "https://www.youtube.com/watch?v=j28zE3kPiNY"
      },
      {
       "title": "Thomas Nobes: Prioritised Planning (the centralized version that distributed PP splits up)",
       "url": "https://www.youtube.com/watch?v=9XIPCn4CzOA"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>No ready public exercise covers this lecture yet. Use Read for this topic, and spend the time on the previous Build or the capstone.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain how agents in asynchronous backtracking settle values by passing messages, and how distributed prioritized planning splits PP across robots.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l15",
   "num": 16,
   "theme": "Lifelong and online planning: task and path planning",
   "week": 4,
   "label": "Lecture 15",
   "short": "Lecture 15",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l15-lifelong",
     "title": "Lifelong MAPF and pickup-and-delivery",
     "read": "https://arxiv.org/abs/2005.07371",
     "readTitle": "Li et al., Lifelong MAPF in large-scale warehouses (AAAI 2021)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Ma et al., Lifelong MAPF for online pickup and delivery tasks (AAMAS 2017)",
       "url": "https://arxiv.org/abs/1705.10868"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=EkfmFfDh9N0",
     "watchTitle": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the LSMART hands-on session",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the LSMART hands-on session",
       "url": "https://www.youtube.com/watch?v=EkfmFfDh9N0"
      },
      {
       "title": "Hang Ma: Target Assignment and Path Planning for Teams of Agents (pickup and delivery part)",
       "url": "https://www.youtube.com/watch?v=wwY_7PyL2IY"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Run <a href=\"https://smart-mapf.github.io/lifelong-smart/index.html\" target=\"_blank\" rel=\"noopener\">LSMART</a> on a warehouse map with 150 robots and compare two planning-window settings, as in the IROS hands-on. Then build the <a href=\"https://github.com/MAPF-Competition/Start-Kit\" target=\"_blank\" rel=\"noopener\">League of Robot Runners start kit</a> (C++ with a Python interface, MIT; runs locally, and only submitting needs a sign-in) and run its default planner.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain the rolling-horizon idea, and you have throughput numbers for two planning windows.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l16",
   "num": 17,
   "theme": "Lifelong and online planning: interleaving planning and execution",
   "week": 4,
   "label": "Lecture 16",
   "short": "Lecture 16",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l16-interleave",
     "title": "Replanning while robots move",
     "read": "https://arxiv.org/abs/2403.18145",
     "readTitle": "Feng et al., A real-time rescheduling algorithm for multi-robot plan execution (ICAPS 2024)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=439s",
     "watchTitle": "Keisuke Okumura: the feedback control loop between planner and robots",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: the feedback control loop between planner and robots",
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
   "build": "<p>In LSMART, inject delays and compare replanning every step against replanning at fixed windows. Record throughput and planner time per step.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can say when replanning often pays off and when the planner's time becomes the bottleneck.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l17",
   "num": 18,
   "theme": "Learning: multi-agent reinforcement learning",
   "week": 5,
   "label": "Lecture 17",
   "short": "Lecture 17",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l17-marl",
     "title": "Multi-agent RL foundations",
     "read": "https://marl-book.com/",
     "readTitle": "Albrecht, Christianos and Schäfer, Multi-Agent Reinforcement Learning (MIT Press 2024, free PDF)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=qgb0gyrpiGk",
     "watchTitle": "MATLAB Tech Talks: Introduction to Multi-Agent Reinforcement Learning",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "MATLAB Tech Talks: Introduction to Multi-Agent Reinforcement Learning",
       "url": "https://www.youtube.com/watch?v=qgb0gyrpiGk"
      },
      {
       "title": "Stefano Albrecht, IIIA-CSIC MARL course, Session 1",
       "url": "https://www.youtube.com/watch?v=QfYx5q0Q75M"
      },
      {
       "title": "Stefano Albrecht, IIIA-CSIC MARL course, Session 2",
       "url": "https://www.youtube.com/watch?v=uYKYb2iqcYY"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>Do the first two days of the <a href=\"https://github.com/marl-book/marl-book-exercises\" target=\"_blank\" rel=\"noopener\">MARL textbook exercises</a> (Python 3.10): independent Q-learning on the Prisoners' Dilemma, then independent A2C against a centralised critic on Level-Based Foraging. For a quick sandbox, <code>pip install pettingzoo</code> also works.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain why independent learners face a non-stationary problem, and your plots show the centralised critic's effect.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l18",
   "num": 19,
   "theme": "Learning: multi-agent RL and imitation learning (continued)",
   "week": 5,
   "label": "Lecture 18",
   "short": "Lecture 18",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l18-deep-marl",
     "title": "Deep MARL and centralized training",
     "read": "https://marl-book.com/",
     "readTitle": "Albrecht et al., Multi-Agent Reinforcement Learning, deep MARL chapters",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=OQmJwBmwBzY",
     "watchTitle": "Christopher Amato: A Short Introduction to Cooperative Multi-Agent RL (2025)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Christopher Amato: A Short Introduction to Cooperative Multi-Agent RL (2025)",
       "url": "https://www.youtube.com/watch?v=OQmJwBmwBzY"
      },
      {
       "title": "Stefano Albrecht, IIIA-CSIC MARL course, Session 3 (which book chapters each session covers is not confirmed)",
       "url": "https://www.youtube.com/watch?v=P1M1wCOxxEk"
      },
      {
       "title": "Stefano Albrecht, IIIA-CSIC MARL course, Session 4",
       "url": "https://www.youtube.com/watch?v=wdJeN8-Upwg"
      }
     ]
    },
    {
     "id": "mrp-l18-primal",
     "title": "Learning MAPF policies from RL and demonstrations",
     "read": "https://arxiv.org/abs/1809.03531",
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
   "build": "<p>Finish the value-decomposition day of the <a href=\"https://github.com/marl-book/marl-book-exercises\" target=\"_blank\" rel=\"noopener\">MARL textbook exercises</a>: IDQN against VDN and QMIX. Then install POGEMA (<code>pip install pogema</code>, needs Python 3.11 or older) and run random agents on a 16 by 16 grid to see the MAPF environment that learned planners train on.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain what VDN and QMIX factor, and how PRIMAL combines RL with imitation of a centralized planner.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l19",
   "num": 20,
   "theme": "Learning: leveraging learning with heuristic search",
   "week": 5,
   "label": "Lecture 19",
   "short": "Lecture 19",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l19-learn-search",
     "title": "Learning to guide MAPF search",
     "read": "https://arxiv.org/abs/2012.06005",
     "readTitle": "Huang et al., Learning to resolve conflicts for MAPF with CBS (AAAI 2021)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=2338s",
     "watchTitle": "Keisuke Okumura: learning and search for MAPF (GNN, LaGAT, HMAGAT)",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: learning and search for MAPF (GNN, LaGAT, HMAGAT)",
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
   "build": "<p>No ready public exercise covers this lecture yet. Use Read for this topic, and spend the time on the previous Build or the capstone.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain where a learned model helps a search-based solver (which conflict to split, which agent goes first) without giving up the search's guarantees.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-l20",
   "num": 21,
   "theme": "Applications: multi-arm assembly",
   "week": 6,
   "label": "Applications",
   "short": "Applications",
   "kind": "practice",
   "concepts": [
    {
     "id": "mrp-l20-multi-arm",
     "title": "Coordinating several arms in one workspace",
     "read": "https://arxiv.org/abs/2404.00143",
     "readTitle": "Shaoul et al., Accelerating search-based planning for multi-robot manipulation (ICAPS 2024)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=EkfmFfDh9N0",
     "watchTitle": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the applications session on multi-arm manipulation",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the applications session on multi-arm manipulation",
       "url": "https://www.youtube.com/watch?v=EkfmFfDh9N0"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>No ready public exercise covers this lecture yet. Use Read for this topic, and spend the time on the previous Build or the capstone.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You can explain what changes when the agents are arms that share a workspace rather than robots on a grid.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-capstone-1",
   "num": 22,
   "theme": "Capstone: a lifelong warehouse planner",
   "week": 6,
   "label": "Capstone 1",
   "short": "Capstone 1",
   "kind": "project",
   "concepts": [
    {
     "id": "mrp-cap1-start-kit",
     "title": "The League of Robot Runners setting",
     "read": "https://github.com/MAPF-Competition/Start-Kit",
     "readTitle": "League of Robot Runners start kit (README)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=EkfmFfDh9N0",
     "watchTitle": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the warehouse applications and LSMART sessions",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "IROS 2026 tutorial, full recording (2:03:38). It has no chapters, and which live sessions it kept is not confirmed: skim for the warehouse applications and LSMART sessions",
       "url": "https://www.youtube.com/watch?v=EkfmFfDh9N0"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "<p>In the <a href=\"https://github.com/MAPF-Competition/Start-Kit\" target=\"_blank\" rel=\"noopener\">League of Robot Runners start kit</a>, replace the default planner with your own fast planner (PIBT or a LaCAM-style search) and add task assignment. Score it on the competition maps and keep a log of throughput per map.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>Your planner runs every provided map without collisions, and you have throughput numbers against the default planner.</p>",
   "slots": {},
   "oldNoteKeys": []
  },
  {
   "n": "mrp-capstone-2",
   "num": 23,
   "theme": "Capstone: execution, learning and write-up",
   "week": 6,
   "label": "Capstone 2",
   "short": "Capstone 2",
   "kind": "project",
   "concepts": [
    {
     "id": "mrp-cap2-lsmart",
     "title": "Executing and improving the fleet",
     "read": "https://smart-mapf.github.io/lifelong-smart/index.html",
     "readTitle": "LSMART documentation",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=XeZTyUS8ZF0&t=2338s",
     "watchTitle": "Keisuke Okumura: learning and search for MAPF",
     "watchStatus": "partial",
     "watchSteps": [
      {
       "title": "Keisuke Okumura: learning and search for MAPF",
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
   "build": "<p>Run your plans in <a href=\"https://smart-mapf.github.io/lifelong-smart/index.html\" target=\"_blank\" rel=\"noopener\">LSMART</a> with delays and action-dependency-graph execution, and measure throughput against the planning window. Add one learned part, such as guidance trained on POGEMA data, and test whether it raises throughput. Write it up as a short paper with your results.</p>",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>You have a short paper with a throughput table, one learned component and an honest comparison with the planner from Capstone 1.</p>",
   "slots": {},
   "oldNoteKeys": []
  }
 ],
 "legacy_start": "",
 "booklist": [],
 "showcase": {
  "head": [
   "Day",
   "Module",
   "Build",
   "Outcome"
  ],
  "rows": [
   [
    22,
    "Lifelong fleet planner",
    "Fast planner and task assignment in the Robot Runners start kit",
    "Throughput on the competition maps"
   ],
   [
    23,
    "Execution, learning and write-up",
    "LSMART execution with delays, one learned part",
    "A short paper with results"
   ]
  ],
  "intro": "Build a lifelong warehouse fleet planner end to end over 6 to 8 weeks with public code. It covers Lectures 1 to 9, 15, 16 and 19."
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
    "Why does joint-space A* stop scaling past a few agents?",
    "<a href=\"https://mapf.info/index.php/Tutorial/Start\" target=\"_blank\" rel=\"noopener\">AAAI-22 MAPF tutorial</a>"
   ],
   [
    "2",
    "What does CBS branch on, and why does that keep it optimal?",
    "<a href=\"https://people.engr.tamu.edu/guni/pistar/Papers/CBS-AIJ15.pdf\" target=\"_blank\" rel=\"noopener\">CBS paper</a>"
   ],
   [
    "3",
    "What does the focal list in ECBS trade away, and what bound does it keep?",
    "<a href=\"https://ojs.aaai.org/index.php/SOCS/article/view/18315\" target=\"_blank\" rel=\"noopener\">ECBS paper</a>"
   ],
   [
    "4",
    "Why can solving assignment and paths together beat assigning first?",
    "<a href=\"https://arxiv.org/abs/1612.05693\" target=\"_blank\" rel=\"noopener\">TAPF paper</a>"
   ],
   [
    "5",
    "What does an action dependency graph protect when robots run late?",
    "<a href=\"https://act.usc.edu/publications/Hoenig_RAL2019.pdf\" target=\"_blank\" rel=\"noopener\">Hönig et al. 2019</a>"
   ],
   [
    "6",
    "Why do independent learners face a non-stationary problem?",
    "<a href=\"https://marl-book.com/\" target=\"_blank\" rel=\"noopener\">MARL textbook</a>"
   ]
  ]
 },
 "answers": {
  "1": "The joint state space grows exponentially with the number of agents, and the branching factor is the product of every agent's moves.",
  "2": "It finds one conflict and branches into two child nodes, each forbidding one agent from the conflicting move, so no optimal solution is cut from both branches.",
  "3": "It expands nodes with fewer conflicts first among those within a factor w of the lowest cost, so the solution can cost up to w times the optimum.",
  "4": "The cheapest assignment by distance can force paths that collide and need long detours; a joint search counts those detours when choosing the assignment.",
  "5": "The order in which robots pass through shared cells, so a delayed robot makes the others wait instead of colliding.",
  "6": "Each agent's environment includes the other agents, whose policies change as they learn, so the transition and reward it sees keep shifting."
 },
 "leadList": [
  "23 days: one per CMU 16-891 lecture (0 to 19), the multi-arm assembly session and two capstone days. Free papers and public videos only."
 ],
 "leadGroups": [
  {
   "title": "How this course works",
   "items": [
    "Each day follows one lecture of CMU 16-891 (Spring 2026) in CMU's order. CMU's slides, recordings and assignments are not public, so every Read, Watch and Build here comes from other public sources.",
    "Read is a free paper or slide deck. Watch is the closest public recording; timed parts start and stop where the video's own chapters say.",
    "Build uses public starter code or libraries. Lectures 11, 14 and 19 and the multi-arm assembly day have no ready exercise.",
    "Paper discussions and guest lectures are left out because none of them are public."
   ],
   "chips": [
    "23 days",
    "Public sources only",
    "Capstone"
   ]
  },
  {
   "title": "Known gaps",
   "items": [
    "The IROS 2026 tutorial recording (2:03:38) has no chapters, and which of the live sessions it kept is not confirmed. Days that use it say so.",
    "Watch for Lectures 8, 11, 14, 16 and 19 covers only part of the topic. Use Read for the rest.",
    "Which book chapters each session of Albrecht's MARL course covers is not confirmed."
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
    "<a href=\"https://marl-book.com/\" target=\"_blank\" rel=\"noopener\">Multi-Agent Reinforcement Learning (free PDF)</a>",
    "Lectures 17 and 18"
   ],
   [
    "<a href=\"https://mapf.info/index.php/Tutorial/Start\" target=\"_blank\" rel=\"noopener\">AAAI-22 MAPF tutorial slides</a>",
    "Lectures 0 to 4, 9"
   ],
   [
    "<a href=\"https://arxiv.org/abs/1906.08291\" target=\"_blank\" rel=\"noopener\">Stern et al., MAPF definitions and benchmarks</a>",
    "Lecture 0"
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
