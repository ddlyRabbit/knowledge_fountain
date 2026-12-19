import { MAX_CATALOG_BYTES, validateHostedCourseCatalog } from "../../course-catalog.mjs";
import published from "../published/course-catalog-v1.json" with { type: "json" };

// This is the reviewed publication artifact, never a live read of editable source.
export const publishedRuntimeCourses = Object.freeze(published.courses.map(course => Object.freeze({
  ...course,
  ...(course.status === "available" && { syncBooks: Object.freeze(course.plan.booklist.map(book => book.id)) }),
})));
const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
};

export function createHostedCourseCatalogResponse(snapshot) {
  validateHostedCourseCatalog(snapshot);
  const json = JSON.stringify(snapshot);
  if (new TextEncoder().encode(json).byteLength > MAX_CATALOG_BYTES) throw new TypeError("Published course catalog exceeds v1 size limit");
  return function hostedCourseCatalogResponse(req) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      return new Response('{"error":"Method not allowed."}', {
        status: 405, headers: { ...JSON_HEADERS, "Allow": "GET, HEAD", "Cache-Control": "no-store" },
      });
    }
    return new Response(req.method === "HEAD" ? null : json, {
      headers: { ...JSON_HEADERS, "Cache-Control": "public, max-age=60, must-revalidate" },
    });
  };
}
export const hostedCourseCatalogResponse = createHostedCourseCatalogResponse(published);
