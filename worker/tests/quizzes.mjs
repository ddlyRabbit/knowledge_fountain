import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
  validateQuizPack, prepareQuizPack, scoreQuiz, gradeQuizAttempt, aggregateQuiz,
  parseQuizNumber, canonicalQuizJSON, quizDayRevision, quizWireDigest,
} from "../../quiz.mjs";
import { privateQuizSQL, validateQuestionSources } from "../../scripts/publish-quiz.mjs";
import { sha256Hex } from "../src/s3.js";
import { createWorker } from "../src/index.js";
import published from "../published/course-catalog-v1.json" with { type:"json" };

const source={label:"Fixture learning material",url:"https://learn.societyofmind.co/python-robotics/"};
function quizQuestion(id, type="mcq") {
  const base={id,type,prompt:"Fixture question: calculate or choose.",explanation:"Fixture explanation.",source,concepts:["fixture-concept"]};
  return type==="mcq"?{...base,options:["a","b","c","d"].map(id=>({id,text:id})),correctOption:"b"}
    : {...base,answer:2,tolerance:.1,units:"m"};
}
function quizDay(day, stable="fixture-"+day) {
  return {day,dayId:stable,durationSeconds:900,
    questions:[quizQuestion("q"+day),quizQuestion("n"+day,"numeric")]};
}
function quizPack(course) {
  return {schemaVersion:1,courseId:course.id,days:course.plan.days.map(day=>{
    const quiz=quizDay(day.num,day.n);
    const url=day.concepts[0].read||day.concepts[0].watch;
    quiz.questions.forEach(question=>{question.source={label:"Fixture assigned lesson",url};});
    return quiz;
  })};
}
function bad(raw,change) {
  const copy=structuredClone(raw); change(copy);
  assert.throws(()=>validateQuizPack(copy),TypeError);
}
const simple={schemaVersion:1,courseId:"cpp",days:[quizDay(1),quizDay(2)]};
const checked=await prepareQuizPack(simple,{courseId:"cpp",expectedDays:[{num:1,n:"fixture-1"},{num:2,n:"fixture-2"}]});
const day=checked.days[0];
assert.match(day.revision,/^[a-f0-9]{64}$/);
assert.equal(day.revision,await quizDayRevision(JSON.parse(canonicalQuizJSON(day))));
const changed=structuredClone(day);
changed.questions[0].correctOption="c";
assert.notEqual(await quizDayRevision(changed),day.revision);
await assert.rejects(prepareQuizPack({...checked,days:[changed,checked.days[1]]}),/digest/);
assert.throws(()=>validateQuizPack(simple,{expectedDays:[{num:1,n:"different"},{num:2,n:"fixture-2"}]}),/coverage/);
bad(simple,p=>p.extra="wrong");
bad(simple,p=>p.courseId="other/course");
bad(simple,p=>p.days[0].durationSeconds=1);
bad(simple,p=>p.days[0].questions[0].options.pop());
bad(simple,p=>p.days[0].questions[0].options[1].id="a");
bad(simple,p=>p.days[0].questions[0].options[1].text="a");
bad(simple,p=>p.days[0].questions[0].correctOption="missing");
bad(simple,p=>p.days[0].questions[1].tolerance=-1);
bad(simple,p=>p.days[0].questions[1].answer=NaN);
bad(simple,p=>p.days[0].questions[1].options=[]);
bad(simple,p=>p.days[0].questions[0].id="__proto__");
bad(simple,p=>p.days[0].questions[0].source.url="javascript:alert(1)");
bad(simple,p=>p.days[0].questions[0].source.url="//evil.example");
bad(simple,p=>p.days[0].questions[0].source.url="https://user:pass@evil.example");
bad(simple,p=>p.days[0].questions[0].source.url="https://foo.example/\n");
bad(simple,p=>p.days[0].questions[0].concepts=[]);
bad(simple,p=>p.days[0].questions[0].concepts=["x","x"]);
bad(simple,p=>p.days[1].day=p.days[0].day);
bad(simple,p=>p.days.reverse());
bad(simple,p=>p.days[1].dayId=p.days[0].dayId);
bad(simple,p=>p.days[1].questions[0].id=p.days[0].questions[0].id);
bad(simple,p=>p.days[0].questions[0].prompt="x".repeat(4001));

