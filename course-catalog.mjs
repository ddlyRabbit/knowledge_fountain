export const COURSE_CATALOG_PATH = "/course-catalog/v1.json";
// A private course's booklist entry with this unit is not hosted: each
// learner adds their own copy, which syncs like a public course's book.
export const OWN_COPY_UNIT = "your copy";
export const COURSE_CATALOG_VERSION = 1;
export const OPTIONAL_READ_CATALOG_PATH = COURSE_CATALOG_PATH + "?cap=optional-read";
export const MAX_CATALOG_BYTES = 2 * 1024 * 1024;
const BAD_KEY = /^(?:__proto__|prototype|constructor)$/;
const ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const SCOPE = /^[a-z][a-z0-9-]{0,39}$/;
const PATH = /^\/[a-z0-9][a-z0-9+_-]{0,79}\/$/;

class CatalogValidationError extends TypeError {
  constructor(reason, path = "") {
    super("Invalid course catalog: " + (path ? path + ": " : "") + reason);
    this.reason = reason;
    this.path = path;
  }
}
function check(value, label) {
  if (!value) throw new CatalogValidationError(label);
}
function at(segment, work) {
  try { return work(); }
  catch (error) {
    if (!(error instanceof CatalogValidationError)) throw error;
    throw new CatalogValidationError(error.reason, segment + error.path);
  }
}
function fieldPath(key) {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ? "." + key : "[" + JSON.stringify(key) + "]";
}
function record(value, label) {
  check(value && typeof value === "object" && !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)), label);
  return value;
}
function keys(value, required, optional = []) {
  record(value, "object");
  for (const key of required) at(fieldPath(key), () => check(Object.hasOwn(value, key), "missing object field"));
  for (const key of Object.keys(value)) at(fieldPath(key), () => check(required.includes(key) || optional.includes(key), "unexpected object field"));
}
function list(value, limit, f) {
  check(Array.isArray(value) && value.length <= limit, "array");
  value.forEach(f);
}
function string(value, label = "text", max = 16_384) {
  check(typeof value === "string" && value.length <= max && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value), label);
  return value;
}
function plain(value, max = 1000) {
  check(!/[<>]/.test(string(value, "plain text", max)), "plain text");
}
function integer(value, min, max) {
  check(Number.isInteger(value) && value >= min && value <= max, "integer");
}
function safeUrl(value) {
  check(/^https?:\/\/[^<>"'\s\\]+$/i.test(string(value, "URL", 3000)), "URL");
  let parsed;
  try { parsed = new URL(value.replaceAll("&amp;", "&")); } catch {}
  check(parsed && ["https:", "http:"].includes(parsed.protocol) && !parsed.username && !parsed.password, "URL");
  check(parsed.protocol === "https:" || parsed.href === "http://www.rossbencina.com/code/real-time-audio-programming-101-time-waits-for-nothing", "HTTPS resource");
  if (parsed.hostname === "learn.societyofmind.co") {
    check(parsed.protocol === "https:" && /^\/[a-z0-9][a-z0-9+_-]*\/read\/lessons\/[a-z0-9][a-z0-9-]*\.html$/.test(parsed.pathname) && !parsed.search && !parsed.hash, "same-origin lesson URL");
  }
  return parsed;
}

// Legacy PLAN contains inline HTML. Do not parse it with a live DOM. Accept only the
// actual inert markup used by the existing course, or reject the entire snapshot.
function safeFragment(value) {
  string(value);
  const stack = [];
  const tokens = /<[^<>]*>|</g;
  let end = 0;
  for (const match of value.matchAll(tokens)) {
    check(!/\bhref\s*=/i.test(value.slice(end, match.index)), "bare markup attribute");
    const token = match[0];
    const simple = /^<(p|code|\/p|\/code|\/a)>$/.exec(token);
    if (simple) {
      const tag = simple[1];
      if (tag.startsWith("/")) check(stack.pop() === tag.slice(1), "markup balance");
      else stack.push(tag);
    } else {
      const anchor = /^<a href="([^"]+)" target="_blank" rel="noopener">$/.exec(token);
      check(anchor && !stack.includes("a"), "markup element");
      safeUrl(anchor[1]);
      stack.push("a");
    }
    end = match.index + token.length;
  }
  check(stack.length === 0 && !/\bhref\s*=/i.test(value.slice(end)), "markup balance");
}
const URL_FIELDS = new Set(["read", "watch", "url", "fallback"]);
function validateValues(value, label, depth = 0, budget = { left: 65000 }) {
  check(--budget.left >= 0 && depth <= 12, "complexity");
  if (typeof value === "string") {
    if (URL_FIELDS.has(label) && value) safeUrl(value);
    else safeFragment(value);
  } else if (typeof value === "number") {
    integer(value, -1_000_000, 1_000_000);
  } else if (Array.isArray(value)) {
    list(value, 3000, (item, index) => at("[" + index + "]", () => validateValues(item, label, depth + 1, budget)));
  } else if (value && typeof value === "object") {
    record(value, label);
    for (const [k, v] of Object.entries(value)) {
      at(fieldPath(k), () => {
        check(/^[a-zA-Z0-9_:.+-]{1,100}$/.test(k) && !BAD_KEY.test(k), "map key");
        validateValues(v, k, depth + 1, budget);
      });
    }
  } else {
    check(value === null || typeof value === "boolean", "value");
  }
}

