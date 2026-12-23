// Self-assessment question packs and deterministic scoring, shared by browser,
// Android's shared renderer and the Worker. Packs contain answer keys for
// offline practice. This is not proctored examination or anti-cheat software.
export const QUIZ_SCHEMA_VERSION = 1;
export const MAX_QUIZ_PACK_BYTES = 768 * 1024;
export const MAX_QUIZ_DAY_QUESTIONS = 25;
export const MAX_QUIZ_DAY_BYTES = 40 * 1024;
export const QUIZ_PACK_PATH = /^\/quiz-packs\/v1\/([a-z][a-z0-9-]{0,39})\.json$/;
export const QUIZ_ATTEMPTS_PATH = /^\/courses\/([a-z][a-z0-9-]{0,39})\/quiz-attempts$/;

const COURSE_ID = /^[a-z][a-z0-9-]{0,39}$/;
const ITEM_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const REVISION = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const forbiddenKeys = new Set(["__proto__", "constructor", "prototype"]);
const own = (object,key) => Object.hasOwn(object,key);
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const encoder = new TextEncoder();
const finite = value => typeof value === "number" && Number.isFinite(value);
const maxDay = 400;
function check(value, field) {
  if (!value) throw new TypeError("Invalid quiz " + field);
}
function record(value, required, extra = []) {
  check(isRecord(value), "object");
  check(required.every(k => own(value,k)) &&
    Object.keys(value).every(k => required.includes(k) || extra.includes(k)), "fields");
}
function plain(value, maxLength, allowEmpty=false) {
  // Plain text only and render via textContent; angle brackets are valid in code.
  check(typeof value === "string" && (allowEmpty || value.trim().length) &&
    value.length <= maxLength && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value), "text");
}
function itemID(id) {
  check(typeof id === "string" && ITEM_ID.test(id) && !forbiddenKeys.has(id), "ID");
}
function dayNumber(value) {
  check(Number.isSafeInteger(value) && value >= 1 && value <= maxDay, "day");
}
function sourceURL(url) {
  plain(url,2048);
  // No javascript:, file:, protocol-relative, lookalike credentials or
  // control characters. Relative links must be root-relative on Learn.
  check(!/[\s\\]/.test(url) && (/^https:\/\//i.test(url) || /^\/(?!\/)/.test(url)), "source URL");
  let parsed;
  try { parsed = new URL(url, "https://learn.societyofmind.co"); }
  catch { check(false, "source URL"); }
  check(parsed.protocol === "https:" && !parsed.username && !parsed.password, "source URL");
}
function validateQuestion(q,sourceCache) {
  const base = ["id","type","prompt","explanation","source","concepts"];
  check(q?.type === "mcq" || q?.type === "numeric", "question type");
  record(q, q.type === "mcq" ? [...base,"options","correctOption"] : [...base,"answer","tolerance","units"]);
  itemID(q.id);
  plain(q.prompt,4000);
  plain(q.explanation,6000);
  record(q.source,["label","url"]);
  plain(q.source.label,240);
  if (!sourceCache?.has(q.source.url)) {
    sourceURL(q.source.url);sourceCache?.add(q.source.url);
  }
  check(Array.isArray(q.concepts) && q.concepts.length >= 1 && q.concepts.length <= 12, "concepts");
  q.concepts.forEach(concept => plain(concept,128));
  check(new Set(q.concepts).size === q.concepts.length, "duplicate concepts");
  if (q.type === "mcq") {
    check(Array.isArray(q.options) && q.options.length === 4, "four options required");
    for (const option of q.options) {
      record(option,["id","text"]); itemID(option.id); plain(option.text,2000);
    }
    check(new Set(q.options.map(o=>o.id)).size === 4 &&
      new Set(q.options.map(o=>o.text.trim())).size === 4, "duplicate option");
    itemID(q.correctOption);
    check(q.options.some(o=>o.id === q.correctOption), "correct option");
  } else {
    check(finite(q.answer) && finite(q.tolerance) && q.tolerance >= 0, "numeric answer/tolerance");
    plain(q.units,80,true);
  }
}
export function validateQuizDay(day,sourceCache=new Set()) {
  record(day,["day","durationSeconds","questions"],["revision","dayId"]);
  if (own(day,"dayId")) itemID(day.dayId);
  dayNumber(day.day);
  // Time limits are data, not course-specific UI.
  check(Number.isSafeInteger(day.durationSeconds) && day.durationSeconds >= 300 &&
    day.durationSeconds <= 3600, "duration");
  check(Array.isArray(day.questions) && day.questions.length >= 1 &&
    day.questions.length <= MAX_QUIZ_DAY_QUESTIONS, "question count");
  day.questions.forEach(q=>validateQuestion(q,sourceCache));
  check(new Set(day.questions.map(q=>q.id)).size === day.questions.length, "duplicate question ID");
  if (own(day,"revision")) check(typeof day.revision === "string" && REVISION.test(day.revision), "revision");
  check(encoder.encode(JSON.stringify(day)).byteLength<=MAX_QUIZ_DAY_BYTES, "day size");
  return day;
}
export function validateQuizPack(pack, {courseId,expectedDays}={}) {
  record(pack,["schemaVersion","courseId","days"]);
  check(pack.schemaVersion === QUIZ_SCHEMA_VERSION, "schema version");
  check(typeof pack.courseId === "string" && COURSE_ID.test(pack.courseId), "course ID");
  if (courseId !== undefined) check(pack.courseId === courseId, "course mismatch");
  check(Array.isArray(pack.days) && pack.days.length >= 1 && pack.days.length <= maxDay, "days");
  const sources=new Set();
  pack.days.forEach(day=>validateQuizDay(day,sources));
  const ids = pack.days.map(day=>day.day);
  check(new Set(ids).size === ids.length, "duplicate day");
  check(ids.every((id,i)=>i===0 || id>ids[i-1]),"day order");
  const stableIds=pack.days.filter(d=>own(d,"dayId")).map(d=>d.dayId);
  check(new Set(stableIds).size===stableIds.length,"duplicate stable day ID");
  check(new Set(pack.days.flatMap(day=>day.questions.map(q=>q.id))).size ===
    pack.days.reduce((n,day)=>n+day.questions.length,0), "duplicate question ID across days");
  if (expectedDays !== undefined) {
    check(Array.isArray(expectedDays),"expected days");
    const expected = new Map(expectedDays.map(d=>typeof d==="number" ? [d,null] : [d.num,d.n]));
    check(expected.size === expectedDays.length && ids.length === expected.size &&
      pack.days.every(d=>expected.has(d.day) && (expected.get(d.day)===null ||
        d.dayId===expected.get(d.day))), "day coverage or stable day ID");
  }
  check(encoder.encode(JSON.stringify(pack)).byteLength <= MAX_QUIZ_PACK_BYTES, "pack size");
  return pack;
}

// The publisher stores compact immutable day JSON strings instead of
// eagerly initializing thousands of question objects on the site hot path.
export function quizWireBody(courseId,snapshots) {
  return '{"schemaVersion":1,"courseId":'+JSON.stringify(courseId)+',"days":['+
    snapshots.map(day=>day.body).join(",")+']}';
}
export async function quizWireDigest(courseId,snapshots,body=quizWireBody(courseId,snapshots)) {
  // Bind the archive index to the exact returned bytes. Hashing only body
  // would let corrupted metadata publish valid questions but archive them
  // under the wrong day/revision key.
  const metadata=JSON.stringify([courseId,snapshots.map(d=>[d.day,d.dayId,d.revision])]);
  const digest=await crypto.subtle.digest("SHA-256",encoder.encode(metadata+"\n"+body));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}

// Canonical JSON independent of property insertion order; array order is
// significant (question ordering and placement of the options).
export function canonicalQuizJSON(value) {
  return JSON.stringify(value, (_,v) => isRecord(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
}
async function hashDay(day) {
  const {revision,...spec} = day;
  const digest = await crypto.subtle.digest("SHA-256",encoder.encode(canonicalQuizJSON(spec)));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function quizDayRevision(day) {
  validateQuizDay(day);
  return hashDay(day);
}
export async function prepareQuizPack(pack, options={}) {
  validateQuizPack(pack,options);
  const days = await Promise.all(pack.days.map(async day=>{
    const revision = await hashDay(day);
    check(!own(day,"revision") || day.revision === revision, "revision digest");
    return {...day,revision};
  }));
  const prepared={...pack,days};
  // Existing validated fields do not change, except bounded revision markers.
  for(const day of days) check(encoder.encode(JSON.stringify(day)).byteLength<=MAX_QUIZ_DAY_BYTES,"day size");
  check(encoder.encode(JSON.stringify(prepared)).byteLength<=MAX_QUIZ_PACK_BYTES,"pack size");
  return prepared;
}

// Strictly match decimal/scientific notation; no parseFloat prefix, no
// coercions of booleans, hex, commas, Infinity, nor locale-dependent parsing.
export function parseQuizNumber(input) {
  if (finite(input)) return input;
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || (value===0 && /[1-9]/.test(text.split(/[eE]/)[0]))) return null;
  return value;
}
function withinTolerance(value, expected, tolerance) {
  if (value === expected) return true;
  if (!tolerance) return false;
  const distance = Math.abs(value-expected);
  if (!Number.isFinite(distance)) return false;
  if (distance <= tolerance) return true;
  // Allow only the floating-point error of comparing a decimal boundary,
  // never an unrelated absolute minimum (important for near-zero questions).
  const roundoff = Number.EPSILON * Math.max(Math.abs(value),Math.abs(expected),tolerance);
  return distance - tolerance <= Math.min(roundoff,tolerance*1e-12);
}

export function normalizeQuizAnswers(day, input) {
  validateQuizDay(day);
  check(isRecord(input), "answers");
  const questions = new Map(day.questions.map(q=>[q.id,q]));
  const output = {};
  for (const [id,raw] of Object.entries(input)) {
    const q = questions.get(id);
    check(q, "unknown answered question");
    if (raw === null || (typeof raw === "string" && !raw.trim())) continue;
    if (q.type === "mcq") {
      check(typeof raw === "string" && q.options.some(option=>option.id===raw), "selected option");
      output[id] = raw;
    } else {
      // Preserve the entered numerical representation for later review,
      // including malformed partial input, which receives zero credit.
      check(typeof raw === "string" || finite(raw), "entered number");
      const value = typeof raw === "string" ? raw.trim() : raw;
      if (typeof value === "string") plain(value,80);
      output[id] = value;
    }
  }
  return output;
}
export function scoreQuiz(day, input) {
  const answers = normalizeQuizAnswers(day,input);
  const results = day.questions.map(q=>{
    const answered = own(answers,q.id), answer = answered ? answers[q.id] : null;
    const expected = q.type === "mcq" ? q.correctOption : q.answer;
    const parsed = q.type === "numeric" ? parseQuizNumber(answer) : null;
    const correct = answered && (q.type === "mcq" ? answer === expected :
      parsed !== null && withinTolerance(parsed,expected,q.tolerance));
    return {id:q.id,answered,answer,expected,correct};
  });
  const correct = results.filter(row=>row.correct).length;
  const total = results.length;
  return {correct,total,score:100*correct/total,results};
}

// Untrusted client timestamps are checked for consistency, then capped to
// the time allowed by the exact reviewed quiz revision. Offline practice
// cannot prove clock integrity. We never accept a score from the client.
export function validateAttemptIdentity(input) {
  record(input,["id","day","revision","startedAt","submittedAt","answers"]);
  check(typeof input.id === "string" && UUID.test(input.id), "attempt ID");
  dayNumber(input.day);
  check(typeof input.revision === "string" && REVISION.test(input.revision), "attempt revision");
  check(Number.isSafeInteger(input.startedAt) && input.startedAt > 0 &&
    input.startedAt <= Number.MAX_SAFE_INTEGER - 3600000 &&
    Number.isSafeInteger(input.submittedAt) && input.submittedAt >= input.startedAt, "attempt timestamp");
  check(isRecord(input.answers), "answers");
  return input;
}
export function gradeQuizAttempt(day,input) {
  validateAttemptIdentity(input);
  check(day?.day === input.day && day.revision === input.revision, "attempt day or revision mismatch");
  const answers = normalizeQuizAnswers(day,input.answers);
  const {correct,total,score} = scoreQuiz(day,answers);
  const submittedAt = Math.min(input.submittedAt,input.startedAt + day.durationSeconds*1000);
  return {id:input.id,day:input.day,...(day.dayId&&{dayId:day.dayId}),revision:input.revision,startedAt:input.startedAt,
    submittedAt,answers,correct,total,score,timeTakenSeconds:Math.round((submittedAt-input.startedAt)/1000)};
}

function attemptOrder(a,b) {
  return a.submittedAt-b.submittedAt || a.startedAt-b.startedAt || a.id.localeCompare(b.id);
}
function percent(correct,total) { return total ? correct*100/total : null; }
export function aggregateQuiz(days,attempts) {
  check(Array.isArray(days), "aggregate days");
  const identity = day => day.dayId || day.day;
  const byDay = new Map(days.map(day=>{validateQuizDay(day);return [identity(day),[]];}));
  const seen = new Set(), archivedAttempts=[];
  // Ignore unrelated course/day IDs, duplicates from offline+server merge,
  // and malformed cached summaries. The Worker recalculates account scores.
  for (const attempt of Array.isArray(attempts)?attempts:[]) {
    if (!attempt || typeof attempt.id !== "string" || seen.has(attempt.id) ||
        !Number.isSafeInteger(attempt.submittedAt) || !Number.isSafeInteger(attempt.startedAt) ||
        !Number.isInteger(attempt.correct) || !Number.isInteger(attempt.total) || attempt.total < 1 ||
        attempt.total > MAX_QUIZ_DAY_QUESTIONS || attempt.correct < 0 || attempt.correct > attempt.total) continue;
    seen.add(attempt.id);
    const scored={...attempt,score:percent(attempt.correct,attempt.total)};
    if(byDay.has(identity(attempt))) byDay.get(identity(attempt)).push(scored);
    else archivedAttempts.push(scored);
  }
  const conceptStats = new Map();
  let correct=0,total=0,firstCorrect=0,firstTotal=0,attemptedDays=0;
  const daySummaries = days.map(day=>{
    const ordered = byDay.get(identity(day)).sort(attemptOrder);
    const first = ordered[0] || null, latest = ordered.at(-1) || null;
    const best = ordered.reduce((highest,attempt)=>!highest || attempt.score>highest.score ? attempt : highest,null);
    if (latest) {
      attemptedDays++;
      correct+=latest.correct;total+=latest.total;
      firstCorrect+=first.correct;firstTotal+=first.total;
      // Old results remain part of earned score history. Do not classify
      // today's concept tags from answers to superseded questions.
      if (day.revision && latest.revision === day.revision) try {
        const result = scoreQuiz(day,latest.answers);
        result.results.forEach((entry,i) => {
          for (const id of day.questions[i].concepts) {
            if (!conceptStats.has(id)) conceptStats.set(id,{id,incorrect:0,total:0});
            const stat = conceptStats.get(id);
            stat.total++;
            if (!entry.correct) stat.incorrect++;
          }
        });
      } catch { /* a malformed local snapshot never hides the dashboard */ }
    }
    return {day:day.day,...(day.dayId&&{dayId:day.dayId}),first,latest,best,attempts:ordered};
  });
  const concepts = Array.from(conceptStats.values()).filter(c=>c.incorrect>0)
    .sort((a,b)=>b.incorrect-a.incorrect || b.incorrect/b.total-a.incorrect/a.total || a.id.localeCompare(b.id));
  return {correct,total,score:percent(correct,total),attemptedDays,totalDays:days.length,
    firstCorrect,firstTotal,firstScore:percent(firstCorrect,firstTotal),days:daySummaries,concepts,archivedAttempts:archivedAttempts.sort(attemptOrder)};
}
