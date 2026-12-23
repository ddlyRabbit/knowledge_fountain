import {
  QUIZ_PACK_PATH, QUIZ_ATTEMPTS_PATH, validateQuizDay, prepareQuizPack, quizWireBody, quizWireDigest,
  canonicalQuizJSON, quizDayRevision, gradeQuizAttempt, validateAttemptIdentity,
  MAX_QUIZ_PACK_BYTES, MAX_QUIZ_DAY_BYTES, MAX_QUIZ_DAY_QUESTIONS,
} from "../../quiz.mjs";
import { isPrivateCourseId } from "./private-courses.mjs";

// Separate from user_state and course_state. Old clients may continue
// replacing those whole-document records without losing assessment history.
export { QUIZ_SCHEMA } from "./quiz-schema.mjs";
export { QUIZ_PACK_PATH, QUIZ_ATTEMPTS_PATH };

const SELECT_ATTEMPT = `SELECT id,day,day_id,revision,started,submitted,answers,correct,total
  FROM quiz_attempts WHERE uid=? AND course=?`;
const PAGE_SIZE = 250;
const ATTEMPT_BYTES = 16 * 1024;
// Allow hundreds of retakes per day, bound runaway authenticated write abuse.
const MAX_DAILY_WRITES = 1000;
const DAY_MS = 86400000;
const REVISION = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const encoder = new TextEncoder();

function expectedDays(course) {
  return course.plan.days.map(d=>({num:d.num,n:d.n}));
}
function fromRow(row) {
  if (!row) return null;
  return {id:row.id,day:row.day,dayId:row.day_id,revision:row.revision,startedAt:row.started,
    submittedAt:row.submitted,answers:JSON.parse(row.answers),correct:row.correct,total:row.total,
    score:100*row.correct/row.total,timeTakenSeconds:Math.round((row.submitted-row.started)/1000)};
}

async function boundedAttemptJSON(req) {
  if (!req.body) return {status:400};
  if (req.headers.has("Content-Length") && Number(req.headers.get("Content-Length")) > ATTEMPT_BYTES)
    return {status:413};
  const reader = req.body.getReader(), decoder = new TextDecoder("utf-8",{fatal:true});
  let text="", bytes=0;
  try {
    for (;;) {
      const result=await reader.read();
      if (result.done) break;
      bytes+=result.value.byteLength;
      if (bytes>ATTEMPT_BYTES) {
        void reader.cancel().catch(()=>{});
        return {status:413};
      }
      text+=decoder.decode(result.value,{stream:true});
    }
    return {body:JSON.parse(text+decoder.decode())};
  } catch {
    void reader.cancel().catch(()=>{});
    return {status:400};
  } finally { reader.releaseLock(); }
}

