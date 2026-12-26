# Python for robotics

[Open the five-day course on Learn](https://learn.societyofmind.co/python-robotics/). Each lab takes about 2–3 hours in a fresh Colab CPU session. Start on any day. Every notebook creates its own inputs, and the exercises within it build on each other.

| Day | Exercises | Practice | Check your result |
| --- | ---: | --- | --- |
| 1 | 10 | Files, exceptions, dataclasses, grouping and pandas | Compare Python and pandas summaries of 240 readings. |
| 2 | 10 | NumPy broadcasting, masks, reductions and indexing | Fit a sampled batch and verify the full set of predictions. |
| 3 | 10 | Gymnasium loops and trajectory arrays | Compare action-dependent transitions with recorded playback. |
| 4 | 11 | PyTorch minibatches, devices and checkpoints | Beat the baselines and reload both models on CPU. |
| 5 | 10 | Distributions, gradients, scripts, arguments and TensorBoard | Reproduce two runs and inspect the effect of changing the seed. |

On Learn web, sign in and select **Set up my notebooks**. Learn creates private Google Drive copies. On web or Android after sync, select **Open my notebook in Colab** under Problems. The expanded labs have distinct filenames, so existing three-lab copies remain in Drive. Run setup again to create the five new copies. You can also open a public starter and use **File → Save a copy in Drive**.

The *Think Python* readings open the 2nd edition PDF at the right chapter, in the annotation reader. Learn fetches Allen B. Downey's original (CC BY-NC 3.0) from Green Tea Press for the signed-in learner and checks it against `paper-sources.json`; if the publisher replaces the file, update that pin. The 3rd edition is free only as web pages.

Keep the Hands-on lab reading open as you work. Run setup, edit each TODO and run its check before continuing. Some cells intentionally contain incorrect code. Predict the failure before fixing it. Download generated files you want to keep before Colab resets the runtime.

The original standard-library CSV example remains in `examples`. Run `python3 rover_report.py telemetry.csv` and `python3 -m unittest -v` from that directory.
