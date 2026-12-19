import { previewRevision } from "./preview-revision.js";

const publicFiles = /^(?:(?:app|books|data|learn-web-session)\.js|(?:annotate|course-catalog|course-web|progress-sync)\.mjs|(?:style|learn)\.css|layers\.svg|(?:alpine|observatory)\.webp|index\.html|vendor\/pdfjs\/[a-zA-Z0-9_.\/-]+|(?:[a-z0-9-]+\/)?(?:read\/|projects\/|examples\/)[a-zA-Z0-9_.\/-]+|[a-z0-9-]+\/data\.js)$/;
const type = {
  html: "text/html; charset=utf-8", js: "application/javascript; charset=utf-8",
  mjs: "application/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  svg: "image/svg+xml", webp: "image/webp", png: "image/png", jpg: "image/jpeg",
  jpeg: "image/jpeg", pdf: "application/pdf", json: "application/json",
  csv: "text/csv; charset=utf-8", wasm: "application/wasm", woff2: "font/woff2",
  py: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8",
};

export function previewAsset(file, options, fetchResource = (url, opts) => globalThis.fetch(url, opts), revision = previewRevision) {
  if (!/^[a-f0-9]{40}$/.test(revision)) return Promise.resolve(new Response("Preview revision unavailable", { status: 503 }));
  if (!publicFiles.test(file) || file.split("/").some(p => !p || p.startsWith("."))) {
    return Promise.resolve(new Response("Not found", { status: 404 }));
  }
  const url = new URL(file, "https://raw.githubusercontent.com/ddlyRabbit/knowledge_fountain/" + revision + "/");
  return fetchResource(url, { ...options, redirect: "error", cf: { cacheTtl: 300 } }).then(response => {
    if (!response.ok) return new Response(null, { status: response.status });
    const headers = new Headers(response.headers);
    headers.set("Content-Type", type[file.split(".").at(-1)] || "application/octet-stream");
    headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("Cache-Control", "no-store");
    return new Response(response.body, { status: response.status, headers });
  }).catch(error => {
    console.warn("Preview branch asset fetch failed:", file, error.message);
    return new Response("Could not load the preview asset from this branch", { status: 502 });
  });
}

export function previewResponse(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Cache-Control", "no-store");
  if (/^text\/html\b/i.test(headers.get("Content-Type") || "")) {
    // Preview pages must not make credentialed requests to live Learn services.
    headers.append("Content-Security-Policy", "connect-src 'self'; form-action 'self'");
  }
  return new Response(response.body, { status: response.status, headers });
}
