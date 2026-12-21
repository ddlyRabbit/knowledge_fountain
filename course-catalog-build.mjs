// Authoring and publishing only. Never copied into the app package.
import { COURSES } from "./courses.mjs";
import {
  COURSE_CATALOG_VERSION, MAX_CATALOG_BYTES, validateHostedCourseCatalog, validateHostedCourse,
  supportsLegacyRead, compatibleHostedCourseCatalog,
} from "./course-catalog.mjs";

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

// Change only text-only fields that the renderer displays as HTML. Balanced existing
// markup is preserved; mixed markup plus <br> asks the editor to use explicit paragraphs.
function authoringLineBreaks(plan) {
  const br = /<br(?: ?\/)?>/g;
  const normalize = text => {
    if (typeof text !== "string") return text;
    const parts = text.split(br);
    if (parts.length === 1 || parts.some(part => /[<>]/.test(part))) return text;
    return parts.map(part => "<p>" + part + "</p>").join("");
  };
  for (const day of Array.isArray(plan.days) ? plan.days : []) {
    if (!day || typeof day !== "object" || Array.isArray(day)) continue;
    for (const key of ["build", "depth", "done"]) if (Object.hasOwn(day, key)) day[key] = normalize(day[key]);
    if (Array.isArray(day.problems)) day.problems = day.problems.map(normalize);
  }
}

export async function buildPublishedCourse({ source, syncBooks, ...card }, readSource) {
  try {
    if (card.status !== "available") {
      validateHostedCourse(card);
      return card;
    }
    check(typeof source === "string" && /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.js$/i.test(source), "plan source path");
    const plan = parseLegacyCourseSource(await readSource(source));
    authoringLineBreaks(plan);
    const course = { ...card, plan };
    validateHostedCourse(course);
    const bookIds = plan.booklist.map(book => book.id);
    check(Array.isArray(syncBooks) && new Set(syncBooks).size === syncBooks.length &&
      syncBooks.length === bookIds.length && syncBooks.every(id => bookIds.includes(id)), "plan.booklist does not match registered syncBooks");
    return course;
  } catch (error) {
    throw new TypeError("Course " + JSON.stringify(card.id) + (source ? " (" + JSON.stringify(source) + ")" : "") + ": " + error.message, { cause: error });
  }
}

export function checkPublishedCatalog(catalog) {
  validateHostedCourseCatalog(catalog);
  check(new TextEncoder().encode(JSON.stringify(catalog)).byteLength <= MAX_CATALOG_BYTES, "catalog size");
  return catalog;
}

export async function buildHostedCourseCatalog(readSource) {
  const courses = await Promise.all(COURSES.map(course => buildPublishedCourse(course, readSource)));
  return checkPublishedCatalog({ schemaVersion: COURSE_CATALOG_VERSION, courses });
}

export async function promoteCourses(previous, ids, readSource, registry = COURSES, checkAssets = () => {}) {
  checkPublishedCatalog(previous);
  let catalog = previous;
  const published = [], rejected = [];
  for (const id of new Set(ids)) {
    try {
      const entries = registry.filter(course => course.id === id);
      check(entries.length === 1, "unknown or duplicate course ID " + JSON.stringify(id));
      const next = await buildPublishedCourse(entries[0], readSource);
      const index = catalog.courses.findIndex(course => course.id === id);
      const active = catalog.courses[index];
      if (active?.status === "available") {
        check(next.status === "available" && active.path === next.path && active.progressKey === next.progressKey,
          "cannot retire or change the address or progress key of a published course without a migration");
      }
      const courses = catalog.courses.slice();
      if (index < 0) courses.push(next);
      else courses[index] = next;
      const candidate = checkPublishedCatalog({ ...catalog, courses });
      await checkAssets({ ...candidate, courses: [next] });
      checkPublishedCatalog(candidate); // Authoring may have added section terms.
      catalog = candidate;
      published.push(id);
    } catch (error) {
      rejected.push({ id, reason: error.message });
    }
  }
  return { catalog, published, rejected };
}

export function retainLegacyCourses(previous, current, lastLegacy=[]) {
  const prior = new Map(lastLegacy.map(c=>[c.id,c]));
  for (const course of previous.courses) if (supportsLegacyRead(course)) prior.set(course.id,course);
  const kept = current.courses.flatMap(c=> !supportsLegacyRead(c) && prior.has(c.id) ? [prior.get(c.id)] : []);
  compatibleHostedCourseCatalog(current,kept);
  return kept;
}