let publicWiresPromise;
function loadPublicWires() {
  // Keep authoring data off the home/progress/OAuth hot path. The bundled
  // reviewed artifact contains compact strings, no eager question graph.
  return publicWiresPromise ||= import("../published/quiz-packs.mjs").then(mod=>mod.publicQuizWires);
}
export function quizHandlers({json,err}, packs, injectedWires) {
  // Cache only immutable public source packs validated against the *actual*
  // current public catalog. Every private pack is read after current access.
  const cachedPublic = new WeakMap(), cachedPrivate = new Map();
  const archived = new WeakMap(), serialized = new WeakMap();
  function respondWire(env,req,body,courseId,user) {
    const headers=new Headers(json(env,req,null).headers);
    if (!user && !isPrivateCourseId(courseId)) headers.set("Cache-Control","public,max-age=60,must-revalidate");
    headers.set("X-Content-Type-Options","nosniff");
    return new Response(req.method==="HEAD"?null:body,{headers});
  }
  function respondPack(env,req,pack,user) {
    let body=serialized.get(pack);
    if (body===undefined) { body=JSON.stringify(pack);serialized.set(pack,body); }
    return respondWire(env,req,body,pack.courseId,user);
  }
  async function checkedPublicWire(course,entry) {
    if (!entry || !Array.isArray(entry.days) || typeof entry.digest!=="string" || !REVISION.test(entry.digest)) return null;
    const expected=expectedDays(course), identities=new Map(expected.map(d=>[d.num,d.n]));
    if (entry.days.length!==expected.length || new Set(entry.days.map(d=>d.day)).size!==entry.days.length ||
        !entry.days.every((d,i)=>d.day===expected[i].num && identities.get(d.day)===d.dayId && typeof d.revision==="string" &&
          REVISION.test(d.revision) && typeof d.body==="string")) return null;
    let bytes=0;
    for (const day of entry.days) {
      const size=encoder.encode(day.body).byteLength;
      bytes+=size;
      if(size>MAX_QUIZ_DAY_BYTES || bytes>MAX_QUIZ_PACK_BYTES) return null;
    }
    const body=quizWireBody(course.id,entry.days);
    // Exact compact bytes produced by --public were fully schema-validated
    // and hashed. --check verifies source, digests and artifact in CI. Reject
    // a mismatched wire here without re-parsing hundreds of questions; the
    // client independently validates schema/day hashes and scoring verifies
    // the exact selected day hash against authoritative content.
    if (encoder.encode(body).byteLength>MAX_QUIZ_PACK_BYTES ||
        await quizWireDigest(course.id,entry.days,body)!==entry.digest) return null;
    // Injected fixture wires are not trusted generated build assets: validate
    // their full object shape and each content digest too.
    if (injectedWires) {
      const parsed=await prepareQuizPack(JSON.parse(body),{courseId:course.id,expectedDays:expected});
      if (!parsed.days.every((d,i)=>d.revision===entry.days[i].revision && d.dayId===entry.days[i].dayId)) return null;
    }
    return {courseId:course.id,days:entry.days,body};
  }
  function publicEntry(course) {
    if (!course || isPrivateCourseId(course.id)) return null;
    let pending=cachedPublic.get(course);
    if (!pending) {
      pending=Promise.resolve().then(async()=>{
        if (packs) {
          // Offline test/fixture injection still validates the entire schema
          // and every actual day digest, rather than trusting fixture metadata.
          if (!Object.hasOwn(packs,course.id)) return null;
          const pack=await prepareQuizPack(packs[course.id],{courseId:course.id,expectedDays:expectedDays(course)});
          const days=pack.days.map(d=>({day:d.day,dayId:d.dayId,revision:d.revision,body:JSON.stringify(d)}));
          return {courseId:course.id,days,body:quizWireBody(course.id,days)};
        }
        const wires=injectedWires || await loadPublicWires();
        return Object.hasOwn(wires,course.id)?checkedPublicWire(course,wires[course.id]):null;
      }).catch(()=>null);
      cachedPublic.set(course,pending);
    }
    return pending;
  }
  async function currentPack(env,course) {
    const row = await env.DB.prepare(
      "SELECT revision,payload FROM private_quiz_packs WHERE course=? ORDER BY updated DESC,revision DESC LIMIT 1"
    ).bind(course.id).first();
    if (!row || typeof row.payload!=="string" || row.payload.length>MAX_QUIZ_PACK_BYTES) return null;
    const key=JSON.stringify(expectedDays(course)), cached=cachedPrivate.get(course.id);
    // The course access check and D1 pointer read are NEVER cached. Revision
    // snapshots are immutable (operator import uses INSERT OR IGNORE), so
    // after checking index identity we can reuse the already validated pack.
    if (cached?.revision===row.revision && cached.payload===row.payload && cached.expected===key)
      return cached.pack;
    try {
      const index=JSON.parse(row.payload);
      if (index?.schemaVersion!==1 || index.courseId!==course.id || !Array.isArray(index.days) ||
          index.days.length<1 || index.days.length>400 ||
          !index.days.every(d=>Number.isSafeInteger(d?.day)&&d.day>=1&&d.day<=400&&
            typeof d.revision==="string"&&REVISION.test(d.revision))) return null;
      const expected=expectedDays(course), identities=new Map(expected.map(d=>[d.num,d.n]));
      if (index.days.length!==expected.length || new Set(index.days.map(d=>d.day)).size!==index.days.length ||
          !index.days.every((d,i)=>d.day===expected[i].num && identities.has(d.day))) return null;
      const revisions=new Map();
      let storedBytes=0;
      for (let offset=0;offset<index.days.length;offset+=40) {
        const ids=index.days.slice(offset,offset+40);
        const result=await env.DB.prepare(
          "SELECT day,revision,payload FROM quiz_day_revisions WHERE course=? AND (day,revision) IN (VALUES "+
          ids.map(()=>"(?,?)").join(",")+")"
        ).bind(course.id,...ids.flatMap(d=>[d.day,d.revision])).all();
        for (const item of result.results||[]) {
          if (typeof item.payload!=="string") return null;
          const bytes=encoder.encode(item.payload).byteLength;
          storedBytes+=bytes;
          if(bytes>MAX_QUIZ_DAY_BYTES || storedBytes>MAX_QUIZ_PACK_BYTES) return null;
          const data=JSON.parse(item.payload);
          // The guarded SQL publisher validated the full question schema and
          // hashes; only immutable day rows are eligible here. Check current
          // stable identity, bounds and basic markers without revalidating
          // every source URL/option on a cold private request.
          if (data?.day!==item.day || data?.dayId!==identities.get(item.day) || data?.revision!==item.revision ||
              !Number.isSafeInteger(data.durationSeconds) || data.durationSeconds<300 || data.durationSeconds>3600 ||
              !Array.isArray(data.questions) || data.questions.length<1 || data.questions.length>MAX_QUIZ_DAY_QUESTIONS)
            return null;
          revisions.set(item.day+":"+item.revision,{data,payload:item.payload});
        }
      }
      const ordered=index.days.map(item=>{
        const snapshot=revisions.get(item.day+":"+item.revision);
        if (!snapshot) throw Error("Missing private quiz revision");
        return snapshot;
      });
      // Avoid parsing and stringifying all questions again per request.
      // Browser/native verify the complete schema and hashes on receipt;
      // the Worker always rehashes the selected exact day before grading.
      const pack={schemaVersion:1,courseId:course.id,days:ordered.map(row=>row.data)};
      const body='{"schemaVersion":1,"courseId":'+JSON.stringify(course.id)+',"days":['+
        ordered.map(row=>row.payload).join(",")+']}';
      if (encoder.encode(body).byteLength>MAX_QUIZ_PACK_BYTES) return null;
      serialized.set(pack,body);
      if (cachedPrivate.size>=12 && !cachedPrivate.has(course.id))
        cachedPrivate.delete(cachedPrivate.keys().next().value);
      cachedPrivate.set(course.id,{revision:row.revision,payload:row.payload,expected:key,pack});
      return pack;
    } catch { return null; }
  }

  // Before a signed-in learner receives questions, keep exact immutable day
  // revisions for offline submissions and cross-device review after edits.
  // Query the currently requested hashes before writing; repeating GETs
  // incurs no repeated D1 writes. Snapshot rows contain no user information.
  async function archivePack(env,pack) {
    let ready=archived.get(env.DB);
    if (!ready) { ready=new WeakSet();archived.set(env.DB,ready); }
    if (ready.has(pack)) return;
    for (let offset=0;offset<pack.days.length;offset+=50) {
      const days = pack.days.slice(offset,offset+50);
      const ids = days.map(day=>day.revision);
      const existing = await env.DB.prepare(
        "SELECT day,revision FROM quiz_day_revisions WHERE course=? AND revision IN ("+
        ids.map(()=>"?").join(",")+")"
      ).bind(pack.courseId,...ids).all();
      const seen = new Set((existing.results||[]).map(row=>row.day+":"+row.revision));
      const missing = days.filter(day=>!seen.has(day.day+":"+day.revision));
      if (missing.length) {
        await env.DB.batch(missing.map(day=>env.DB.prepare(
          "INSERT OR IGNORE INTO quiz_day_revisions (course,day,revision,payload) VALUES (?,?,?,?)"
        ).bind(pack.courseId,day.day,day.revision,(typeof day.body==="string"?day.body:JSON.stringify(day)))));
      }
    }
    ready.add(pack);
  }
  async function historicalDay(env,course,day,revision) {
    // The caller checked course authorization even for a withdrawn revision.
    const activated = isPrivateCourseId(course.id) ? `
      AND EXISTS (SELECT 1 FROM private_quiz_packs p, json_each(CASE WHEN json_valid(p.payload) THEN p.payload ELSE '{}' END,'$.days') d
        WHERE p.course=r.course AND json_extract(d.value,'$.day')=r.day
        AND json_extract(d.value,'$.revision')=r.revision)` : "";
    const row = await env.DB.prepare(
      "SELECT r.payload FROM quiz_day_revisions r WHERE r.course=? AND r.day=? AND r.revision=?"+activated
    ).bind(course.id,day,revision).first();
    if (!row || typeof row.payload!=="string" || row.payload.length > MAX_QUIZ_DAY_BYTES ||
        encoder.encode(row.payload).byteLength>MAX_QUIZ_DAY_BYTES) return null;
    try {
      const data = validateQuizDay(JSON.parse(row.payload));
      if (data.day!==day || data.revision!==revision || await quizDayRevision(data)!==revision) return null;
      return data;
    } catch { return null; }
  }
  async function resolveDay(env,course,day,revision) {
    // The archived author's revision is authoritative even if today's lesson
    // was edited or no longer carries a quiz.
    const previous = await historicalDay(env,course,day,revision);
    if (previous) return previous;
    try {
      const pack=isPrivateCourseId(course.id)?await currentPack(env,course):await publicEntry(course);
      const snapshot=pack?.days.find(d=>d.day===day&&d.revision===revision);
      if (!snapshot) return null;
      const current=typeof snapshot.body==="string"?JSON.parse(snapshot.body):snapshot;
      if (current.day!==day || current.dayId!==snapshot.dayId || current.revision!==revision ||
          await quizDayRevision(current)!==revision) return null;
      await archivePack(env,{courseId:course.id,days:[snapshot]});
      return current;
    } catch { return null; }
  }

  async function getPack(env,req,course,user=null) {
    if (req.method!=="GET" && req.method!=="HEAD")
      return err(env,req,405,"Method not allowed.");
    if (!course) return err(env,req,404,"Quiz unavailable.");
    const url = new URL(req.url);
    const day = url.searchParams.getAll("day"), revision = url.searchParams.getAll("revision");
    const historical = day.length>0 || revision.length>0;
    if (historical) {
      if (!user) return err(env,req,401,"Sign in to review past quiz revisions.");
      if (day.length!==1 || !/^([1-9][0-9]{0,2})$/.test(day[0]) || Number(day[0])>400 ||
          revision.length!==1 || !REVISION.test(revision[0])) return err(env,req,400,"Invalid quiz revision.");
      const data = await resolveDay(env,course,Number(day[0]),revision[0]);
      if (!data) return err(env,req,404,"Quiz revision unavailable.");
      return respondPack(env,req,{schemaVersion:1,courseId:course.id,days:[data]},user);
    }
    if (!isPrivateCourseId(course.id)) {
      const entry=await publicEntry(course);
      if (!entry) return err(env,req,404,"No quiz published for this course.");
      if (user && req.method==="GET") await archivePack(env,entry);
      return respondWire(env,req,entry.body,entry.courseId,user);
    }
    const pack=await currentPack(env,course);
    if (!pack) return err(env,req,404,"No quiz published for this course.");
    return respondPack(env,req,pack,user);
  }

  async function getAttempts(env,req,user,course) {
    const cursor = new URL(req.url).searchParams.getAll("after");
    if (cursor.length>1 || (cursor.length && !UUID.test(cursor[0])))
      return err(env,req,400,"Invalid attempt cursor.");
    // Append-only; cursors hide other accounts' existence and don't rely
    // on client timestamps. Retries of a complete traversal reconcile
    // inserts whose ID sorts before a cursor.
    const rows = (await env.DB.prepare(SELECT_ATTEMPT+" AND id>? ORDER BY id LIMIT ?")
      .bind(user.id,course.id,cursor[0]||"",PAGE_SIZE+1).all()).results||[];
    return json(env,req,{attempts:rows.slice(0,PAGE_SIZE).map(fromRow),
      nextCursor:rows.length>PAGE_SIZE?rows[PAGE_SIZE-1].id:null});
  }

  async function submitAttempt(env,req,user,course) {
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")||""))
      return err(env,req,415,"Submit a JSON quiz attempt.");
    const parsed = await boundedAttemptJSON(req);
    if (parsed.status) return err(env,req,parsed.status,parsed.status===413?"Quiz submission is too large.":"Invalid quiz submission.");
    let input;
    try { input=validateAttemptIdentity(parsed.body); }
    catch { return err(env,req,400,"Invalid quiz submission."); }
    // Keep obviously impossible future times out of aggregates. Small clock
    // drift is harmless and long-offline older attempts are accepted.
    if (input.startedAt>Date.now()+5*60*1000 || input.submittedAt>Date.now()+5*60*1000)
      return err(env,req,400,"Quiz timestamps are in the future.");
    const day = await resolveDay(env,course,input.day,input.revision);
    if (!day) return err(env,req,409,"This quiz revision is no longer available for sync. Keep your local result.");
    let result;
    try { result = gradeQuizAttempt(day,input); }
    catch { return err(env,req,400,"Invalid quiz answers."); }

    // Re-read on conflict; retries return the original grading only for the
    // exact same attempt and never overwrite a prior submission. Rate limit
    // and insert in one SQL statement to avoid concurrency bypass.
    const db=env.DB, received=Date.now(), answers=canonicalQuizJSON(result.answers);
    const saved = await db.prepare(
      `INSERT INTO quiz_attempts(uid,course,id,day,day_id,revision,started,submitted,received,answers,correct,total)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?
        WHERE (SELECT COUNT(*) FROM quiz_attempts WHERE uid=? AND received>?)<?
        ON CONFLICT(uid,course,id) DO NOTHING
        RETURNING id,day,day_id,revision,started,submitted,answers,correct,total`
    ).bind(user.id,course.id,result.id,result.day,result.dayId,result.revision,result.startedAt,result.submittedAt,
      received,answers,result.correct,result.total,user.id,received-DAY_MS,MAX_DAILY_WRITES).first();
    if (saved) return json(env,req,{attempt:fromRow(saved)},201);
    const prior = await db.prepare(SELECT_ATTEMPT+" AND id=?").bind(user.id,course.id,result.id).first();
    if (!prior) return err(env,req,429,"Too many quiz submissions today. Keep this attempt and retry later.");
    const existing=fromRow(prior);
    const equal=existing.day===result.day && existing.dayId===result.dayId && existing.revision===result.revision &&
      existing.startedAt===result.startedAt && existing.submittedAt===result.submittedAt &&
      canonicalQuizJSON(existing.answers)===answers && existing.correct===result.correct &&
      existing.total===result.total;
    if (!equal) return err(env,req,409,"This attempt ID has already been used.");
    return json(env,req,{attempt:existing});
  }

  return {
    getPack,
    async attempts(env,req,user,course) {
      if (!course) return err(env,req,404,"Unknown course.");
      if (!user) return err(env,req,401,"Not signed in.");
      if (req.method==="GET") return getAttempts(env,req,user,course);
      if (req.method==="POST") return submitAttempt(env,req,user,course);
      return err(env,req,405,"Method not allowed.");
    },
  };
}