const PLAN_KEYS = ["title","lead","days","legacy_start","booklist","showcase","bank","answers","leadList","leadGroups","books","notes","migration"];
const DAY_KEYS = ["n","num","theme","week","label","short","kind","concepts","topics","videos","vk","build","depth","refs","problems","done","slots","oldNoteKeys"];
const CONCEPT_KEYS = ["title","id","fallback","fallbackTitle","readOptions","watch","watchTitle"];
function validatePlan(plan, coursePath, maxBooks, requireRead) {
  keys(plan, PLAN_KEYS);
  validateValues(plan, "plan");
  for (const k of ["title","lead","legacy_start","notes"]) string(plan[k]);
  list(plan.leadList, 128, item => string(item));
  for (const [name, cols] of [["showcase",4],["bank",3],["books",2]]) {
    const table = plan[name];
    keys(table, ["head","rows"], name === "showcase" ? ["intro","visual"] : []);
    if (name === "showcase") string(table.intro);
    if (Object.hasOwn(table, "visual")) string(table.visual);
    check(Array.isArray(table.head) && table.head.length === cols, "table heading");
    table.head.forEach(item => string(item));
    list(table.rows, 1000, row => {
      check(Array.isArray(row) && row.length === cols, "table row");
      row.forEach((item, i) => name === "showcase" && i === 0 ? integer(item, 1, 400) : string(item));
    });
  }
  record(plan.answers, "answers");
  for (const val of Object.values(plan.answers)) string(val);
  keys(plan.migration, ["version","depth","problems","notes","localProblems"]);
  string(plan.migration.version);
  for (const val of Object.values(record(plan.migration.notes, "note migration"))) string(val);
  for (const k of ["problems","localProblems"]) {
    for (const items of Object.values(record(plan.migration[k], k))) list(items, 1000, item => string(item));
  }
  for (const items of Object.values(record(plan.migration.depth, "depth migration"))) {
    list(items, 1000, item => { keys(item, ["id","aggregate"]); string(item.id); string(item.aggregate); });
  }
  list(plan.leadGroups, 30, g => {
    keys(g, ["title","items","chips"]);
    string(g.title);
    for (const k of ["items","chips"]) list(g[k], 100, item => string(item));
  });
  const bookIds=new Set();
  list(plan.booklist, maxBooks, b => {
    keys(b, ["id","title","unit"]);
    check(SCOPE.test(string(b.id))&&!bookIds.has(b.id), "book id"); bookIds.add(b.id);
    plain(b.title); plain(b.unit);
  });
  const dayKeys = new Set(), effectiveIds = new Set();
  function distinct(id){check(!effectiveIds.has(id),"duplicate progress identity");effectiveIds.add(id);}
  list(plan.days, 200, (day, index) => at(".days[" + index + "]", () => {
    keys(day, DAY_KEYS);
    check(ID.test(string(day.n)) && !dayKeys.has(day.n), "day id");
    dayKeys.add(day.n);
    check(day.num === index + 1, "day order");
    integer(day.week, 0, 40);
    for (const k of ["theme","label","short","kind","build","depth","done"]) at(fieldPath(k), () => string(day[k]));
    for (const k of ["topics","videos","vk","problems","oldNoteKeys"]) at(fieldPath(k), () => list(day[k], 300, item => string(item)));
    record(day.slots, "slots");
    for (const slot of Object.values(day.slots)) list(slot, 300, item => string(item));
    list(day.refs, 100, r => {
      keys(r, ["b","k","x","l","t"]);
      Object.values(r).forEach(x => string(x));
      distinct("d"+day.n+"-depth-"+r.b+":"+r.k+":"+r.x);
      check(bookIds.has(r.b) && ["chapter","item","section"].includes(r.k) && /^[0-9]+(?:\.[0-9]+)*$/.test(r.x), "book reference");
    });
    for(const section of ["build","problems","done"]){
      const values=Array.isArray(day[section])?day[section]:[day[section]];
      const slots=day.slots[section];
      check(!slots||slots.length===values.length,"section slots");
      values.forEach((_,i)=>distinct("d"+day.n+"-"+section+"-"+(slots?.[i]??i)));
    }
    list(day.concepts, 200, (c, ci) => at(".concepts[" + ci + "]", () => {
      keys(c, CONCEPT_KEYS, ["read","readTitle","watchStatus","watchEvidence","slug","legacy","watchSteps"]);
      check(ID.test(string(c.id)), "concept id");
      distinct(c.id);
      for (const k of ["title","watchTitle"]) string(c[k]);
      if (Object.hasOwn(c,"readTitle")) string(c.readTitle);
      at(".read", () => {
        if (requireRead || c.read) { safeUrl(c.read); string(c.readTitle); }
        else if (Object.hasOwn(c,"read")) string(c.read,"optional Read");
      });
      at(".watch", () => c.watch ? safeUrl(c.watch) : string(c.watch));
      if (c.fallback !== null) at(".fallback", () => safeUrl(c.fallback));
      if (c.fallbackTitle !== null) string(c.fallbackTitle);
      for (const k of ["watchStatus","watchEvidence"]) if (Object.hasOwn(c,k)) string(c[k]);
      if (c.slug != null) {
        check(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(string(c.slug,"lesson slug",80)), "lesson slug");
        const url = safeUrl(c.read);
        check(url.origin === "https://learn.societyofmind.co" &&
          url.pathname === coursePath + "read/lessons/" + c.slug + ".html" && !url.hash && !url.search, "hosted lesson path");
      }
      if (c.legacy) list(c.legacy, 100, item => string(item));
      list(c.readOptions, 100, (option, oi) => at(".readOptions[" + oi + "]", () => {
        keys(option, ["title","url"]); string(option.title); at(".url", () => safeUrl(option.url));
      }));
      check(c.read || c.readOptions.length || c.watch || c.watchSteps?.length,"concept has no available resource");
      if (c.watchSteps) list(c.watchSteps, 100, part => {
        keys(part, ["title","url"], ["range","start","end"]); string(part.title); safeUrl(part.url);
        if (["range","start","end"].some(key => Object.hasOwn(part,key))) {
          string(part.range); integer(part.start, 0, 100_000); integer(part.end, part.start + 1, 100_000);
        }
      });
    }));
  }));
  check(plan.days.length > 0, "empty course");
}

