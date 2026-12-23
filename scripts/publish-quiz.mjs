// Reviewed question content is independent of the normal course catalog.
// Public packs become static imports after validation. Private packs and
// generated SQL stay outside the public checkout; this script never contacts
// D1 or applies SQL. See QUIZZES.md for the publication process.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { prepareQuizPack, canonicalQuizJSON, quizWireDigest, MAX_QUIZ_DAY_BYTES } from "../quiz.mjs";
import { QUIZ_SCHEMA } from "../worker/src/quiz-schema.mjs";
import { validateHostedCourse } from "../course-catalog.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const artifact = resolve(root,"worker/published/quiz-packs.mjs");
const directory = resolve(root,"quizzes");
const expected = course => course.plan.days.map(day=>({num:day.num,n:day.n}));
const jsonFile = async path => JSON.parse(await readFile(path,"utf8"));
const quote = value => "'" + String(value).replaceAll("'","''") + "'";
function guard(condition,message){ if(!condition) throw Error(message); }

// Stamp only stable day IDs; no learner content changes. If an existing
// authoring ID is wrong, fail rather than silently remap it.
export function addQuizDayIds(pack,course) {
  const days = new Map(expected(course).map(day=>[day.num,day.n]));
  if (pack.courseId!==course.id) throw Error("Question pack/course mismatch");
  return {...pack,days:pack.days.map(day=>{
    const identity=days.get(day.day);
    guard(identity,"Unknown lesson day "+day.day);
    guard(!Object.hasOwn(day,"dayId") || day.dayId===identity,"Quiz day identity changed: "+day.day);
    return {...day,dayId:identity};
  })};
}

