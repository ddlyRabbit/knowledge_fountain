# Automatic handwriting cleanup

The PDF reader's **Clean handwriting** button attempts one local OCR pass over the current annotatable page. It is not a manual transcription or a duplicate-copy flow. Confident, line-shaped English prose is replaced in place by fitted Caveat vector lettering, preserving color. Isolated words, mixed-color or overlapping groups, straight/large geometry, highlights, unsupported glyphs, equations, very small/unfit text and low-confidence text are deliberately not changed. OCR is imperfect and does not guarantee correct interpretation of every sketch or handwritten word. Undo immediately restores the exact original strokes (new immutable IDs) as a single group; the undo history, like ordinary reader erasure, is session-local and bounded. Verify the cleanup before closing the reader. No full-document conversion.

An installed Android ML Kit digital ink model is used only when its actual candidate scores indicate a decisive separation. Text models sometimes omit scores; rank alone is **not** confidence. The same browser-local handwriting model can be used on desktop and Android WebView when supported. If private local recognition is unavailable, cancelled, fails, or is uncertain, the original ink remains unchanged.

## Browser recognition

- Model: official [PleIAs/Pleias-OCR](https://huggingface.co/PleIAs/Pleias-OCR) `rec_hw_latin` 8.84M-parameter Latin handwriting specialist, explicit MIT model license and publisher states synthetic-only training.
- ONNX Runtime Web 1.22.0, WASM single thread, MIT.
- Immutable model revision and exact byte lengths and SHA-256 digests in `local-ocr-assets.mjs`. The browser asks before a first download of about 47 MB; downloaded bytes are verified before caching and again before use. Assets are public model binaries only; requests omit credentials and referrers. No model or WASM weights packaged in APK/initial PWA shell.
- The only bundled OCR assets are ~90 KB of runtime JS and generated character dictionary, plus notices, fetched lazily in the PWA.
- A dedicated worker receives model buffers and rasterized eligible ink, never the PDF or account metadata. Worker network fetch is disabled and deployed web CSP forbids outbound connections. Cancellation terminates the worker during inference; no edits until full planning and transaction.
- CTC mean, minimum character and margin scores are heuristics, not calibrated correctness probabilities. Require agreement across three slight stroke-width renderings and a conservative threshold. Model trained for line recognition, not mathematical symbols or drawings.

No schema/API migration: the new cleaned vector marks use existing Ink-v2 payloads; source removals and additions are one local transaction. Existing sync, rendering and export operate unchanged.
