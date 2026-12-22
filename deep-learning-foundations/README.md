# Deep Learning Foundations

An organized study path for Andrej Karpathy's [Neural Networks: Zero to Hero](https://karpathy.ai/zero-to-hero.html), with a big-picture introduction on Day 1, the eight original lectures on Days 2–9, and the GPT-2 capstone on Day 10. This is an unofficial Learn adaptation.

- [Official course notebooks and syllabus](https://github.com/karpathy/nn-zero-to-hero/tree/73c3fcc741f0ec104ca850b1fb0df90e7e8d4cde) (MIT).
- [Makemore](https://github.com/karpathy/makemore/tree/988aa59e4d8fefa526d06f3b453ad116258398d4) (MIT; original names dataset).
- [GPT lecture code](https://github.com/karpathy/ng-video-lecture/tree/52201428ed7b46804849dea0b3ccf0de9df1a5c3) (README declares MIT).
- [MinBPE lecture and exercises](https://github.com/karpathy/minbpe/tree/1acefe89412b20245db5a22d2a02001e547dc602) (MIT).
- [GPT-2 capstone source](https://github.com/karpathy/build-nanogpt/tree/6104ab1b53920f6e2159749676073ff7d815c1fa) (README declares MIT).

Copyright and license notices for upstream code are retained in LICENSE; notebook headers credit specific original sources. Lecture code was adapted into independent Colab workspaces (runtime setup, cleared saved outputs, bounded default runs and exercises). Day 6 has starter cells without the manual derivative answers. Day 9 contains the tokenizer exercise starter. Day 10 is a single-GPU adaptation and not a claim of reproducing the full benchmark.

## Getting started

Sign in to Learn on web, open the full plan, and choose **Set up my notebooks**. The existing Google Drive workflow creates one private copy of each notebook; re-running it finds existing copies instead of overwriting work. Open your notebook from the exercise row on web or Android (after setup/sync). No changes to OAuth or app UI are required. Select a CPU runtime for Days 2–7 and 9. For 8 and 10, a GPU makes training faster; Day 10 requires one. No GPU purchase is triggered by Learn.

Each original lecture has one row on the corresponding day. The practice notebooks contain the original lecture code or a starter, with explicit prompts and expected checks. Day 2 has two notebooks covering the two halves of micrograd. Day 10 is the capstone; the full-scale run is optional. It implements the 124M-parameter GPT-2 architecture with a bounded pretraining demonstration and a Drive checkpoint option, not a full-size benchmark result. To run the full experiment, follow the official sharded loader/script and budget time based on measured throughput.

Keep existing course layouts and account progress untouched. The notebook test checks the source structure, stable IDs, links and account-copy discovery; real Google OAuth consent and GPU execution must be verified in Colab before claiming end-to-end hardware validation.

### Annotatable paper readings

The seven arXiv papers use pinned version URLs, byte counts, page counts and SHA-256 in `paper-sources.json`. The `personal-pdf:` book unit maps the existing Read URL to that paper. On a signed-in learner's first open, the Worker requests the exact original source on their behalf, verifies it and returns a private no-store PDF response; the normal reader caches the copy and synchronizes ink separately. No papers are committed to Git or mirrored in shared storage because the listed arXiv versions have the arXiv non-exclusive distribution license rather than a general redistribution license. Existing notebook identities, course URL and progress key remain unchanged. Older app builds retain their previous external links; the updated reader opens the annotated copy directly.