for (const [input,expected] of [["  +2.1 ",2.1],[".5e1",5],["1.",1],[-2,-2],["-0", -0],["0e-999",0]]) {
  assert.equal(parseQuizNumber(input),expected);
}
for (const input of ["","--1","2m","0x2","1,2","Infinity","NaN","1e","","1e999","1e-999","-1e-999",true,{},null])
  assert.equal(parseQuizNumber(input),null);
assert.equal(scoreQuiz(day,{q1:"b",n1:"2.1"}).score,100,"upper decimal tolerance boundary");
assert.equal(scoreQuiz(day,{q1:"b",n1:"1.9"}).score,100,"lower decimal tolerance boundary");
assert.equal(scoreQuiz(day,{q1:"b",n1:"2.10001"}).score,50,"outside tolerance");
assert.equal(scoreQuiz(day,{q1:"a",n1:1.91}).correct,1);
assert.equal(scoreQuiz(day,{}).score,0);
assert.deepEqual(scoreQuiz(day,{n1:" "}).results.map(r=>r.answered),[false,false]);
assert.deepEqual(scoreQuiz(day,{n1:"2m"}).results.map(r=>r.answered),[false,true]);
assert.throws(()=>scoreQuiz(day,{q1:"no such option"}),/option/);
assert.throws(()=>scoreQuiz(day,{n999:"1"}),/unknown/);
assert.throws(()=>scoreQuiz(day,JSON.parse('{"__proto__":"a"}')),/unknown/);
const tiny=structuredClone(day);tiny.questions[1].answer=1e-12;tiny.questions[1].tolerance=1e-15;
assert.equal(scoreQuiz(tiny,{n1:"1.0005e-12"}).correct,1);
assert.equal(scoreQuiz(tiny,{n1:"1.002e-12"}).correct,0);
const exact=structuredClone(day);exact.questions[1].answer=0;exact.questions[1].tolerance=0;
assert.equal(scoreQuiz(exact,{n1:"0"}).correct,1);
assert.equal(scoreQuiz(exact,{n1:"1e-40"}).correct,0);
assert.equal(scoreQuiz(exact,{n1:"1e-999"}).correct,0,"underflowed nonzero is not an exact zero");

const now=Date.now(), start=now-900000;
function submission(d=day,answers={q1:"b",n1:"2"},startedAt=start,submittedAt=start+30000) {
  return {id:randomUUID(),day:d.day,revision:d.revision,startedAt,submittedAt,answers};
}
const early=gradeQuizAttempt(day,submission());
assert.equal(early.score,100); assert.equal(early.timeTakenSeconds,30); assert.equal(early.dayId,"fixture-1");
const timeout=gradeQuizAttempt(day,submission(day,{},start,now+10000));
assert.equal(timeout.submittedAt,start+900000); assert.equal(timeout.timeTakenSeconds,900);
assert.throws(()=>gradeQuizAttempt(day,{...submission(),score:100}),/fields/);
assert.throws(()=>gradeQuizAttempt(day,submission(day,{},start,start-1)),/timestamp/);
const first=gradeQuizAttempt(day,submission(day,{q1:"a",n1:"2"},start,start+5000));
const secondDay=checked.days[1], other=gradeQuizAttempt(secondDay,submission(secondDay,{q2:"b",n2:"8"},start,start+10000));
const failedRetake=gradeQuizAttempt(day,submission(day,{q1:"a"},start,start+120000));
const aggregate=aggregateQuiz(checked.days,[early,first,other,early,failedRetake]);
assert.equal(aggregate.attemptedDays,2);assert.equal(aggregate.totalDays,2);
assert.equal(aggregate.correct,1);assert.equal(aggregate.total,4);
assert.equal(aggregate.score,25);assert.equal(aggregate.firstScore,50);
assert.equal(aggregate.days[0].best.id,early.id);
assert.equal(aggregate.days[0].latest.id,failedRetake.id);
assert.equal(aggregate.days[0].first.id,first.id);
assert.deepEqual(aggregate.concepts,[{id:"fixture-concept",incorrect:3,total:4}]);
assert.equal(aggregateQuiz(checked.days,[]).score,null);
assert.equal(aggregateQuiz(checked.days,[early]).score,100);
assert.equal(aggregateQuiz(checked.days,[early]).attemptedDays,1);
// Renumber a day while keeping its existing stable curriculum identity.
// Old submissions still belong to that day, not to the day replacing it.
const renumbered=await prepareQuizPack({...simple,days:[
  {...simple.days[1],day:1},{...simple.days[0],day:2}]});
