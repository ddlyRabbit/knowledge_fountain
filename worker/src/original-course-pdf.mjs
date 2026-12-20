import { sha256Hex } from "./s3.js";

export const ORIGINAL_PDF_COURSE = "private-cs224r-sp25";
export const MAX_ORIGINAL_PDF_BYTES = 32 * 1024 * 1024;
const STANFORD_SOURCE = /^https:\/\/cs224r\.stanford\.edu\/spring_2025\/(?:slides|material)\/[A-Za-z0-9_-][A-Za-z0-9_-]*\.pdf$/;

export function originalCoursePDF(source, digest, size) {
  return typeof source === "string" && STANFORD_SOURCE.test(source) &&
    new URL(source).href === source && typeof digest === "string" &&
    /^[a-f0-9]{64}$/.test(digest) && Number.isSafeInteger(size) &&
    size > 5 && size <= MAX_ORIGINAL_PDF_BYTES;
}

// No redirects, request credentials, persistent mirror, or unverified bytes.
export async function fetchOriginalCoursePDF({source, digest, size}, fetchResource = fetch) {
  if (!originalCoursePDF(source, digest, size)) throw new Error("Invalid course PDF source");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  let reader;
  try {
    const upstream = await fetchResource(source, {
      redirect: "error", credentials: "omit", signal: controller.signal,
      headers: {Accept:"application/pdf"}, cache:"no-store",
    });
    const length = upstream.headers.get("Content-Length");
    const encoding = upstream.headers.get("Content-Encoding");
    if (upstream.status !== 200 || upstream.redirected || !upstream.body ||
      !/^application\/pdf(?:\s*;|\s*$)/i.test(upstream.headers.get("Content-Type") || "") ||
      (length !== null && (!encoding || encoding === "identity") && length !== String(size))) {
      if (upstream.body) void upstream.body.cancel().catch(() => {});
      throw new Error("Unexpected PDF response");
    }
    reader = upstream.body.getReader();
    const bytes = new Uint8Array(size);
    let offset = 0;
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      if (offset + value.length > size) throw new Error("Oversize PDF");
      bytes.set(value, offset);
      offset += value.length;
    }
    if (offset !== size || ![37,80,68,70,45].every((n,i) => bytes[i] === n) ||
        await sha256Hex(bytes) !== digest) throw new Error("Original PDF has changed");
    return new Response(bytes, {headers:{"Content-Length":String(bytes.length)}});
  } catch (error) {
    if (reader) void reader.cancel().catch(() => {});
    throw error;
  } finally {
    if (reader) reader.releaseLock();
    clearTimeout(timer);
  }
}