export function validateHostedCourse(c, { maxBooks = 40, requireRead = false } = {}) {
  keys(c, ["id","status","mark","eyebrow","title","tagline","stats","topics","code"], ["theme","path","progressKey","plan"]);
  at(".id", () => check(SCOPE.test(string(c.id)), "course id"));
  for (const k of ["mark","eyebrow","title","tagline"]) at(fieldPath(k), () => {
    plain(c[k]); check(c[k].length > 0, "empty metadata");
  });
  if ("theme" in c) at(".theme", () => check(ID.test(string(c.theme)), "theme"));
  at(".code", () => string(c.code));
  at(".stats", () => list(c.stats, 30, stat => {
    check(Array.isArray(stat) && stat.length === 2, "stat");
    stat.forEach(item => plain(item, 80));
  }));
  at(".topics", () => list(c.topics, 100, item => plain(item, 250)));
  if (c.status === "available") {
    at(".path", () => check(PATH.test(string(c.path)), "course path"));
    at(".progressKey", () => check(ID.test(string(c.progressKey)), "progress key"));
    if (c.id === "cpp") check(c.path === "/c++/" && c.progressKey === "cpp-refresh-progress-v1", "C++ identity");
    at(".plan", () => validatePlan(c.plan, c.path, maxBooks, requireRead));
  } else {
    at(".status", () => check(c.status === "coming-soon" && !("path" in c) && !("progressKey" in c) && !("plan" in c), "placeholder"));
  }
  return c;
}

export function validateHostedCourseCatalog(catalog, options) {
  keys(catalog, ["schemaVersion","courses"]);
  check(catalog.schemaVersion === COURSE_CATALOG_VERSION, "version");
  const ids = new Set(), paths = new Set(), progress = new Set();
  list(catalog.courses, 30, (course, index) => at(".courses[" + index + "]", () => {
    const c = validateHostedCourse(course, options);
    check(!ids.has(c.id), "duplicate course id"); ids.add(c.id);
    if (c.status === "available") {
      check(!paths.has(c.path), "duplicate course path"); paths.add(c.path);
      check(!progress.has(c.progressKey), "duplicate progress key"); progress.add(c.progressKey);
    }
  }));
  check(catalog.courses.some(c=>c.id==="cpp"&&c.status==="available"), "C++ missing");
  return catalog;
}

// Legacy v1 readers require a nonempty Read per concept. Retain each
// previously compatible course independently, without a second authoring path.
export function supportsLegacyRead(course) {
  return course.status !== "available" ||
    course.plan.days.every(day => day.concepts.every(row => Boolean(row.read && typeof row.readTitle === "string")));
}
export function compatibleHostedCourseCatalog(current, previousCourses=[]) {
  const previous = new Map(previousCourses.map(c => [c.id,c]));
  const courses = current.courses.flatMap(course => {
    if (supportsLegacyRead(course)) return [course];
    const old = previous.get(course.id);
    return old && old.status === course.status && old.path === course.path &&
      old.progressKey === course.progressKey ? [old] : [];
  });
  return validateHostedCourseCatalog({schemaVersion:current.schemaVersion,courses},{requireRead:true});
}