const newSummary=aggregateQuiz(renumbered.days,[early]);
assert.equal(newSummary.days[0].latest,null);
assert.equal(newSummary.days[1].latest.id,early.id);
assert.deepEqual(newSummary.concepts,[],"do not analyse old answers using new revision tags");
const removed=aggregateQuiz([renumbered.days[0]],[early]);
assert.equal(removed.attemptedDays,0);assert.equal(removed.archivedAttempts[0].id,early.id);
console.log("PASS: strict packs, deterministic revisions, numeric scoring, early/expired timers, retakes and stable-day aggregates");

// Real SQLite statements under the Worker's request handler. No production DB
// or network and no synthetic real learner. Includes both native bearers and
// Web cookie account binding.
const sqlite=new DatabaseSync(":memory:");
let writes=0,reads=0;
const DB={
  prepare(sql) {
    function statement(args) {
      return {
        bind(...values){return statement(values);},
        async first(){reads++;if(/^INSERT/i.test(sql.trim()))writes++;return sqlite.prepare(sql).get(...args)||null;},
        async all(){reads++;return {results:sqlite.prepare(sql).all(...args)};},
        async run(){writes++;return sqlite.prepare(sql).run(...args);},
      }
    }
    return statement([]);
  },
  async batch(statements){return Promise.all(statements.map(s=>s.run()));}
};
const env={DB,LEARN_WEB_COOKIE:"1"};
const pub=structuredClone(published.courses.find(c=>c.id==="python-robotics"));
const privateCourse=structuredClone(pub);
Object.assign(privateCourse,{id:"private-quiz-fixture",path:"/private-quiz-fixture/",
  progressKey:"som-private-quiz-fixture-progress-v1"});
for(const d of privateCourse.plan.days) for(const concept of d.concepts)
  if(concept.slug) concept.read=concept.read.replace("/python-robotics/","/private-quiz-fixture/");
