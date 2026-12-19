// Fail closed before publishing an APK that cannot start without a catalog.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { buildHostedCourseCatalog } from "../course-catalog-build.mjs";
import { COURSE_CATALOG_PATH, MAX_CATALOG_BYTES, validateHostedCourseCatalog } from "../course-catalog.mjs";

export const PUBLIC_CATALOG = "https://learn.societyofmind.co" + COURSE_CATALOG_PATH;
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function verifyReleaseCatalog(expected, fetchResource = fetch) {
  const response = await fetchResource(PUBLIC_CATALOG, {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    headers: { Accept: "application/json", "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status !== 200 ||
      !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get("Content-Type") || "") ||
      !response.body || Number(response.headers.get("Content-Length")) > MAX_CATALOG_BYTES) {
    await response.body?.cancel();
    throw new Error("Expected publicly readable catalog JSON (HTTP " + response.status + ").");
  }
  const parts = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > MAX_CATALOG_BYTES) throw new Error("Public catalog exceeds the packaged client's size limit.");
    parts.push(part);
  }
  const snapshot = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts)));
  validateHostedCourseCatalog(snapshot);
  const expectedHash = hash(expected);
  if (hash(snapshot) !== expectedHash) throw new Error("Public catalog is valid but differs from this release's exact snapshot.");
  return expectedHash;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const expected = await buildHostedCourseCatalog(file => readFile(new URL("../" + file, import.meta.url), "utf8"));
  assert.ok(expected.courses.some(course => course.id === "cpp" && course.status === "available"),
    "The shipped app needs an initial C++ course.");
  const attempts = 10;
  for (let i = 1; i <= attempts; i++) {
    try {
      console.log("Public Android catalog SHA-256:", await verifyReleaseCatalog(expected));
      break;
    } catch (error) {
      // Never publish before Pages and the Learn Worker serve the exact snapshot.
      if (i === attempts) throw new Error("No APK published: public course catalog is not ready. Retry Android preview after deployment.", { cause: error });
      console.warn("Public catalog check " + i + "/" + attempts + " not ready:", error.message);
      await delay(20000);
    }
  }
}
