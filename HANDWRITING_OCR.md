# Automatic handwriting cleanup

**Clean handwriting** in the PDF reader is one click. There is no review window, selection or manual transcription. It reads the current page once on this device. Each confidently recognized group of handwriting becomes its own **text box**, placed where that handwriting was and in the same colour. The original strokes are removed.

- **What changes:** line-shaped English prose that the model reads confidently.
- **What stays:** isolated words, mixed-colour or overlapping groups, straight or large shapes (diagrams, underlines), highlights, equations, text the lettering cannot render, text that does not fit its space, and anything read with low confidence.
- **Undo** restores the exact original strokes, with new immutable IDs, as one step. Undo history is per reader session and bounded, like erasing.
- **Edit a text box (web):** choose **Move**, tap the text box, change the text and **Save**. It keeps its position and letter size, and shrinks only if the new wording would not fit on one line. Undo brings back the previous text.
- OCR is imperfect. Check the result before closing the reader. Cleanup never converts the whole document.

## Platforms

| Platform | Recogniser | Notes |
|---|---|---|
| Web (desktop and mobile browsers) | TrOCR-small handwritten, fp32, in a browser worker | Asks once before downloading the model (about 262 MB). |
| Android | Same TrOCR model in the WebView | Same download prompt. ML Kit Digital Ink stays installed but is not used for automatic cleanup: its default English model returns candidates without confidence scores. |
| iOS | Apple Vision through the native bridge | Used first. An uncertain Vision result leaves the ink unchanged; it never triggers a model download. |

If local recognition is unavailable, cancelled, fails or is uncertain, the page is unchanged.

The embedded Notebooks editor still uses its pinned Pleias recogniser (`local-ocr*.mjs`). Those files are shared byte-for-byte with the Notebooks repository, so they change only when that repository does.

## Model and runtime

- **Model:** [microsoft/trocr-small-handwritten](https://huggingface.co/microsoft/trocr-small-handwritten) (about 62M parameters), using the ONNX export [Xenova/trocr-small-handwritten](https://huggingface.co/Xenova/trocr-small-handwritten) pinned at revision `02bea33ca09a70e2e2d91140a7e6e1a729606a5b`. Files: `encoder_model.onnx` (87.5 MB), `decoder_model_merged.onnx` (159.0 MB, with key/value cache) and `tokenizer.json` (4.5 MB), plus ONNX Runtime Web 1.22.0 WASM (11.2 MB).
- **Licence:** the TrOCR code is MIT. The `trocr-small-handwritten` model card declares no licence, and the model is fine-tuned on IAM, which is distributed for non-commercial research. Review both before commercial distribution. See `vendor/ocr/TROCR-NOTICE.txt`.
- **Integrity:** exact sizes and SHA-256 digests are in `trocr-assets.mjs`. Bytes are verified before caching and again before use. Requests omit credentials and referrers. No model weights ship in the APK or the PWA shell.
- **Isolation:** `trocr-worker.mjs` receives the model buffers and a raster of the selected ink only, never the PDF or account data. Worker network access is disabled. Cancelling terminates the worker; nothing is edited until the whole page has been planned.
- **Decoding:** each line is cropped, stretched to 384 × 384 as TrOCR expects, encoded once, then decoded greedily with the key/value cache (at most 64 tokens).

## Acceptance rule

Each group is rendered three times (pen width ×1, ×1.12 and ×0.88). The text is accepted only if all three readings agree and every reading has:

- mean token probability ≥ 0.95,
- lowest token probability ≥ 0.85,
- lowest top-1 minus top-2 probability margin ≥ 0.70.

These are heuristics, not calibrated probabilities. The page planner then applies its prose, geometry, punctuation and fit checks.

## How the thresholds were chosen and checked

The thresholds were tuned on 240 synthetic pen-written lines: short word sequences in five Hershey stroke fonts with random slant, wobble, jitter and pen width. At these thresholds fp32 accepted 111 of the 240, all exact. All 240 lines informed the choice, so that is a tuning result, not an independent one.

They were then checked on 100 new lines (new words, new random seed) that played no part in tuning. These ran in Chromium through the shipped rendering and acceptance code:

| 100 new lines | fp32 (shipped) | int8 (comparison only) |
|---|---|---|
| First reading exact | 89 | 83 |
| Accepted by the rule | 59 | 41 |
| Wrong among accepted | 0 | 0 |
| Median time per reading | 1.5 s | 1.2 s |
| Encoder + decoder download | 246.5 MB | 63.6 MB |

Both use the thresholds tuned for fp32; int8 was not re-tuned. The page planner's extra checks were not part of this comparison. This is font-based synthetic writing, not real handwriting, so it is not an accuracy guarantee.

## Tests

- `tests/trocr-browser.cjs` runs the real pinned fp32 model in Chromium. It checks:
  - consent and cache-only reuse;
  - exact "robot notes";
  - rejection of a diagram, a scribble and a blank image;
  - the one-click page planner: two text boxes replace exactly their strokes, and highlights and underlines are left alone.

  CI downloads and verifies the files (`local-ocr-checks.yml`, job `trocr-model`).
- `tests/web-handwriting.cjs` drives the real reader and sync with a mocked recogniser. It covers one click with no dialog, text boxes, editing, two-device sync, the older-client reply without `text`, undo, export, uncertainty, cancellation and failure.
- `tests/handwriting-cleanup.mjs` unit-tests the wire format, text validation, editing and the acceptance rule.
- The Android `ReaderTest` draws handwriting-like strokes natively and checks one-click replacement and undo with a mocked recogniser.
- First-use download time and inference speed on real phones still need measuring. In headless Chromium on a 4-core machine, one reading takes about 1.4 s, so three readings take about 4.3 s per group.

## Sync format

A text box is an ordinary ink-v2 mark with `tool: "handwriting-cleanup"`, vector lettering in `outlines`, and an optional `text` field: 1–400 characters, no control characters, allowed only on that tool. Clients that understand text boxes request ink with `text=1`. Older Learn builds reject unknown fields, so the Worker removes `text` from their replies. They still see and export the lettering. The marks stay immutable: an edit is a new mark plus a tombstone, the same as undo.
