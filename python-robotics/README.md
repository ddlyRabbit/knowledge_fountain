# Python for robotics

Three independent hands-on labs, about 2–3 hours each. Each uses the same synthetic rover setting but supplies its own files. No local setup, robotics hardware, ROS installation or GPU is required.

| Day | Build | Tools |
| --- | --- | --- |
| 1 | Validate rover telemetry and export an episode summary | `pathlib`, `csv`, `json`, functions, pandas |
| 2 | Build a tested replay environment and plot one episode | Dataclasses, composition and inheritance, NumPy, Matplotlib, Gymnasium |
| 3 | Fit a tiny steering policy and verify saved weights | PyTorch tensors, `nn.Module`, optimizer steps, test split by episode |

Start at [Python for robotics on Learn](https://learn.societyofmind.co/python-robotics/). On the **web**, choose **Set up my notebooks** while signed in. Learn creates one private Google Drive copy of each Colab starter. Then open the exercise and use **Open my notebook in Colab**. Existing copies are not overwritten; after sync they can also be opened from Android. You can instead open the public starter and choose **File → Save a copy in Drive** in Colab.

The copied notebooks contain the dataset generator. Run the first code cell after any environment setup to create `rover_lab/episodes.csv` and `rover_lab/config.json` in that notebook's Colab runtime. No Drive mount, separate permission, or result from another notebook is required. Colab runtime files do not persist when the runtime resets; download exports separately if wanted. Work in the TODO cells and run the checks below them.

Gymnasium is used for the replay exercise, with a note explaining the older Gym API found in some coursework. PyTorch is used instead of TensorFlow because the robotics learning assignments use PyTorch. Drake is introduced in MIT's own course, not installed for these labs. Pandas is a convenient log-processing tool, not a requirement of every robotics course.

The earlier standard-library CSV example is still in `examples`. Run it with `python3 rover_report.py telemetry.csv` and its tests with `python3 -m unittest -v` from that directory.