const publicRaw=quizPack(pub), privateRaw=quizPack(privateCourse);
validateQuestionSources(publicRaw,pub);
const incorrectSource=structuredClone(publicRaw);
incorrectSource.days[0].questions[0].source.url=pub.plan.days[1].concepts[0].read;
assert.throws(()=>validateQuestionSources(incorrectSource,pub),/not assigned/);
const inlineSource=structuredClone(publicRaw);
inlineSource.days[0].questions[0].source.url=siteOriginForTest(pub.path,1);
validateQuestionSources(inlineSource,pub);
const privateInline=structuredClone(privateRaw);
const privateBuildFixture=structuredClone(privateCourse);
const buildDay=privateBuildFixture.plan.days[0];
buildDay.build="Fixture Build exercise";
const buildIndex=[buildDay.build].flat().findIndex(Boolean);
const buildItem="d"+buildDay.n+"-build-"+(buildDay.slots?.build?.[buildIndex]??buildIndex);
const buildSource=privateInline.days.find(d=>d.day===buildDay.num).questions[0].source;
const exactBuildURL="https://learn.societyofmind.co/c++/index.html?course="+privateCourse.id+"&item="+buildItem+"#/day/"+buildDay.num;
buildSource.url=exactBuildURL;validateQuestionSources(privateInline,privateBuildFixture);
for (const url of [exactBuildURL.replace(buildItem,buildItem+"-wrong"),exactBuildURL.replace("&item=","&unknown="),exactBuildURL.replace("&item=","&item=other&item="),exactBuildURL.replace("#/day/"+buildDay.num,"#/day/999")]) {
  buildSource.url=url;
  assert.throws(()=>validateQuestionSources(privateInline,privateBuildFixture),/not assigned/);
}
function siteOriginForTest(path,day){return "https://learn.societyofmind.co"+path+"#/day/"+day;}
const preparedPub=await prepareQuizPack(publicRaw);
const oldPrivate=await prepareQuizPack(privateRaw);
const worker=createWorker([pub],{quizPacks:{[pub.id]:preparedPub}});
const siteOrigin="https://learn.societyofmind.co", apiOrigin="https://api.societyofmind.co";
const a="fixture_000000000000000001",b="fixture_000000000000000002",cookie="z".repeat(43);
const packPath=id=>"/quiz-packs/v1/"+id+".json";
const attemptPath=id=>"/courses/"+id+"/quiz-attempts";
const historyPath=(id,d)=>packPath(id)+"?day="+d.day+"&revision="+d.revision;
const fetch=(path,{host=apiOrigin,token=null,origin,headers={},method="GET",body,envOverride=env}={})=>
  worker.fetch(new Request(host+path,{method,headers:{
    ...(token&&{Authorization:"Bearer "+token}),...(origin&&{Origin:origin}),...headers},body}),envOverride);
const json=async(path,opts={})=>{const response=await fetch(path,opts);assert.equal(response.status,200);return response.json();};
const post=(path,input,opts={})=>fetch(path,{token:a,method:"POST",...opts,headers:{"Content-Type":"application/json",...opts.headers},body:JSON.stringify(input)});

// The site and signed-out app can fetch public packs before D1 is touched.
for(const host of [siteOrigin,apiOrigin]){
  const response=await fetch(packPath(pub.id),{host});
  assert.equal(response.status,200);
  assert.match(response.headers.get("Cache-Control"),/public/);
  assert.deepEqual(await response.json(),preparedPub);
  const head=await fetch(packPath(pub.id),{host,method:"HEAD"});
  assert.equal(head.status,200);assert.equal(await head.text(),"");
}
assert.equal(writes,0); assert.equal(reads,0);
// Trusted compiled artifacts bind exact bytes and day-revision metadata.
// Malformed fixture wires, even rehashed manually, fail closed in tests.
const wireDays=preparedPub.days.map(d=>({day:d.day,dayId:d.dayId,revision:d.revision,body:JSON.stringify(d)}));
const wire={digest:await quizWireDigest(pub.id,wireDays),days:wireDays};
const wireFetch=entry=>createWorker([pub],{quizWires:{[pub.id]:entry}}).fetch(
  new Request(siteOrigin+packPath(pub.id)),{DB:{prepare(){throw Error("Guest DB touched");}}});
assert.deepEqual(await (await wireFetch(wire)).json(),preparedPub);
const corruptBody=structuredClone(wire);corruptBody.days[0].body+=" ";
assert.equal((await wireFetch(corruptBody)).status,404);
const corruptKey=structuredClone(wire);corruptKey.days[0].revision="f".repeat(64);
assert.equal((await wireFetch(corruptKey)).status,404,"wire digest must bind archive metadata");
const corruptStable=structuredClone(wire);corruptStable.days[0].dayId="wrong-day";
assert.equal((await wireFetch(corruptStable)).status,404);
const rehashed=structuredClone(corruptKey);rehashed.digest=await quizWireDigest(pub.id,rehashed.days);
assert.equal((await wireFetch(rehashed)).status,404,"untrusted injected wire metadata must match actual day digest");
const rehashedBody=structuredClone(wire),malformed=JSON.parse(rehashedBody.days[0].body);
malformed.questions[0].options=[];rehashedBody.days[0].body=JSON.stringify(malformed);
rehashedBody.digest=await quizWireDigest(pub.id,rehashedBody.days);
assert.equal((await wireFetch(rehashedBody)).status,404,"malformed fixture question must fail schema even if wire rehashed");

