# Automatic handwriting cleanup

> **Switched off.** Learn hides the control on web, Android and in embedded notebooks, and frees a model downloaded earlier. Text boxes made with it stay and remain editable. Tests turn it on with `window.learnHandwritingCleanup = true`. The rest of this page describes the feature as built.

**Clean handwriting** in the PDF reader is one click. There is no review window, selection or manual transcription. It reads the current page once on this device. Each group of handwriting it can read becomes its own **text box**, placed where that handwriting was and in the same colour. The original strokes are removed.

- **What changes:** sentences, phrases, single words, joined-up writing and words with numbers ("Day 12"). Highlights and underlines stay in place and the text over them still converts.
- **What stays:** equations, bare numbers and symbols, sketches and arrows, writing crossed by a drawn shape, mixed-colour groups, text the lettering cannot render or fit, and anything below the confidence floor.
- **Undo** restores the exact original strokes, with new immutable IDs, as one step. Undo history is per reader session and bounded, like erasing.
- **Edit a text box (web):** choose **Move**, tap the text box, change the text and **Save**. It keeps its position and letter size, and shrinks only if the new wording would not fit on one line. Undo brings back the previous text.
- **Edit a text box (Android):** tap it with a finger, change the text and tap **Save**. The pen still draws over it. The same shared code makes the lettering, so both platforms produce identical text boxes.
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

The rule favours converting: the owner's target is about 99% of the writing converted with about 1% of it wrong.

1. Read the group once. If the mean token probability is at least 0.93, use it.
2. Otherwise read it twice more with a slightly thicker and thinner pen (×1.12, ×0.88) and take the most confident reading.
3. Leave the ink if that reading is below 0.60 (0.75 for one- or two-letter text), or if it does not look like plain writing: lone letters, "#", "=", unbalanced brackets, no real word.
4. Correct the text against the pen marks: drop a full stop nobody wrote, restore one the model missed, and rejoin digits of one number.

The probabilities are heuristics, not calibrated. Some wrong words will be converted; fix them by editing the text box, or use Undo.

## Measured results

Synthetic pen-written notes: full sentences, short phrases, single words, capitals and numbers in five Hershey stroke fonts, about 40% of the script lines joined up. Readings come from the shipped fp32 model in Chromium, replayed through the shipped page planner.

| | Tuning pages | New pages (different sentences and seed) |
|---|---|---|
| Lines | 120 | 120 |
| Lines fully converted | 117 | 118 |
| Characters converted | 99.0% | 98.6% |
| Characters wrong | 1.6% | 0.7% |
| Lines with at least one error | 15 | 13 |
| Readings per group | 1.65 | 1.49 |

In a separate set, none of 30 equations and 36 small sketches was converted; that set was used while writing rule 3, so it is not independent. In the two new-page lines that did not fully convert, the text converted but two small strokes in each were left behind.

This is font-based writing, not real handwriting. Expect more errors on untidy writing.

**fp32 or int8.** On 100 other synthetic lines, with an earlier stricter rule, fp32 read 89 exactly on the first reading and int8 83 (1.5 s against 1.2 s per reading; 246.5 MB against 63.6 MB). fp32 ships.

## Tests

- `tests/trocr-browser.cjs` runs the real pinned fp32 model in Chromium. It checks:
  - consent and cache-only reuse;
  - exact "robot notes";
  - rejection of a diagram, a scribble and a blank image;
  - the one-click page planner: two text boxes replace exactly their strokes, and highlights and underlines are left alone.

  CI downloads and verifies the files (`local-ocr-checks.yml`, job `trocr-model`).
- `tests/web-handwriting.cjs` drives the real reader and sync with a mocked recogniser. It covers one click with no dialog, text boxes, editing, two-device sync, the older-client reply without `text`, undo, export, uncertainty, cancellation and failure.
- `tests/handwriting-cleanup.mjs` unit-tests the wire format, text validation, editing, grouping, punctuation and the acceptance rule.
- The Android `ReaderTest` replaces a native stroke with a text box, edits it by finger tap and undoes both exactly; `TrOCRWebViewTest` downloads, caches and runs the real fp32 model in the emulator's WebView.
- First-use download time and inference speed on real phones still need measuring. In headless Chromium on a 4-core machine, one reading takes about 1.5 s and a group needs about 1.5 readings, so a page with 14 groups takes roughly half a minute.

## Sync format

A text box is an ordinary ink-v2 mark with `tool: "handwriting-cleanup"`, vector lettering in `outlines`, and an optional `text` field: 1–400 characters, no control characters, allowed only on that tool. Clients that understand text boxes request ink with `text=1`. Older Learn builds reject unknown fields, so the Worker removes `text` from their replies. They still see and export the lettering. The marks stay immutable: an edit is a new mark plus a tombstone, the same as undo.
