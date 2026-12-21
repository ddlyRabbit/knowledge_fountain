#!/usr/bin/env node
// Offline packaging only; no credentials, network, Cloudflare, or object writes.
import { spawnSync } from "node:child_process";
import { sectionTerms } from "../../concept-graph.mjs";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { validateHostedCourse } from "../../course-catalog.mjs";

const courseId = /^private-[a-z0-9][a-z0-9-]{0,30}$/;
const bookId = /^[a-z][a-z0-9-]{0,39}$/;
const uidPattern = /^[1-9][0-9]{0,15}$/;
const loginPattern = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
const maxPDF = 100 * 1024 * 1024;
const maxMasterSet = 150_000_000;
const escapeSQL = value => "'" + value.replaceAll("'", "''") + "'";
const encoder = new TextEncoder();

export async function preparePrivateCourse(bundle, output, uid, login) {
  const allowSignedIn = uid === "--all-signed-in" && login === undefined;
  if (!allowSignedIn && (!uidPattern.test(uid || "") || !Number.isSafeInteger(Number(uid)) || !loginPattern.test(login || ""))) {
    throw Error("A verified GitHub numeric ID and login are both required");
  }
  const readJSON = async name => {
    const file = join(bundle,name);
    const stat = await lstat(file);
    if (!stat.isFile() || stat.size > 1024*1024) throw Error("Invalid metadata file: " + name);
    const text = await readFile(file,"utf8");
    return JSON.parse(text);
  };
  const course = validateHostedCourse(await readJSON("manifest.json"), {maxBooks:100});
  let manifest = JSON.stringify(course);
  if (!courseId.test(course.id) || course.status !== "available" || course.path !== "/" + course.id + "/" ||
      course.progressKey !== "som-" + course.id + "-progress-v1" || encoder.encode(manifest).byteLength > 1024*1024) {
    throw Error("Invalid private course identity or manifest size");
  }
  const entries = await readJSON("documents.json");
  const expected = new Set(course.plan.booklist.map(book => book.id));
  if (!Array.isArray(entries) || !expected.size || entries.length !== expected.size) throw Error("Document inventory does not match the bookshelf");
  const inspected = [];
  let total = 0;
  for (const item of entries) {
    const { book,name,size,pages,sha256 } = item || {};
    if (!bookId.test(book || "") || !expected.delete(book) || typeof name !== "string" || !name ||
        name.length > 200 || !/\.pdf$/i.test(name) || /[\u0000-\u001f\u007f/\\]/u.test(name) ||
        !Number.isSafeInteger(size) || size < 8 || size > maxPDF || !Number.isSafeInteger(pages) || pages < 1 || pages > 20000) {
      throw Error("Invalid or duplicate PDF descriptor");
    }
    if (total + size > maxMasterSet) throw Error("Private document set exceeds 150 MB; review storage budget before raising the package limit");
    const input = join(bundle,"pdfs",book+".pdf");
    const stat = await lstat(input);
    if (!stat.isFile() || stat.size !== size) throw Error("PDF file size mismatch: " + book);
    const bytes = await readFile(input);
    if (bytes.length !== size || !bytes.subarray(0,5).equals(Buffer.from("%PDF-"))) throw Error("Not a PDF: " + book);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (sha256 !== undefined && sha256 !== digest) throw Error("PDF digest mismatch: " + book);
    // Keep master revisions below millisecond-clock working-copy revisions.
    // Digests are also recorded in full for verification of immutable objects.
    const revision = parseInt(digest.slice(0,10),16) + 1;
    const objectKey = "private-course-masters/" + course.id + "/" + book + "/" + revision + ".pdf";
    inspected.push({file:basename(input),book,name,size,pages,sha256:digest,revision,objectKey});
    total += size;
  }
  const readings=[];
  for (const day of course.plan.days) {
    for (const concept of day.concepts) {
      if (!concept.read) continue; // Watch-only rows require no PDF.
      const url = new URL(concept.read.replaceAll("&amp;","&"));
      if (url.origin !== "https://api.societyofmind.co" || !url.pathname.startsWith("/courses/")) continue;
      const match = /^\/courses\/([^/]+)\/books\/([a-z][a-z0-9-]{0,39})$/.exec(url.pathname);
      const page = /^#page=([1-9][0-9]{0,4})$/.exec(url.hash);
      const doc = match && inspected.find(row=>row.book === match[2]);
      if (!doc || match[1] !== course.id || url.search || (url.hash && !page) || Number(page?.[1] || 1) > doc.pages)
        throw Error("Invalid private Read route on day " + day.num);
      readings.push({day,concept,doc,start:Number(page?.[1]||1)});
    }
  }
  // Index only the assigned page range. Optional Poppler extraction is local
  // and bounded; scanned PDFs and hosts without pdftotext keep plan metadata.
  const enriched=structuredClone(course);
  for(const doc of inspected){
    const assigned=readings.filter(r=>r.doc===doc);
    if(!assigned.length)continue;
    const pdf=join(bundle,"pdfs",doc.book+".pdf");
    const result=spawnSync("pdftotext",["-layout",pdf,"-"],{encoding:"utf8",timeout:15000,maxBuffer:8*1024*1024});
    if(result.status!==0)continue;
    const pages=result.stdout.split("\f");
    const starts=[...new Set(assigned.map(r=>r.start))].sort((a,b)=>a-b);
    for(const {day,concept,start} of assigned){
      const end=starts.find(p=>p>start)||doc.pages+1;
      const lines=pages.slice(start-1,end-1).flatMap(p=>p.split("\n"))
        .map(line=>line.trim()).filter(line=>line.length>2&&line.length<=96&&!/[.!?]$/.test(line));
      const terms=sectionTerms(lines),topics=enriched.plan.days[day.num-1].topics;
      if(terms.length&&topics.length<300)topics.push(["cm1",concept.id,...terms].join("|"));
    }
  }
  const indexed=JSON.stringify(enriched);
  if(encoder.encode(indexed).byteLength<=1024*1024){
    validateHostedCourse(enriched,{maxBooks:100});
    manifest=indexed;
  }
  // Fresh-directory only: never replace a previous generated bundle silently.
  await mkdir(output,{mode:0o700});
  const put = (name, data) => writeFile(join(output,name),data,{mode:0o600,flag:"wx"});
  const courseSQL=escapeSQL(course.id);
  const importSQL = [
    "-- Initial import only; upload and verify every private object before applying.",
    "INSERT INTO private_courses(id,manifest) VALUES ("+courseSQL+","+escapeSQL(manifest)+");",
    ...inspected.map(d=>"INSERT INTO private_course_documents(course,book,size,name,revision) VALUES ("+
      [courseSQL,escapeSQL(d.book),d.size,escapeSQL(d.name),d.revision].join(",") + ");"),
    "",
  ].join("\n");
  const enrollSQL = allowSignedIn ? null : [
    "-- Apply separately, only after verifying the production Learn account and the course import.",
    "INSERT INTO private_course_enrollment(uid,course) SELECT id,"+courseSQL+
      " FROM users WHERE id="+uid+" AND LOWER(login)="+escapeSQL(login.toLowerCase())+
      " AND EXISTS(SELECT 1 FROM private_courses WHERE id="+courseSQL+")"+
      " AND (SELECT COUNT(*) FROM private_course_documents WHERE course="+courseSQL+")="+inspected.length+
      " ON CONFLICT(uid,course) DO NOTHING;",
    "SELECT uid,course FROM private_course_enrollment WHERE uid="+uid+" AND course="+courseSQL+";",
    "",
  ].join("\n");
  await put("masters.json",JSON.stringify({course:course.id,totalBytes:total,documents:inspected},null,2)+"\n");
  await put("initial-import.sql",importSQL);
  if (allowSignedIn) {
    await put("grant-all-signed-in.sql", [
      "-- Only after uploading and verifying every master and applying the private import.",
      "INSERT OR IGNORE INTO private_course_signed_in_access(course) SELECT id FROM private_courses WHERE id="+courseSQL+
        " AND (SELECT COUNT(*) FROM private_course_documents WHERE course="+courseSQL+")="+inspected.length+";",
      "SELECT course FROM private_course_signed_in_access WHERE course="+courseSQL+";",
      "",
    ].join("\n"));
  } else {
    await put("enroll-one-account.sql",enrollSQL);
  }
  return {count:inspected.length,total};
}

if (process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])) {
  if (process.argv.length!==6 && !(process.argv.length===5 && process.argv[4]==="--all-signed-in")) {
    console.error("Usage: node worker/scripts/prepare-private-course.mjs <private-bundle-dir> <new-output-dir> [<github-id> <github-login> | --all-signed-in]");
    process.exitCode=2;
  } else {
    try {
      const [dir,output,uid,login] = process.argv.slice(2);
      const result = await preparePrivateCourse(resolve(dir),resolve(output),uid,login);
      console.log("Prepared "+result.count+" verified local PDFs ("+result.total+" bytes). Nothing uploaded or enrolled.");
    } catch (error) { console.error(error.message); process.exitCode=1; }
  }
}
