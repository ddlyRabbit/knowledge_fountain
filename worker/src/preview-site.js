import { previewRevision, previewFiles } from "./preview-revision.js";

// Previews carry only the handwriting font: the other text fonts are 1.5 MB,
// load on demand and fall back to a system font.
const publicFiles = /^(?:(?:app|books|data|learn-web-session)\.js|(?:tour|sign-in|membership-client|membership-key|membership-learn|account-delete|study-mode|drive-session|course-notebook-setup|annotate|handwriting-cleanup|handwriting-recognition|page-cleanup|local-ocr|local-ocr-assets|trocr|trocr-assets|trocr-worker|local-ocr-worker|local-ocr-ctc|ink-layer|ink-codec|ink-codec-worker|ink-wire|course-catalog|course-web|private-course-client|private-course-validate-worker|private-course-zip|private-course-format|private-course-store|private-course-picker|private-course-template|private-course-ui|private-course-progress|private-course-pdf|progress-sync|notebook-copies|quiz|daily-quiz)\.mjs|(?:tour|sign-in|study-mode|style|learn|private-course)\.css|layers\.svg|(?:alpine|observatory)\.webp|index\.html|notebooks\/(?:index\.html|style\.css|src\/(?:vendor\/noble-hashes\/)?[A-Za-z0-9.-]+\.(?:js|txt|css)|fonts\/Caveat-[A-Za-z0-9.-]+\.(?:ttf|txt))|vendor\/(?:apple-signin(?:-white)?|google-signin(?:-ios)?(?:-dark)?)\.png|vendor\/pdf-lib\.mjs|vendor\/ocr\/(?:ort\.wasm\.bundle\.min\.mjs|ort-wasm-simd-threaded\.mjs|latin-vocab\.mjs|(?:ONNX-)?LICENSE\.txt|NOTICE\.txt)|vendor\/handwriting\/(?:caveat-outline\.mjs|OFL\.txt)|vendor\/pdfjs\/[a-zA-Z0-9_.\/-]+|(?:[a-z0-9-]+\/)?(?:read\/|projects\/|examples\/)[a-zA-Z0-9_.\/-]+|[a-z0-9-]+\/data\.js)$/;
const type = {
  html: "text/html; charset=utf-8", js: "application/javascript; charset=utf-8",
  mjs: "application/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  svg: "image/svg+xml", webp: "image/webp", png: "image/png", jpg: "image/jpeg",
  jpeg: "image/jpeg", pdf: "application/pdf", json: "application/json",
  csv: "text/csv; charset=utf-8", wasm: "application/wasm", woff2: "font/woff2", ttf:"font/ttf",
  txt: "text/plain; charset=utf-8", py: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8",
};

export function isPublicPreviewFile(file) {
  return publicFiles.test(file) && file.split("/").every(p => p && !p.startsWith("."));
}

export function previewAsset(file, options = {}, files = previewFiles, revision = previewRevision) {
  if (!/^[a-f0-9]{40}$/.test(revision)) return new Response("Preview revision unavailable", { status: 503 });
  if (!isPublicPreviewFile(file) || !Object.hasOwn(files, file)) return new Response("Not found", { status: 404 });
  let body = null;
  if (options.method !== "HEAD") {
    const compressed = files[file].startsWith("gzip:");
    const encoded = compressed ? files[file].slice(5) : files[file];
    if (typeof Uint8Array.fromBase64 === "function") body = Uint8Array.fromBase64(encoded);
    else {
      const decoded = atob(encoded);
      body = new Uint8Array(decoded.length);
      for (let i = 0; i < decoded.length; i++) body[i] = decoded.charCodeAt(i);
    }
    if (compressed) body = new Response(body).body.pipeThrough(new DecompressionStream("gzip"));
  }
  return new Response(body, {
    headers: {
      "Content-Type": type[file.split(".").at(-1)] || "application/octet-stream",
      "X-Learn-Preview-Revision": revision,
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "no-store",
    },
  });
}

export function previewResponse(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Cache-Control", "no-store");
  if (/^text\/html\b/i.test(headers.get("Content-Type") || "")) {
    // Preview pages must not make credentialed requests to live Learn services.
    headers.append("Content-Security-Policy", "connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://cdn.jsdelivr.net; form-action 'self'");
  }
  return new Response(response.body, { status: response.status, headers });
}
