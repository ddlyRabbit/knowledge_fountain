import { MAX_CATALOG_BYTES } from "../../course-catalog.mjs";
import { buildHostedCourseCatalog } from "../../course-catalog-build.mjs";

const PAGES = "https://ddlyrabbit.github.io/knowledge_fountain/";
const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff"
};

async function readSource(file, fetchResource, signal) {
  if (!/^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.js$/i.test(file)) throw new TypeError("Invalid catalog source");
  const response = await fetchResource(new URL(file, PAGES), {
    method: "GET",
    redirect: "manual",
    signal,
    cf: { cacheTtl: 180 }
  });
  if (response.status !== 200 || !response.body ||
      Number(response.headers.get("Content-Length") || 0) > MAX_CATALOG_BYTES) {
    if (response.body) await response.body.cancel();
    throw new TypeError("Catalog source unavailable");
  }
  const reader = response.body.getReader(), decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, source = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return source + decoder.decode();
      size += value.byteLength;
      if (size > MAX_CATALOG_BYTES) throw new TypeError("Catalog source exceeds limit");
      source += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function hostedCourseCatalogResponse(req, fetchResource = (url, opts) => globalThis.fetch(url, opts)) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response('{"error":"Method not allowed."}', {
      status: 405, headers: { ...JSON_HEADERS, "Allow": "GET, HEAD", "Cache-Control": "no-store" }
    });
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const catalog = await buildHostedCourseCatalog(file => readSource(file, fetchResource, controller.signal));
    return new Response(req.method === "HEAD" ? null : JSON.stringify(catalog), {
      headers: { ...JSON_HEADERS, "Cache-Control": "public, max-age=180" }
    });
  } catch {
    return new Response(req.method === "HEAD" ? null : '{"error":"Course catalog unavailable."}', {
      status: 503, headers: { ...JSON_HEADERS, "Cache-Control": "no-store" }
    });
  } finally {
    clearTimeout(timeout);
  }
}
