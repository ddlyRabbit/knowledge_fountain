// Apply only to public Learn-site responses. The API and native bearer
// contract are deliberately out of scope for this header rollout.
const reportOnly = [
  "default-src 'self'",
  "script-src 'self' https://www.youtube.com https://accounts.google.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://avatars.githubusercontent.com https://*.googleusercontent.com https://i.ytimg.com",
  "font-src 'self' data:",
  "connect-src 'self' https://api.societyofmind.co https://www.googleapis.com https://openidconnect.googleapis.com https://raw.githubusercontent.com https://huggingface.co https://*.huggingface.co https://*.hf.co https://cdn.jsdelivr.net",
  "frame-src 'self' blob: https://www.youtube.com https://www.youtube-nocookie.com https://modernrobotics.northwestern.edu https://accounts.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const isHtml = (h) => /^text\/html(?:\s*;|\s*$)/i.test(h.get("content-type") || "");

export function secureLearnSite(response, https, pathname="") {
  const headers = new Headers(response.headers);
  // A proxied upstream policy may already be stronger; don't overwrite it.
  if (https && !headers.has("Strict-Transport-Security")) {
    headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  if (!headers.has("Referrer-Policy")) {
    // YouTube receives the origin, not a lesson URL or sign-in data.
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  if (!headers.has("X-Content-Type-Options")) headers.set("X-Content-Type-Options", "nosniff");
  // OCR runs as a dedicated same-origin worker: no HTTP requests, no
  // child workers, only the local pinned runtime and WASM compilation.
  if(["/c++/local-ocr-worker.mjs","/c++/trocr-worker.mjs"].includes(pathname.replace(/^\/c%2B%2B(?=\/|$)/i,"/c++"))){
    headers.append("Content-Security-Policy","default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'none'; worker-src 'none'");
  }
  if(pathname.replace(/^\/c%2B%2B(?=\/|$)/i,"/c++")==="/c++/private-course-validate-worker.mjs"){headers.append("Content-Security-Policy","default-src 'none'; script-src 'self'; connect-src 'none'; worker-src 'none'");}
  if (isHtml(headers)) {
    headers.append("Content-Security-Policy", "frame-ancestors 'self'");
    headers.append("Content-Security-Policy-Report-Only", reportOnly);
    if (!headers.has("X-Frame-Options")) headers.set("X-Frame-Options", "SAMEORIGIN");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
