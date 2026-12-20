import { validateHostedCourse } from "../../course-catalog.mjs";

// These records are provisioned administratively in D1, not in the public
// repository, Pages, the guest catalog, or the Android asset bundle.
import { originalCoursePDF, ORIGINAL_PDF_COURSE } from "./original-course-pdf.mjs";

export const PRIVATE_COURSE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS private_courses (
    id TEXT PRIMARY KEY, manifest TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS private_course_documents (
    course TEXT NOT NULL, book TEXT NOT NULL, size INTEGER NOT NULL,
    name TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY (course, book)
  )`,
  // One explicit operator grant per course; existing private courses default to member-only.
  `CREATE TABLE IF NOT EXISTS private_course_signed_in_access (course TEXT PRIMARY KEY)`,
  `CREATE TABLE IF NOT EXISTS private_course_originals (
    course TEXT NOT NULL, book TEXT NOT NULL, revision INTEGER NOT NULL,
    source TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY (course,book,revision)
  )`,
  // Opt-in layout for operator bulk uploads; all existing course keys stay unchanged.
  `CREATE TABLE IF NOT EXISTS private_course_master_layout (
    course TEXT PRIMARY KEY, layout TEXT NOT NULL CHECK(layout IN ('flat-v1'))
  )`,
  `CREATE TABLE IF NOT EXISTS private_course_enrollment (
    uid INTEGER NOT NULL, course TEXT NOT NULL, PRIMARY KEY (uid, course)
  )`,
];
export const PRIVATE_CATALOG_PATH = "/private-course-catalog/v1.json";
const PRIVATE_ID = /^private-[a-z0-9][a-z0-9-]{0,30}$/;
export const isPrivateCourseId = id => PRIVATE_ID.test(id);
const LIMIT = 1024 * 1024;

// Enrollment metadata must not be accepted from the body, query string, cookie
// claims, or course manifest. The caller supplies the resolved session user.
export async function enrolledCourses(env, user, id = null) {
  if (!user || !Number.isSafeInteger(Number(user.id)) || Number(user.id) < 1) return [];
  if (id !== null && !isPrivateCourseId(id)) return [];
  const where = id === null ? "" : " AND c.id=?";
  const values = id === null ? [user.id] : [user.id, id];
  const rows = await env.DB.prepare(
    "SELECT c.id, c.manifest FROM private_courses c WHERE " +
    "(EXISTS (SELECT 1 FROM private_course_enrollment e WHERE e.course=c.id AND e.uid=?) " +
    "OR EXISTS (SELECT 1 FROM private_course_signed_in_access a WHERE a.course=c.id))" + where +
    " ORDER BY c.id LIMIT 12"
  ).bind(...values).all();
  const courses = [];
  let bytes = 0;
  for (const row of rows.results || []) {
    try {
      if (!isPrivateCourseId(row.id) || typeof row.manifest !== "string" || row.manifest.length > LIMIT) continue;
      const size = new TextEncoder().encode(row.manifest).byteLength;
      if (bytes + size > LIMIT) continue;
      const course = validateHostedCourse(JSON.parse(row.manifest), { maxBooks: 100 });
      if (course.id !== row.id || course.status !== "available" ||
          course.path !== "/" + course.id + "/" ||
          course.progressKey !== "som-" + course.id + "-progress-v1") continue;
      courses.push(course);
      bytes += size;
    } catch (_) {
      // A bad private record must not take down another course or the public catalog.
    }
  }
  return courses;
}

// Masters are provisioned by the operator. Existing courses use private object keys.
// Stanford reads a pinned copy directly from its original publisher.
export async function courseMasters(env, course) {
  if (!isPrivateCourseId(course?.id)) return [];
  const ids = new Set(course.plan.booklist.map(book => book.id));
  const rows = await env.DB.prepare(
    "SELECT d.book,d.size,d.name,d.revision,l.layout FROM private_course_documents d " +
    "LEFT JOIN private_course_master_layout l ON l.course=d.course WHERE d.course=? ORDER BY d.book"
  ).bind(course.id).all();
  const originals = course.id === ORIGINAL_PDF_COURSE
    ? new Map((await env.DB.prepare(
      "SELECT book,revision,source,digest FROM private_course_originals WHERE course=?"
    ).bind(course.id).all()).results.map(row => [row.book + ":" + row.revision, row]))
    : null;
  return (rows.results || []).filter(row =>
    ids.has(row.book) && /^[a-z][a-z0-9-]{0,39}$/.test(row.book) &&
    Number.isSafeInteger(row.size) && row.size > 0 && row.size <= 100 * 1024 * 1024 &&
    Number.isSafeInteger(row.revision) && row.revision > 0 &&
    typeof row.name === "string" && row.name.length <= 200
  ).map(({layout,...row}) => {
    const original = originals?.get(row.book + ":" + row.revision);
    if (originals) {
      if (!originalCoursePDF(original?.source,original?.digest,row.size)) return null;
      return {...row, source:original.source, digest:original.digest};
    }
    return {...row, objectKey: "private-course-masters/" + course.id + "/" + row.book +
      (layout === "flat-v1" ? "--" : "/") + row.revision + ".pdf"};
  }).filter(Boolean);
}