assert.equal((await fetch(packPath(privateCourse.id),{host:siteOrigin})).status,404);
assert.equal((await fetch(packPath(privateCourse.id))).status,401);
assert.equal((await fetch(attemptPath(pub.id))).status,401);
assert.equal((await fetch(historyPath(pub.id,preparedPub.days[0]))).status,401);
assert.equal((await fetch(packPath("missing-course"))).status,404);
// Old clients can still read the public course catalog; no quiz shape injected.
const catalog=await json("/course-catalog/v1.json",{host:siteOrigin});
assert.deepEqual(Object.keys(catalog).sort(),["courses","schemaVersion"]);

for(const [id,token] of [[1,a],[2,b]]) {
  sqlite.prepare("INSERT INTO users VALUES (?,?,NULL,?,?)").run(id,"quiz-fixture"+id,0,0);
  sqlite.prepare("INSERT INTO sessions VALUES (?,?,0,?)").run(await sha256Hex(token),id,Date.now()+360000);
}
sqlite.prepare("INSERT INTO web_sessions VALUES (?,?,?)").run(await sha256Hex(cookie),1,Date.now()+360000);
sqlite.prepare("INSERT INTO private_courses VALUES (?,?)").run(privateCourse.id,JSON.stringify(privateCourse));
sqlite.prepare("INSERT INTO private_course_enrollment VALUES (?,?)").run(1,privateCourse.id);
assert.equal((await fetch(packPath(privateCourse.id),{token:a})).status,404,"not yet published");
assert.equal((await fetch(packPath(privateCourse.id),{token:b})).status,404,"not enrolled");

// Compiled private import statements fit D1's SQL limits, compare complete
// day source content semantically, and are repeat-safe.
const imported=await privateQuizSQL(privateRaw,privateCourse);
sqlite.exec(imported.sql);
const importReport=result=>sqlite.prepare(result.sql.slice(result.sql.lastIndexOf("SELECT requested.course"))).get();
const activeSequence=()=>sqlite.prepare("SELECT MAX(updated) AS n FROM private_quiz_packs WHERE course=?").get(privateCourse.id).n;
const activationCount=()=>sqlite.prepare("SELECT COUNT(*) AS n FROM private_quiz_packs WHERE course=?").get(privateCourse.id).n;
assert.equal(activationCount(),1);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM private_quiz_import_guards").get().n,0);
assert.equal(importReport(imported).status,"ACTIVE");
const initialSequence=activeSequence();
sqlite.exec(imported.sql);assert.equal(activationCount(),1);assert.equal(activeSequence(),initialSequence);
const pack=await json(packPath(privateCourse.id),{token:a,origin:siteOrigin});
assert.deepEqual(pack,oldPrivate);
assert.equal((await fetch(packPath(privateCourse.id),{token:a})).headers.get("Cache-Control"),"no-store");
assert.equal((await fetch(packPath(privateCourse.id),{token:a,origin:"https://evil.example"})).status,403);
assert.equal((await fetch(packPath(privateCourse.id),{token:a,origin:"https://ddlyrabbit.github.io"})).status,403);
assert.equal((await fetch(packPath(privateCourse.id),{host:siteOrigin,token:a})).status,404);
const cookieHeaders={Cookie:"__Host-learn-session="+cookie,"X-Learn-Account":"1"};
assert.deepEqual(await json(packPath(privateCourse.id),{origin:siteOrigin,headers:cookieHeaders}),oldPrivate);
assert.equal((await fetch(packPath(privateCourse.id),{origin:siteOrigin,headers:{...cookieHeaders,"X-Learn-Account":"2"}})).status,401);
assert.equal((await fetch(packPath(privateCourse.id),{origin:"https://evil.example",headers:cookieHeaders})).status,401);
assert.equal((await fetch(packPath(privateCourse.id),{token:b,origin:siteOrigin})).status,404);
assert.equal((await fetch(historyPath(privateCourse.id,oldPrivate.days[0]),{token:b})).status,404);
assert.equal((await fetch(historyPath(privateCourse.id,oldPrivate.days[0]),{token:a})).status,200);

