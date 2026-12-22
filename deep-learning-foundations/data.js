window.PLAN = {
 "title": "Deep Learning Foundations",
 "lead": "From neural networks to Transformers, with Andrej Karpathy",
 "days": [
  {
   "n": "dl-day-1",
   "num": 1,
   "theme": "An end-to-end view of large language models",
   "week": 0,
   "label": "Day 1",
   "short": "Day 1",
   "kind": "warmup",
   "concepts": [
    {
     "id": "dl-foundations-1",
     "title": "An end-to-end view of large language models",
     "read": "https://arxiv.org/abs/2203.02155",
     "readTitle": "Optional: InstructGPT (2022)",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: DeepSeek-R1 (2025)",
       "url": "https://arxiv.org/abs/2501.12948"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=7xTGNNLPyMI",
     "watchTitle": "Andrej Karpathy · Deep Dive into LLMs like ChatGPT (3:31:24)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Deep Dive into LLMs like ChatGPT (3:31:24)",
       "url": "https://www.youtube.com/watch?v=7xTGNNLPyMI"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [],
   "done": "<p>Explain how tokenization, pretraining, supervised fine-tuning and reinforcement learning fit together.</p>",
   "slots": {
    "problems": []
   },
   "oldNoteKeys": []
  },
  {
   "n": "dl-day-2",
   "num": 2,
   "theme": "Neural networks and backpropagation",
   "week": 0,
   "label": "Day 2",
   "short": "Day 2",
   "kind": "practice",
   "concepts": [
    {
     "id": "dl-foundations-2",
     "title": "Neural networks and backpropagation",
     "read": "https://karpathy.github.io/neuralnets/",
     "readTitle": "Optional: Karpathy's Hacker's guide to neural networks",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=VMj-3S1tku0",
     "watchTitle": "Andrej Karpathy · Building micrograd (2:25:52)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Building micrograd (2:25:52)",
       "url": "https://www.youtube.com/watch?v=VMj-3S1tku0"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Build a scalar automatic differentiation engine and check gradients against finite differences.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/02a-micrograd-values.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>",
    "<p>Build and train a tiny neural network; inspect accumulated gradients.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/02b-micrograd-networks.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Your derivative checks agree and the tiny MLP learns the examples.</p>",
   "slots": {
    "problems": [
     "02a-micrograd-values",
     "02b-micrograd-networks"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "dl-day-3",
   "num": 3,
   "theme": "Bigram language models and PyTorch tensors",
   "week": 0,
   "label": "Day 3",
   "short": "Day 3",
   "kind": "practice",
   "concepts": [
    {
     "id": "dl-foundations-3",
     "title": "Bigram language models and PyTorch tensors",
     "read": "https://docs.pytorch.org/tutorials/beginner/basics/tensorqs_tutorial.html",
     "readTitle": "Optional: PyTorch tensor fundamentals",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=PaCmpygFfXo",
     "watchTitle": "Andrej Karpathy · Building makemore, part 1 — bigrams (1:57:45)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Building makemore, part 1 — bigrams (1:57:45)",
       "url": "https://www.youtube.com/watch?v=PaCmpygFfXo"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Build count-based and neural bigram models; evaluate held-out likelihood and try a longer context.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/03-makemore-bigrams.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>You can sample from the model and compare held-out negative log likelihood.</p>",
   "slots": {
    "problems": [
     "03-makemore-bigrams"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "dl-day-4",
   "num": 4,
   "theme": "Embeddings and multilayer perceptrons",
   "week": 0,
   "label": "Day 4",
   "short": "Day 4",
   "kind": "practice",
   "concepts": [
    {
     "id": "dl-foundations-4",
     "title": "Embeddings and multilayer perceptrons",
     "read": "https://www.jmlr.org/papers/v3/bengio03a.html",
     "readTitle": "Optional: Bengio et al. 2003 — A Neural Probabilistic Language Model",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=TCH_1BHY58I",
     "watchTitle": "Andrej Karpathy · Building makemore, part 2 — MLP (1:15:40)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Building makemore, part 2 — MLP (1:15:40)",
       "url": "https://www.youtube.com/watch?v=TCH_1BHY58I"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Train an MLP with embeddings, tune dimensions and learning rate using the dev split, and evaluate held-out data.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/04-makemore-mlp.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Separate train, dev and test loss; understand embedding geometry and generalization.</p>",
   "slots": {
    "problems": [
     "04-makemore-mlp"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "dl-day-5",
   "num": 5,
   "theme": "Activations, initialization, gradients and BatchNorm",
   "week": 0,
   "label": "Day 5",
   "short": "Day 5",
   "kind": "practice",
   "concepts": [
    {
     "id": "dl-foundations-5",
     "title": "Activations, initialization, gradients and BatchNorm",
     "read": "https://arxiv.org/abs/1502.01852",
     "readTitle": "Optional: He et al. 2015 — Kaiming initialization",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Ioffe and Szegedy 2015 — Batch Normalization",
       "url": "https://arxiv.org/abs/1502.03167"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=P6sfmUTpUmc",
     "watchTitle": "Andrej Karpathy · Building makemore, part 3 — Activations and Gradients, BatchNorm (1:55:58)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Building makemore, part 3 — Activations and Gradients, BatchNorm (1:55:58)",
       "url": "https://www.youtube.com/watch?v=P6sfmUTpUmc"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Diagnose saturated activations and gradient distributions; experiment with zero initialization and BatchNorm folding.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/05-activations-gradients-batchnorm.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Explain initialization and distinguish training statistics from inference statistics.</p>",
   "slots": {
    "problems": [
     "05-activations-gradients-batchnorm"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "dl-day-6",
   "num": 6,
   "theme": "Manual backpropagation through tensors",
   "week": 1,
   "label": "Day 6",
   "short": "Day 6",
   "kind": "practice",
   "concepts": [
    {
     "id": "dl-foundations-6",
     "title": "Manual backpropagation through tensors",
     "read": "https://karpathy.medium.com/yes-you-should-understand-backprop-e2f06eab496b",
     "readTitle": "Optional: Karpathy — Yes, you should understand backprop",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=q8SA3rM6ckI",
     "watchTitle": "Andrej Karpathy · Building makemore, part 4 — Becoming a Backprop Ninja (1:55:24)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Building makemore, part 4 — Becoming a Backprop Ninja (1:55:24)",
       "url": "https://www.youtube.com/watch?v=q8SA3rM6ckI"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Complete the four manual backward exercises: atomic graph, cross entropy, BatchNorm, and training without autograd.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/06-backprop-ninja.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Match the calculated gradients to PyTorch autograd before training manually.</p>",
   "slots": {
    "problems": [
     "06-backprop-ninja"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "dl-day-7",
   "num": 7,
   "theme": "Hierarchical context and WaveNet-style networks",
   "week": 1,
   "label": "Day 7",
   "short": "Day 7",
   "kind": "practice",
   "concepts": [
    {
     "id": "dl-foundations-7",
     "title": "Hierarchical context and WaveNet-style networks",
     "read": "https://arxiv.org/abs/1609.03499",
     "readTitle": "Optional: van den Oord et al. 2016 — WaveNet",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [],
     "watch": "https://www.youtube.com/watch?v=t3YJ5hKiMQ0",
     "watchTitle": "Andrej Karpathy · Building makemore, part 5 — WaveNet (56:22)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Building makemore, part 5 — WaveNet (56:22)",
       "url": "https://www.youtube.com/watch?v=t3YJ5hKiMQ0"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Build the hierarchical context model; trace tensor shapes and compare its validation loss with an MLP.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/07-wavenet.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Explain the receptive field and how the hierarchy combines neighboring sequence elements.</p>",
   "slots": {
    "problems": [
     "07-wavenet"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "dl-day-8",
   "num": 8,
   "theme": "Self-attention and Transformers from scratch",
   "week": 1,
   "label": "Day 8",
   "short": "Day 8",
   "kind": "practice",
   "concepts": [
    {
     "id": "dl-foundations-8",
     "title": "Self-attention and Transformers from scratch",
     "read": "https://arxiv.org/abs/1706.03762",
     "readTitle": "Optional: Vaswani et al. 2017 — Attention Is All You Need",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Brown et al. 2020 — Language Models are Few-Shot Learners",
       "url": "https://arxiv.org/abs/2005.14165"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=kCc8FmEb1nY",
     "watchTitle": "Andrej Karpathy · Let's build GPT — from scratch (1:56:20)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Let's build GPT — from scratch (1:56:20)",
       "url": "https://www.youtube.com/watch?v=kCc8FmEb1nY"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Implement a character-level GPT, train it and generate text; combine attention heads into a batched implementation.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/08-build-gpt.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Verify causal masking and generate text from your trained Transformer.</p>",
   "slots": {
    "problems": [
     "08-build-gpt"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "dl-day-9",
   "num": 9,
   "theme": "Byte-pair encoding and GPT tokenization",
   "week": 1,
   "label": "Day 9",
   "short": "Day 9",
   "kind": "practice",
   "concepts": [
    {
     "id": "dl-foundations-9",
     "title": "Byte-pair encoding and GPT tokenization",
     "read": "https://github.com/karpathy/minbpe/blob/1acefe89412b20245db5a22d2a02001e547dc602/lecture.md",
     "readTitle": "Optional: Karpathy's tokenizer lecture notes",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Original tokenizer exercises",
       "url": "https://github.com/karpathy/minbpe/blob/1acefe89412b20245db5a22d2a02001e547dc602/exercise.md"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=zduSFxRajkE",
     "watchTitle": "Andrej Karpathy · Let's build the GPT Tokenizer (2:13:35)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Let's build the GPT Tokenizer (2:13:35)",
       "url": "https://www.youtube.com/watch?v=zduSFxRajkE"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Implement a byte-pair tokenizer, add regex boundaries and match GPT-4 token IDs against tiktoken.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/09-tokenizer.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Round-trip Unicode text without corruption and compare token IDs with the reference.</p>",
   "slots": {
    "problems": [
     "09-tokenizer"
    ]
   },
   "oldNoteKeys": []
  },
  {
   "n": "dl-day-10",
   "num": 10,
   "theme": "GPT-2 124M: pretraining, throughput and evaluation",
   "week": 1,
   "label": "Day 10",
   "short": "Day 10",
   "kind": "project",
   "concepts": [
    {
     "id": "dl-foundations-10",
     "title": "GPT-2 124M: pretraining, throughput and evaluation",
     "read": "https://d4mucfpksywv.cloudfront.net/better-language-models/language_models_are_unsupervised_multitask_learners.pdf",
     "readTitle": "Optional: Radford et al. 2019 — Language Models are Unsupervised Multitask Learners",
     "fallback": null,
     "fallbackTitle": null,
     "readOptions": [
      {
       "title": "Optional: Karpathy's build-nanogpt repository",
       "url": "https://github.com/karpathy/build-nanogpt/tree/6104ab1b53920f6e2159749676073ff7d815c1fa"
      }
     ],
     "watch": "https://www.youtube.com/watch?v=l8pRSuU81PU",
     "watchTitle": "Andrej Karpathy · Let's reproduce GPT-2 (124M) (4:01:26)",
     "watchStatus": "curated",
     "watchSteps": [
      {
       "title": "Andrej Karpathy · Let's reproduce GPT-2 (124M) (4:01:26)",
       "url": "https://www.youtube.com/watch?v=l8pRSuU81PU"
      }
     ]
    }
   ],
   "topics": [],
   "videos": [],
   "vk": [],
   "build": "",
   "depth": "",
   "refs": [],
   "problems": [
    "<p>Train the real 124M GPT-2 architecture in a bounded single-GPU run; benchmark throughput, save checkpoints and assess held-out loss. Full-scale training is optional.</p><p><a href=\"https://colab.research.google.com/github/ddlyRabbit/knowledge_fountain/blob/7def552737339717b855380237b792f6208f4557/deep-learning-foundations/notebooks/10-gpt2-capstone.ipynb\" target=\"_blank\" rel=\"noopener\">Open starter in Colab</a></p>"
   ],
   "done": "<p>Report model parameter count, learning curve, validation loss, token throughput and estimated full-run compute; resume a saved checkpoint.</p>",
   "slots": {
    "problems": [
     "10-gpt2-capstone"
    ]
   },
   "oldNoteKeys": []
  }
 ],
 "legacy_start": "",
 "booklist": [
  {
   "id": "instructgpt",
   "title": "Training language models to follow instructions with human feedback",
   "unit": "personal-pdf:https://arxiv.org/abs/2203.02155"
  },
  {
   "id": "deepseek-r1",
   "title": "DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning",
   "unit": "personal-pdf:https://arxiv.org/abs/2501.12948"
  },
  {
   "id": "kaiming-init",
   "title": "Delving Deep into Rectifiers",
   "unit": "personal-pdf:https://arxiv.org/abs/1502.01852"
  },
  {
   "id": "batchnorm",
   "title": "Batch Normalization",
   "unit": "personal-pdf:https://arxiv.org/abs/1502.03167"
  },
  {
   "id": "wavenet",
   "title": "WaveNet: A Generative Model for Raw Audio",
   "unit": "personal-pdf:https://arxiv.org/abs/1609.03499"
  },
  {
   "id": "attention",
   "title": "Attention Is All You Need",
   "unit": "personal-pdf:https://arxiv.org/abs/1706.03762"
  },
  {
   "id": "gpt3",
   "title": "Language Models are Few-Shot Learners",
   "unit": "personal-pdf:https://arxiv.org/abs/2005.14165"
  }
 ],
 "showcase": {
  "head": [
   "Day",
   "Lecture",
   "Skills",
   "Outcome"
  ],
  "rows": [],
  "intro": ""
 },
 "bank": {
  "head": [
   "#",
   "Question",
   "Watch"
  ],
  "rows": [
   [
    "1",
    "How do pretraining and supervised fine-tuning differ?",
    "<a href=\"https://www.youtube.com/watch?v=7xTGNNLPyMI\" target=\"_blank\" rel=\"noopener\">Day 1 lecture</a>"
   ],
   [
    "2",
    "Why must gradients accumulate if a Value is used in more than one branch?",
    "<a href=\"https://www.youtube.com/watch?v=VMj-3S1tku0\" target=\"_blank\" rel=\"noopener\">Day 2 lecture</a>"
   ],
   [
    "3",
    "Why is a held-out likelihood needed for comparing n-gram models?",
    "<a href=\"https://www.youtube.com/watch?v=PaCmpygFfXo\" target=\"_blank\" rel=\"noopener\">Day 3 lecture</a>"
   ],
   [
    "4",
    "Why should you tune hyperparameters using dev loss rather than test loss?",
    "<a href=\"https://www.youtube.com/watch?v=TCH_1BHY58I\" target=\"_blank\" rel=\"noopener\">Day 4 lecture</a>"
   ],
   [
    "5",
    "Why are all-zero weights problematic in a hidden layer?",
    "<a href=\"https://www.youtube.com/watch?v=P6sfmUTpUmc\" target=\"_blank\" rel=\"noopener\">Day 5 lecture</a>"
   ],
   [
    "6",
    "What does the derivative of mean softmax cross-entropy with respect to the logits equal?",
    "<a href=\"https://www.youtube.com/watch?v=q8SA3rM6ckI\" target=\"_blank\" rel=\"noopener\">Day 6 lecture</a>"
   ],
   [
    "7",
    "What is the advantage of a hierarchical context model?",
    "<a href=\"https://www.youtube.com/watch?v=t3YJ5hKiMQ0\" target=\"_blank\" rel=\"noopener\">Day 7 lecture</a>"
   ],
   [
    "8",
    "Why mask future tokens during autoregressive Transformer training?",
    "<a href=\"https://www.youtube.com/watch?v=kCc8FmEb1nY\" target=\"_blank\" rel=\"noopener\">Day 8 lecture</a>"
   ],
   [
    "9",
    "Why must a byte-level tokenizer preserve the underlying UTF-8 byte sequence?",
    "<a href=\"https://www.youtube.com/watch?v=zduSFxRajkE\" target=\"_blank\" rel=\"noopener\">Day 9 lecture</a>"
   ],
   [
    "10",
    "Does increasing gradient accumulation make a single GPU train as quickly as eight GPUs?",
    "<a href=\"https://www.youtube.com/watch?v=l8pRSuU81PU\" target=\"_blank\" rel=\"noopener\">Day 10 lecture</a>"
   ]
  ]
 },
 "answers": {
  "1": "Pretraining learns to predict data tokens; supervised fine-tuning continues training on curated prompt-response examples to shape behavior.",
  "2": "Each computational path contributes its derivative; the chain rule sums those contributions at the shared node.",
  "3": "A model can assign high probability to seen training sequences by memorizing. Held-out likelihood measures its ability to generalize to unseen sequences.",
  "4": "Repeated decisions on test data leak information into the model selection process, biasing the final performance estimate.",
  "5": "Identical hidden units receive identical gradients, and some earlier gradients may be zero. This prevents learning distinct useful features even if the output layer can partially train.",
  "6": "The predicted probability vector minus the one-hot target vector, divided by the batch size.",
  "7": "It combines short neighboring groups into progressively broader representations, allowing shared layers to build a larger receptive field.",
  "8": "Otherwise the representation at a position could use the target or subsequent tokens, causing information leakage and invalid next-token predictions.",
  "9": "To decode losslessly across languages, punctuation and arbitrary Unicode text; token merges must not discard or change bytes.",
  "10": "No. It can match the effective batch size, but a single GPU executes the microbatches sequentially. Distributed GPUs execute batches in parallel."
 },
 "leadList": [
  "Ten days: one overview, eight original Zero to Hero lectures, and a GPT-2 124M capstone."
 ],
 "leadGroups": [
  {
   "title": "How the course works",
   "items": [
    "Watch each full lecture and follow along in Colab. Optional Read references point to original papers and companion material.",
    "On Learn web, sign in and select Set up my notebooks to copy the ten notebooks to your private Google Drive. Open your own copy on web or Android after sync. The introductory day needs no notebook.",
    "Days 2–7 and 9 work on CPU. A GPU helps on Day 8 and is required for the Day 10 capstone. The default GPT-2 run is bounded; reproducing the full training result is optional and depends on compute."
   ],
   "chips": [
    "10 days",
    "10 Colab notebooks",
    "GPT-2 124M"
   ]
  },
  {
   "title": "Credits",
   "items": [
    "Instructor: Andrej Karpathy. Original <a href=\"https://karpathy.ai/zero-to-hero.html\" target=\"_blank\" rel=\"noopener\">Neural Networks: Zero to Hero</a> course and <a href=\"https://github.com/karpathy/nn-zero-to-hero\" target=\"_blank\" rel=\"noopener\">official notebooks</a>; videos remain on the author's channel.",
    "Notebook adaptations retain upstream MIT licensing and source attribution. Unofficial study organization by Society of Mind."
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
    "<a href=\"https://karpathy.ai/zero-to-hero.html\" target=\"_blank\" rel=\"noopener\">Original course syllabus</a>",
    "Days 2–9"
   ],
   [
    "<a href=\"https://github.com/karpathy/build-nanogpt\" target=\"_blank\" rel=\"noopener\">GPT-2 reproduction code</a>",
    "Day 10"
   ]
  ]
 },
 "notes": "Use the private notebooks to work along with the lecture and record your experimental results. Optional papers are linked to original sources.",
 "migration": {
  "version": "dl-foundations-v1",
  "depth": {},
  "problems": {},
  "notes": {},
  "localProblems": {}
 }
};
