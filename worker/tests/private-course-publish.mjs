import { PDFDocument } from "../../vendor/pdf-lib.mjs";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { preparePrivateCourse } from "../scripts/prepare-private-course.mjs";
import { PRIVATE_COURSE_SCHEMA } from "../src/private-courses.mjs";
import publicCatalog from "../published/course-catalog-v1.json" with {type:"json"};
import pythonMap from "../../concept-maps/python-robotics.json" with {type:"json"};
import { mapUpdateSQL } from "../../concept-map-tools.mjs";

const staging = await mkdtemp(join(tmpdir(),"private-course-publish-"));
try {
  const bundle = join(staging,"input"), pdfs=join(bundle,"pdfs");
  await mkdir(pdfs,{recursive:true});
  const course = structuredClone(publicCatalog.courses.find(c => c.id==="python-robotics"));
  Object.assign(course,{id:"private-fixture",path:"/private-fixture/",progressKey:"som-private-fixture-progress-v1"});
  for (const day of course.plan.days) for (const row of day.concepts) {
    if (row.slug) row.read=row.read.replace("/python-robotics/",course.path);
  }
  course.plan.days[0].concepts[0].read =
    "https://api.societyofmind.co/courses/private-fixture/books/"+course.plan.booklist[0].id+"#page=2";
  delete course.plan.days[0].concepts[0].slug;
  const book=await PDFDocument.create();
  for(const heading of ["Eigenvalues","Chapter 2","Rotation matrices"])book.addPage().drawText(heading);
  const pdf=Buffer.from(await book.save());
  const docs=course.plan.booklist.map(b=>({book:b.id,name:"Writer's handout.pdf",size:pdf.length,pages:3}));
  for (const d of docs) await writeFile(join(pdfs,d.book+".pdf"),pdf);
  const manifest=join(bundle,"manifest.json"), inventory=join(bundle,"documents.json");
  await writeFile(manifest,JSON.stringify(course));
  await writeFile(inventory,JSON.stringify(docs));
  const out=join(staging,"approved");
  // A course without a complete concept map is never packaged.
  await assert.rejects(preparePrivateCourse(bundle,out,"41","verified-owner"),/concept-map\.json/);
  const map={...structuredClone(pythonMap),course:course.id};
  delete map.items["py-telemetry-test-the-report"];
  await writeFile(join(bundle,"concept-map.json"),JSON.stringify(map));
  await assert.rejects(preparePrivateCourse(bundle,out,"41","verified-owner"),/Unmapped item: py-telemetry-test-the-report/);
  map.items["py-telemetry-test-the-report"]="testing not-a-concept";
  await writeFile(join(bundle,"concept-map.json"),JSON.stringify(map));
  await assert.rejects(preparePrivateCourse(bundle,out,"41","verified-owner"),/unknown concept not-a-concept/);
  map.items["py-telemetry-test-the-report"]="testing";
  await writeFile(join(bundle,"concept-map.json"),JSON.stringify(map));
  const report=await preparePrivateCourse(bundle,out,"41","verified-owner");
  assert.equal(report.count,docs.length);
  const masters=JSON.parse(await readFile(join(out,"masters.json"),"utf8"));
  assert.match(masters.documents[0].objectKey,/^private-course-masters\/private-fixture\/[a-z-]+\/\d+\.pdf$/);
  assert.match(masters.documents[0].sha256,/^[0-9a-f]{64}$/);
  const statements=await readFile(join(out,"initial-import.sql"),"utf8");
  assert.match(statements,/cm2\|py-telemetry-test-the-report\|testing/);
  assert.doesNotMatch(statements,/cm1\|/);
  const enroll=await readFile(join(out,"enroll-one-account.sql"),"utf8");
  const signed = join(staging,"signed-in");
  await preparePrivateCourse(bundle,signed,"--all-signed-in");
  const grant = await readFile(join(signed,"grant-all-signed-in.sql"),"utf8");
  await assert.rejects(readFile(join(signed,"enroll-one-account.sql")),/ENOENT/);
  const db=new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,login TEXT NOT NULL); INSERT INTO users VALUES(41,'wrong-user'),(42,'verified-owner');");
    for(const sql of PRIVATE_COURSE_SCHEMA) db.exec(sql);
    db.exec(enroll);
    assert.deepEqual(db.prepare("SELECT * FROM private_course_enrollment").all(),[]);
    db.exec(grant);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM private_course_signed_in_access").get().n,0);
    db.exec(statements);
    db.exec(enroll);
    assert.deepEqual(db.prepare("SELECT * FROM private_course_enrollment").all(),[]);
    db.exec("UPDATE users SET login='Verified-Owner' WHERE id=41;");
    db.exec(enroll);
    db.exec(enroll); // duplicate consent does not duplicate access or documents
    const owners=db.prepare("SELECT uid FROM private_course_enrollment").all();
    assert.deepEqual(owners.map(row=>row.uid),[41]);
    assert.equal(db.prepare("SELECT name FROM private_course_documents LIMIT 1").get().name,"Writer's handout.pdf");
    db.exec(grant);
    db.exec(grant);
    assert.deepEqual(db.prepare("SELECT course FROM private_course_signed_in_access").all().map(r=>r.course),[course.id]);
    db.prepare("DELETE FROM private_course_signed_in_access WHERE course=?").run(course.id);
    db.prepare("DELETE FROM private_course_documents WHERE course=?").run(course.id);
    db.exec(grant);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM private_course_signed_in_access").get().n,0);
    assert.throws(()=>db.exec(statements),/UNIQUE/);
  } finally { db.close(); }
  // Updating the map of a course already in D1 rewrites only its concept tags.
  {
    const live={...structuredClone(course),tagline:"edited directly in D1"};
    for(const day of live.plan.days)day.topics=[];
    const update=mapUpdateSQL(course,{...map,items:{...map.items,"py-telemetry-test-the-report":"testing validation"}});
    const d1=new DatabaseSync(":memory:");
    try{
      d1.exec("CREATE TABLE private_courses(id TEXT PRIMARY KEY, manifest TEXT)");
      d1.prepare("INSERT INTO private_courses VALUES(?,?)").run(course.id,JSON.stringify(live));
      d1.exec(update);
      const after=JSON.parse(d1.prepare("SELECT manifest FROM private_courses").get().manifest);
      assert.equal(after.tagline,"edited directly in D1");
      assert.ok(after.plan.days[1].topics.includes("cm2|py-telemetry-test-the-report|testing|validation"));
      assert.deepEqual({...after,plan:{...after.plan,days:after.plan.days.map(d=>({...d,topics:[]}))}},live);
      const moved={...live,plan:{...live.plan,days:live.plan.days.slice(0,1)}};
      d1.prepare("UPDATE private_courses SET manifest=?").run(JSON.stringify(moved));
      d1.exec(update);
      assert.deepEqual(JSON.parse(d1.prepare("SELECT manifest FROM private_courses").get().manifest),moved);
    }finally{d1.close()}
  }
  await assert.rejects(preparePrivateCourse(bundle,out,"41","verified-owner"),/EEXIST/);
  await writeFile(inventory,JSON.stringify(docs.map(d=>({...d,sha256:"0".repeat(64)}))));
  await assert.rejects(preparePrivateCourse(bundle,join(staging,"bad-digest"),"41","verified-owner"),/digest mismatch/);
  await writeFile(inventory,JSON.stringify(docs.map(d=>({...d,pages:1}))));
  await assert.rejects(preparePrivateCourse(bundle,join(staging,"bad-page"),"41","verified-owner"),/Invalid private Read route/);
  // A book marked as the learner's own copy has no PDF and is never hosted.
  await writeFile(inventory,JSON.stringify(docs));
  const withOwn=structuredClone(course);
  withOwn.plan.booklist.push({id:"handbook",title:"Handbook: your copy",unit:"your copy"});
  await writeFile(manifest,JSON.stringify(withOwn));
  const ownOut=join(staging,"own-copy");
  await preparePrivateCourse(bundle,ownOut,"--all-signed-in");
  const ownMasters=JSON.parse(await readFile(join(ownOut,"masters.json"),"utf8"));
  assert.deepEqual(ownMasters.documents.map(d=>d.book),docs.map(d=>d.book));
  assert.doesNotMatch(await readFile(join(ownOut,"initial-import.sql"),"utf8"),/private_course_documents[^;]*'handbook'/);
  console.log("PASS: offline PDF packaging, concept map gate and tag-only update, private paths, page range, checksum, and single-account enrollment");
} finally { await rm(staging,{recursive:true,force:true}); }