// Snapshot staging without an active private pack index is invisible, even
// to an enrolled learner who knows the question digest.
const edited=structuredClone(privateRaw); edited.days[0].questions[0].correctOption="a";
const newer=await prepareQuizPack(edited);
const editedSQL=await privateQuizSQL(edited,privateCourse);
sqlite.prepare("INSERT INTO quiz_day_revisions VALUES (?,?,?,?)").run(privateCourse.id,newer.days[0].day,newer.days[0].revision,canonicalQuizJSON(newer.days[0]));
assert.equal((await fetch(historyPath(privateCourse.id,newer.days[0]),{token:a})).status,404);

// Same stable day identity and heading, but changed lesson source: exact-day
// guard must block new publication, not just compare day title and number.
const drift=structuredClone(privateCourse);drift.plan.days[0].done+=" ";
sqlite.prepare("UPDATE private_courses SET manifest=? WHERE id=?").run(JSON.stringify(drift),privateCourse.id);
sqlite.exec(editedSQL.sql);
assert.equal(activationCount(),1,"changed day should prevent publication");
assert.equal(importReport(editedSQL).status,"BLOCKED");
assert.equal(importReport(editedSQL).active_revision,imported.revision);
assert.equal((await json(packPath(privateCourse.id),{token:a})).days[0].revision,oldPrivate.days[0].revision);
assert.equal((await fetch(historyPath(privateCourse.id,newer.days[0]),{token:a})).status,404);
// Re-review the actual day, then activate. Key order and JSON whitespace
// differences do not change the curriculum semantics.
const remapped=structuredClone(drift);remapped.plan.days[0].topics=[];
sqlite.prepare("UPDATE private_courses SET manifest=? WHERE id=?").run(canonicalQuizJSON(remapped),privateCourse.id);
const correctedSQL=await privateQuizSQL(edited,drift);
sqlite.exec(correctedSQL.sql);assert.equal(activationCount(),2);
assert.equal((await json(packPath(privateCourse.id),{token:a})).days[0].revision,newer.days[0].revision);
assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM private_quiz_import_guards").get().n,0);
assert.equal((await fetch(historyPath(privateCourse.id,oldPrivate.days[0]),{token:a})).status,200);
assert.equal(importReport(correctedSQL).status,"ACTIVE");
// Explicit rollback reactivates the prior exact quiz content only when it
// was reviewed against the current live curriculum; history remains immutable.
const rollback=await privateQuizSQL(privateRaw,drift);
const newerSequence=activeSequence();
sqlite.exec(rollback.sql);
assert.equal(activationCount(),2);assert.ok(activeSequence()>newerSequence);
assert.equal(importReport(rollback).status,"ACTIVE");
assert.equal((await json(packPath(privateCourse.id),{token:a})).days[0].revision,oldPrivate.days[0].revision);
assert.equal((await fetch(historyPath(privateCourse.id,newer.days[0]),{token:a})).status,200);
// A stale manifest for an already-active revision is not reported as freshly
// verified; a subsequent exact replay cleans up the blocked staging rows.
sqlite.exec(imported.sql);assert.equal(importReport(imported).status,"ACTIVE_UNVERIFIED");
const rollbackSequence=activeSequence();
sqlite.exec(rollback.sql);assert.equal(activeSequence(),rollbackSequence);
assert.equal(importReport(rollback).status,"ACTIVE");
sqlite.exec(correctedSQL.sql);
assert.equal((await json(packPath(privateCourse.id),{token:a})).days[0].revision,newer.days[0].revision);
assert.equal(importReport(correctedSQL).status,"ACTIVE");