// Check source association independently of the answer key. Presentation
// fragments/timestamps and YouTube playlist metadata may differ, but a source
// must refer to a resource actually assigned on this day, not a later lecture
// or the repository homepage instead of an assigned exercise.
const siteOrigin="https://learn.societyofmind.co";
function normalizedSource(raw) {
  try {
    const url=new URL(raw.replaceAll("&amp;","&"),siteOrigin);
    if (["youtube.com","www.youtube.com","youtu.be","m.youtube.com"].includes(url.hostname)) {
      const id=url.hostname==="youtu.be"?url.pathname.split("/")[1]:url.searchParams.get("v");
      if (id) return "youtube:"+id;
    }
    url.hash="";
    for (const key of [...url.searchParams.keys()])
      if(key.startsWith("utm_") || ["page","t"].includes(key))url.searchParams.delete(key);
    url.searchParams.sort();
    return url.origin+url.pathname.replace(/\/$/,"")+url.search;
  } catch { return null; }
}
function assignedLinks(value,out) {
  if (typeof value==="string") {
    const capture=raw=>{const key=normalizedSource(raw);if(key)out.add(key);};
    for(const match of value.matchAll(/href=["']([^"'<>]+)["']/gi))capture(match[1]);
    for(const match of value.matchAll(/https?:\/\/[^\s"'<>]+/g)){
      capture(match[0]);capture(match[0].replace(/[),;.]$/,""));
    }
    if(/^\/(?!\/)/.test(value)&&!/[\s<>]/.test(value))capture(value);
  } else if(value&&typeof value==="object") for(const child of Object.values(value))assignedLinks(child,out);
}
function isExactDayLink(source,course,day) {
  // Inline Build/Practice material without a separate reading URL can be
  // referenced via its actual day route (not a generic course front page).
  try {
    const url=new URL(source,siteOrigin);
    if (url.origin!==siteOrigin || url.hash!=="#/day/"+day.num) return false;
    const path=decodeURIComponent(url.pathname).replace(/index\.html$/,"");
    const isPrivate=course.id.startsWith("private-");
    if (isPrivate ? path!=="/c++/" || url.searchParams.getAll("course").length!==1 || url.searchParams.get("course")!==course.id : path!==course.path) return false;
    const params=[...url.searchParams.keys()].filter(k=>!(isPrivate&&k==="course"));
    if (!params.length) return true;
    if (params.length!==1 || params[0]!=="item") return false;
    // Allow the same exact stable Build/Practice item links as the study
    // viewer; never allow an arbitrary selector or a removed/other day item.
    const item=url.searchParams.get("item");
    return ["build","problems"].some(section=>[day[section]].flat().some((value,i)=>
      Boolean(value)&&item==="d"+day.n+"-"+section+"-"+(day.slots?.[section]?.[i]??i)));
  } catch { return false; }
}
export function validateQuestionSources(pack,course) {
  for (const quiz of pack.days) {
    const day=course.plan.days.find(d=>d.num===quiz.day);
    guard(day,"Source association: missing course day "+quiz.day);
    const urls=new Set();
    for (const concept of day.concepts||[])
      ["read","readOptions","watch","watchSteps","fallback"].forEach(key=>assignedLinks(concept[key],urls));
    const resources=["videos","build","depth","refs","problems","done"];
    resources.forEach(key=>assignedLinks(day[key],urls));
    for (const question of quiz.questions)
      guard(urls.has(normalizedSource(question.source.url)) || isExactDayLink(question.source.url,course,day),
        "Source not assigned on "+course.id+" day "+quiz.day+" question "+question.id);
  }
}

export async function privateQuizSQL(rawPack,course) {
  validateHostedCourse(course,{maxBooks:100});
  guard(/^private-[a-z0-9][a-z0-9-]{0,30}$/.test(course.id) && course.status==="available",
    "Private quiz import requires an available private course manifest");
  const pack=await prepareQuizPack(addQuizDayIds(rawPack,course),{courseId:course.id,expectedDays:expected(course)});
  validateQuestionSources(pack,course);
  const courseId=quote(course.id);
  const index={schemaVersion:1,courseId:course.id,days:pack.days.map(day=>({day:day.day,revision:day.revision}))};
  const payload=canonicalQuizJSON(index);
  const digest=createHash("sha256").update(payload).digest("hex");
  // Exact, immutable day snapshots prevent losing history after updates.
  // A D1 SQL statement is limited in bytes; cap each day to 40 KiB before
  // SQL quoting, then verify every actual statement stays below 100 KiB.
  const statements=[
    "-- Private Learn quiz data. Do not commit or publish this file.",
    "-- Apply only after the quiz Worker has been deployed.",
    ...QUIZ_SCHEMA.map(sql=>sql+";"),
    ...pack.days.map(day=>{
      const json=canonicalQuizJSON(day);
      guard(Buffer.byteLength(json)<=MAX_QUIZ_DAY_BYTES,"Oversize quiz day");
      return `INSERT OR IGNORE INTO quiz_day_revisions(course,day,revision,payload)
  SELECT ${courseId},${day.day},${quote(day.revision)},${quote(json)}
  WHERE EXISTS (SELECT 1 FROM private_courses WHERE id=${courseId});`;
    })
  ];
  // Each source day is staged separately (well below D1 statement limits),
  // then semantically compared with current D1. SQLite json_tree fullkey
  // and atomic values compare independent of whitespace and object order.
  // Arrays retain their order via fullkey paths; integer/real equivalents
  // are compared as the same JSON number.
  for (const day of course.plan.days) {
    // Current Concept Mind tags are stored in topics and may change without
    // changing the assigned lesson/exercises. The substantive day fields
    // (including actual concepts, sources, Build and Depth) must match.
    const {topics,...curriculum}=day;
    const reviewed=canonicalQuizJSON(curriculum);
    statements.push(`INSERT INTO private_quiz_import_guards(course,pack_revision,day,payload,snapshot)
  SELECT ${courseId},${quote(digest)},${day.num},${quote(reviewed)},${quote(canonicalQuizJSON(pack.days.find(d=>d.day===day.num)))}
  WHERE EXISTS (SELECT 1 FROM private_courses WHERE id=${courseId})
  ON CONFLICT(course,pack_revision,day) DO UPDATE SET payload=excluded.payload,snapshot=excluded.snapshot;`);
  }
  const entries = value => `SELECT fullkey,CASE WHEN type IN ('integer','real') THEN 'number' ELSE type END,atom FROM json_tree(${value})`;
  const activationGuard=`c.id=${courseId}
    AND json_array_length(c.manifest,'$.plan.days')=${pack.days.length}
    AND NOT EXISTS (
      SELECT 1 FROM json_each(${quote(payload)},'$.days') expected
      WHERE NOT EXISTS (
        SELECT 1 FROM private_quiz_import_guards g, json_each(c.manifest,'$.plan.days') actual
        WHERE g.course=${courseId} AND g.pack_revision=${quote(digest)}
          AND g.day=json_extract(expected.value,'$.day')
          AND json_extract(actual.value,'$.num')=g.day
          AND NOT EXISTS (${entries("json_remove(actual.value,'$.topics')")} EXCEPT ${entries('g.payload')})
          AND NOT EXISTS (${entries('g.payload')} EXCEPT ${entries("json_remove(actual.value,'$.topics')")})
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM json_each(${quote(payload)},'$.days') expected
      WHERE NOT EXISTS (
        SELECT 1 FROM quiz_day_revisions r JOIN private_quiz_import_guards g
        ON g.course=r.course AND g.day=r.day AND g.pack_revision=${quote(digest)}
        WHERE r.course=${courseId} AND r.day=json_extract(expected.value,'$.day')
          AND r.revision=json_extract(expected.value,'$.revision') AND r.payload=g.snapshot
      )
    )`;
  // An immutable revision may be activated again for rollback only after
  // passing the full current-curriculum guard. Use a monotonic activation
  // sequence; replay of the already-active exact revision is a no-op.
  const activeRevision=`(SELECT revision FROM private_quiz_packs WHERE course=${courseId} ORDER BY updated DESC,revision DESC LIMIT 1)`;
  statements.push(`INSERT INTO private_quiz_packs(course,revision,payload,updated)
  SELECT ${courseId},${quote(digest)},${quote(payload)},
    MAX(CAST(strftime('%s','now') AS INTEGER)*1000,COALESCE((
      SELECT MAX(p.updated)+1 FROM private_quiz_packs p WHERE p.course=${courseId}
    ),1))
  FROM private_courses c
  WHERE ${activationGuard}
  ON CONFLICT(course,revision) DO UPDATE SET updated=excluded.updated
    WHERE private_quiz_packs.payload=excluded.payload AND private_quiz_packs.updated <
      (SELECT MAX(p.updated) FROM private_quiz_packs p WHERE p.course=${courseId});`);
  statements.push(`WITH valid AS MATERIALIZED (
    SELECT 1 FROM private_courses c WHERE ${activationGuard}
      AND ${activeRevision}=${quote(digest)}
      AND EXISTS (SELECT 1 FROM private_quiz_packs p WHERE p.course=${courseId}
        AND p.revision=${quote(digest)} AND p.payload=${quote(payload)})
  )
  DELETE FROM private_quiz_import_guards WHERE course=${courseId} AND pack_revision=${quote(digest)}
    AND EXISTS (SELECT 1 FROM valid);`);
  statements.push(`SELECT requested.course,requested.revision AS requested_revision,
    p.revision AS active_revision,COALESCE(json_array_length(p.payload,'$.days'),0) AS active_days,
    CASE WHEN p.revision=requested.revision THEN
      CASE WHEN p.payload<>${quote(payload)}
        OR NOT EXISTS (SELECT 1 FROM private_courses WHERE id=requested.course)
        OR EXISTS (SELECT 1 FROM private_quiz_import_guards
          WHERE course=requested.course AND pack_revision=requested.revision)
      THEN 'ACTIVE_UNVERIFIED' ELSE 'ACTIVE' END
      ELSE 'BLOCKED' END AS status
  FROM (SELECT ${courseId} AS course,${quote(digest)} AS revision) requested
  LEFT JOIN private_quiz_packs p ON p.course=requested.course AND p.revision=${activeRevision};`);
  // Replaying the active version is idempotent; a guarded older version can
  // be reactivated. Staging a partial set exposes nothing.
  guard(statements.every(s=>Buffer.byteLength(s)<95000),"Generated private quiz SQL statement too large");
  return {sql:statements.join("\n")+"\n",courseId:course.id,revision:digest,days:index.days.length};
}

async function publicArtifact(write,stamp=false) {
  const catalog=await jsonFile(resolve(root,"worker/published/course-catalog-v1.json"));
  const courses=catalog.courses.filter(course=>course.status==="available");
  const files=(await readdir(directory,{withFileTypes:true})).filter(file=>file.name.endsWith(".json"));
  const packNames=new Set(files.map(file=>{
    guard(file.isFile(),"Public pack must be a regular JSON file");
    guard(/^[a-z][a-z0-9-]{0,39}\.json$/.test(file.name) && !file.name.startsWith("private-"),
      "Never commit private quiz content");
    return file.name.slice(0,-5);
  }));
  assert.deepEqual([...packNames].sort(),courses.map(course=>course.id).sort(),
    "Every public available course needs exactly one quiz pack; do not commit private packs.");
  const entries=[];
  let count=0;
  for (const course of courses.sort((a,b)=>a.id.localeCompare(b.id))) {
    const file=resolve(directory,course.id+".json"), raw=await jsonFile(file);
    const next=stamp?addQuizDayIds(raw,course):raw;
    const prepared=await prepareQuizPack(next,{courseId:course.id,expectedDays:expected(course)});
    validateQuestionSources(prepared,course);
    if (stamp && canonicalQuizJSON(next)!==canonicalQuizJSON(raw))
      await writeFile(file,JSON.stringify(next,null,2)+"\n");
    const days=prepared.days.map(d=>({day:d.day,dayId:d.dayId,revision:d.revision,body:JSON.stringify(d)}));
    const digest=await quizWireDigest(course.id,days);
    entries.push(`  ${JSON.stringify(course.id)}:${JSON.stringify({digest,days})}`);
    count+=prepared.days.reduce((n,day)=>n+day.questions.length,0);
  }
  const output="// Generated by scripts/publish-quiz.mjs. Only active public courses here.\n"+
    'import {quizWireBody} from "../../quiz.mjs";\n'+
    "export const publicQuizWires = Object.freeze({\n"+entries.join(",\n")+"\n});\n"+
    "// Lazy object view for offline review/test tooling. Production serves wire strings.\n"+
    "export const publicQuizPacks = Object.create(null);\n"+
    "for(const id of Object.keys(publicQuizWires)) Object.defineProperty(publicQuizPacks,id,{enumerable:true,get:()=>JSON.parse(quizWireBody(id,publicQuizWires[id].days))});\n"+
    "Object.freeze(publicQuizPacks);\n";
  if (write) await writeFile(artifact,output);
  else assert.equal(await readFile(artifact,"utf8"),output,"Run node scripts/publish-quiz.mjs --public");
  console.log("Validated public quiz packs:",courses.length,"courses,",count,"questions.");
}
async function main(args) {
  if (args.length===1 && args[0]==="--public") return publicArtifact(true);
  if (args.length===1 && args[0]==="--stamp-day-ids") return publicArtifact(true,true);
  if (args.length===1 && args[0]==="--check") return publicArtifact(false);
  if (args.length===3 && args[0]==="--private") {
    const result=await privateQuizSQL(await jsonFile(args[1]),await jsonFile(args[2]));
    process.stdout.write(result.sql); // Keep stderr clean, do not spill private data.
    console.error("Prepared private course",result.courseId,result.days,"days; revision",result.revision);
    return;
  }
  throw Error("Usage: --public | --check | --stamp-day-ids | --private PACK_JSON COURSE_MANIFEST_JSON");
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))
  await main(process.argv.slice(2));
