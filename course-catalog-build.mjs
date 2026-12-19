// Server and test build only. Never copied into the app package.
import { COURSES } from "./courses.mjs";
import { COURSE_CATALOG_VERSION, MAX_CATALOG_BYTES, validateHostedCourseCatalog } from "./course-catalog.mjs";

function check(value, label) {
  if (!value) throw new TypeError("Invalid course catalog: " + label);
}

export function parseLegacyCourseSource(source) {
  check(typeof source === "string" && source.length <= MAX_CATALOG_BYTES, "source size");
  const match = /^\s*window\.PLAN\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(source);
  check(match, "legacy plan envelope");
  const { curriculumEvidence, ...plan } = JSON.parse(match[1]);
  return plan;
}

export async function buildHostedCourseCatalog(readSource) {
  const courses = await Promise.all(COURSES.map(async ({ source, syncBooks, ...card }) => {
    if(card.status !== "available")return card;
    const plan=parseLegacyCourseSource(await readSource(source));
    const bookIds=plan.booklist?.map(book=>book.id)||[];
    check(Array.isArray(syncBooks) && new Set(syncBooks).size===syncBooks.length &&
      syncBooks.length===bookIds.length && syncBooks.every(id=>bookIds.includes(id)),
      "book registry for "+card.id);
    return {...card,plan};
  }));
  const catalog = { schemaVersion: COURSE_CATALOG_VERSION, courses };
  validateHostedCourseCatalog(catalog);
  check(new TextEncoder().encode(JSON.stringify(catalog)).byteLength <= MAX_CATALOG_BYTES, "catalog size");
  return catalog;
}