const publicDay=preparedPub.days[0], privateDay=oldPrivate.days[0];
const submitted=submission(publicDay);
const [one,two]=await Promise.all([post(attemptPath(pub.id),submitted),post(attemptPath(pub.id),submitted)]);
assert.deepEqual([one.status,two.status].sort(),[200,201]);
const oneResult=(await one.json()).attempt, twoResult=(await two.json()).attempt;
assert.deepEqual(oneResult,twoResult);
assert.equal(oneResult.correct,2);assert.equal(oneResult.total,2);assert.equal(oneResult.score,100);
assert.equal(oneResult.dayId,pub.plan.days[0].n);
assert.equal((await post(attemptPath(pub.id),{...submitted,answers:{q1:"a"}})).status,409);
assert.equal((await post(attemptPath(pub.id),{...submitted,id:randomUUID(),score:100})).status,400);
assert.equal((await post(attemptPath(pub.id),{...submitted,id:randomUUID(),revision:"f".repeat(64)})).status,409);
assert.equal((await post(attemptPath(pub.id),{...submitted,id:randomUUID(),answers:{n999:"2"}})).status,400);
assert.equal((await post(attemptPath(pub.id),submission(publicDay,{},now+999999,now+1000000))).status,400);
assert.equal((await post(attemptPath(pub.id),{...submitted,id:randomUUID(),answers:{q1:"a".repeat(18000)}})).status,413);
assert.equal((await post(attemptPath(pub.id),submitted,{headers:{"Content-Type":"text/plain"}})).status,415);
assert.equal((await post(attemptPath(pub.id),submission(publicDay),{origin:"https://evil.example"})).status,403);
assert.equal((await post(attemptPath(pub.id),submission(publicDay),{token:null})).status,401);
assert.equal((await json(attemptPath(pub.id),{token:b})).attempts.length,0);
assert.equal((await json(attemptPath(pub.id),{token:a})).attempts.length,1);

// An uploaded *old* revision is graded against the old correct answers,
// never re-graded using the new question's keys. Another enrolled account
// does not gain access to this learner's history.
const oldResponse=await post(attemptPath(privateCourse.id),submission(privateDay),{origin:siteOrigin});
assert.equal(oldResponse.status,201);assert.equal((await oldResponse.json()).attempt.score,100);
assert.equal((await json(attemptPath(privateCourse.id),{token:a,origin:siteOrigin})).attempts[0].revision,privateDay.revision);
sqlite.prepare("INSERT INTO private_course_signed_in_access VALUES (?)").run(privateCourse.id);
assert.deepEqual((await json(attemptPath(privateCourse.id),{token:b})).attempts,[]);
assert.equal((await fetch(packPath(privateCourse.id),{token:b})).status,200);
sqlite.prepare("DELETE FROM private_course_signed_in_access WHERE course=?").run(privateCourse.id);
sqlite.prepare("DELETE FROM private_course_enrollment WHERE uid=1 AND course=?").run(privateCourse.id);
assert.equal((await fetch(packPath(privateCourse.id),{token:a})).status,404);
assert.equal((await fetch(attemptPath(privateCourse.id),{token:a})).status,404);
assert.equal((await fetch(historyPath(privateCourse.id,oldPrivate.days[0]),{token:a})).status,404);
assert.equal((await post(attemptPath(privateCourse.id),submission(privateDay))).status,404);

