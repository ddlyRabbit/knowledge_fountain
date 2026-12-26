import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {sha256Hex} from '../src/s3.js';
import {publicPaperMasters,verifiedPublicPaper} from '../src/public-paper-sources.mjs';
import {publishedRuntimeCourses} from '../src/course-catalog.js';
import worker from '../src/index.js';
const course=publishedRuntimeCourses.find(c=>c.id==='deep-learning-foundations');
const papers=publicPaperMasters(course);
assert.equal(papers.length,7);
assert.equal(new Set(papers.map(p=>p.book)).size,7);
assert.equal(papers.reduce((n,p)=>n+p.size,0),21133111);
for(const p of papers){
  assert.ok(course.syncBooks.includes(p.book));
  const matching=course.plan.days.flatMap(d=>d.concepts.flatMap(c=>[c.read,...c.readOptions.map(x=>x.url)])).filter(x=>x===course.plan.booklist.find(b=>b.id===p.book).unit.slice('personal-pdf:'.length));
  assert.equal(matching.length,1);
}
assert.deepEqual(publicPaperMasters(publishedRuntimeCourses.find(c=>c.id==='cpp')),[]);
assert.deepEqual(publicPaperMasters({...course,id:'other-course'}),[]);
assert.deepEqual(publicPaperMasters({...course,plan:{booklist:[{id:'instructgpt',unit:'personal-pdf:https://evil.invalid'}]}}),[]);
// The Python course opens one book at chapter pages, all inside the pinned file.
const python=publishedRuntimeCourses.find(c=>c.id==='python-robotics'),[book,...more]=publicPaperMasters(python);
assert.equal(more.length,0);assert.equal(book.book,'think-python-2e');
const chapters=python.plan.days.flatMap(d=>d.concepts.flatMap(c=>c.readOptions.map(x=>x.url))).filter(u=>u.startsWith(book.source));
assert.equal(chapters.length,7);for(const u of chapters){const page=Number(/#page=(\d+)$/.exec(u)?.[1]);assert.ok(page>0&&page<=244);}
// Same stream validation for a small fixture. A public source cannot redirect,
// substitute HTML, grow past its pinned size or change within the same size.
const pdf=new TextEncoder().encode('%PDF-1.4\nfixture');const sha=await sha256Hex(pdf);
const small={...papers[0],size:pdf.length,sha256:sha};
const response=(bytes,headers={'Content-Type':'application/pdf'})=>new Response(bytes,{headers});
assert.deepEqual(await verifiedPublicPaper(small,async(url,options)=>{assert.equal(url,small.source);assert.equal(options.redirect,'manual');assert.equal(options.credentials,'omit');return response(pdf);}),pdf);
for(const r of [response(pdf,{'Content-Type':'text/html'}),response(pdf.slice(0,-1)),response(new Uint8Array(pdf.length).fill(1)),response(new Uint8Array(pdf.length+1)),new Response(null,{status:302,headers:{Location:'https://evil.invalid'}})])await assert.rejects(verifiedPublicPaper(small,async()=>r));
const sqlite=new DatabaseSync(':memory:');const DB={prepare(sql){const bound=args=>({bind:(...v)=>bound(v),first:async()=>sqlite.prepare(sql).get(...args)||null,all:async()=>({results:sqlite.prepare(sql).all(...args)}),run:async()=>sqlite.prepare(sql).run(...args)});return bound([])},batch:async st=>Promise.all(st.map(s=>s.run()))};
const env={DB};const uid=21,token='fixture-paper-user-123456789012345';const path='/courses/deep-learning-foundations/books';const req=(url,auth=token,origin)=>worker.fetch(new Request('https://api.societyofmind.co'+url,{headers:{...(auth&&{Authorization:'Bearer '+auth}),...(origin&&{Origin:origin})}}),env);
assert.equal((await req(path,null)).status,401);
sqlite.prepare('INSERT INTO users VALUES (?,?,NULL,?,?)').run(uid,'fixture',0,0);
sqlite.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(await sha256Hex(token),uid,0,Date.now()+60000);
const list=await req(path);assert.equal(list.status,200);const rows=(await list.json()).books;assert.equal(rows.length,7);assert.ok(rows.every(r=>!r.source&&!r.sha256));
assert.equal((await req(path,token,'https://evil.invalid')).status,403);
assert.equal((await req(path+'/bogus')).status,404);
const original=globalThis.fetch;let sourceCalls=0;
try{
 globalThis.fetch=async(url,options)=>{sourceCalls++;assert.equal(url,papers[0].source);assert.equal(options.redirect,'manual');if(process.env.PAPER_FIXTURES)return response(readFileSync(process.env.PAPER_FIXTURES+'/instructgpt.pdf'));return response(pdf);};
 const reading=await req(path+'/instructgpt');
 if(process.env.PAPER_FIXTURES){assert.equal(reading.status,200);assert.equal(reading.headers.get('Cache-Control'),'private, no-store');assert.equal(await sha256Hex(new Uint8Array(await reading.arrayBuffer())),papers[0].sha256);}else assert.equal(reading.status,502);
 assert.equal(sourceCalls,1);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM books').get().n,0);
}finally{globalThis.fetch=original;}
assert.deepEqual(await verifiedPublicPaper({...book,size:pdf.length,sha256:sha},async()=>response(pdf)),pdf);
let tries=0;assert.deepEqual(await verifiedPublicPaper(small,async()=>++tries===1?new Response('busy',{status:503}):response(pdf)),pdf);assert.equal(tries,2);
await assert.rejects(verifiedPublicPaper({...book,source:'https://greenteapress.com/other.pdf'},async()=>response(pdf)));
console.log('PASS: exact paper pins, seven catalog bindings, size/digest validation, private download scope and no shared or per-user cloud PDF writes.');