// Guest route touched no DB; a signed-in read archives exact known versions
// for future offline submissions. Re-reading an unchanged pack doesn't
// rewrite snapshots and never changes the score history.
let before=writes;
assert.equal((await fetch(packPath(pub.id),{token:a})).status,200);
let after=writes;assert.ok(after>=before);
assert.equal((await fetch(packPath(pub.id),{token:a})).status,200);
assert.equal(writes,after);
const history=(await json(historyPath(pub.id,publicDay),{token:a})).days;
assert.deepEqual(history,[publicDay]);
// Legacy course progress writes do not affect the independent quiz table.
const state=await fetch("/courses/"+pub.id+"/state?base=0",{token:a,method:"PUT",
  headers:{"Content-Type":"application/json"},body:JSON.stringify({data:{progress:{checks:{old:1}}}})});
assert.equal(state.status,200);
assert.equal((await json(attemptPath(pub.id),{token:a})).attempts.length,1);

// Pagination, independent users and safe rate limit. Populate a controlled
// fixture without hundreds of HTTP calls.
const insert=sqlite.prepare("INSERT INTO quiz_attempts VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
for(let i=0;i<260;i++){
  const id=randomUUID();
  insert.run(1,pub.id,id,publicDay.day,publicDay.dayId,publicDay.revision,start,now,now,"{}",0,2);
}
const firstPage=await json(attemptPath(pub.id),{token:a});
assert.equal(firstPage.attempts.length,250);assert.ok(firstPage.nextCursor);
const nextPage=await json(attemptPath(pub.id)+"?after="+firstPage.nextCursor,{token:a});
assert.equal(nextPage.attempts.length,11);assert.equal(nextPage.nextCursor,null);
assert.equal(new Set([...firstPage.attempts,...nextPage.attempts].map(a=>a.id)).size,261);
assert.equal((await fetch(attemptPath(pub.id)+"?after=invalid",{token:a})).status,400);
for(let i=0;i<1000;i++) insert.run(2,pub.id,randomUUID(),publicDay.day,publicDay.dayId,publicDay.revision,start,now,now,"{}",0,2);
assert.equal((await post(attemptPath(pub.id),submission(publicDay),{token:b})).status,429);
assert.equal((await post(attemptPath(pub.id),submitted)).status,200,"idempotent retry works despite write ceiling");

// Preview cannot access production account storage and has no private quiz access.
const preview={DB:{prepare(){throw Error("Preview must not use signed-in DB")}},LEARN_PREVIEW:"1"};
const prev=await fetch(packPath(pub.id),{host:"https://preview.example",token:a,envOverride:preview});
assert.equal(prev.status,200);assert.equal(prev.headers.get("Cache-Control"),"no-store");
assert.equal((await fetch(packPath(privateCourse.id),{host:"https://preview.example",token:a,envOverride:preview})).status,404);
// Import reporting must not declare success on a previously active index
// with a mismatched payload or a deleted live course. Test these failures
// in a separate local database without altering any history above.
const corruptImport=new DatabaseSync(":memory:");
corruptImport.exec("CREATE TABLE private_courses(id TEXT PRIMARY KEY,manifest TEXT NOT NULL)");
corruptImport.prepare("INSERT INTO private_courses VALUES (?,?)").run(privateCourse.id,JSON.stringify(privateCourse));
corruptImport.exec(imported.sql);
const reportCorrupt=()=>corruptImport.prepare(imported.sql.slice(imported.sql.lastIndexOf("SELECT requested.course"))).get();
assert.equal(reportCorrupt().status,"ACTIVE");
corruptImport.prepare("UPDATE private_quiz_packs SET payload='{}'").run();
corruptImport.exec(imported.sql);
assert.equal(reportCorrupt().status,"ACTIVE_UNVERIFIED");
corruptImport.prepare("DELETE FROM private_courses").run();
corruptImport.exec(imported.sql);
assert.equal(reportCorrupt().status,"ACTIVE_UNVERIFIED");
corruptImport.close();
console.log("PASS: production-shaped public/private routes, auth, enrollment, guarded imports, immutable history, retries, timing, rate limit and account isolation");
