// Run with node tests/pdf-loading.cjs. Exercise the actual shared reader
// functions with synthetic storage, session, network and native shelf.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../app.js"),"utf8");
const code = source.match(/function personalPaper\(id\) \{[^\n]+\}/)[0]+"\n"+source.slice(source.indexOf("  async function remoteBook("),source.indexOf("  async function openAnnotatedPdf("));
const row = {book:"a",updated:7,size:6,name:"slides.pdf"};
const other = {...row,book:"b"};
const pdf = new Blob(["abc123"]);
function fixture() {
  const ctx = {
    Blob,AbortController,clearTimeout,setTimeout,MAX_UPLOAD:104857600,
    acct:{}, privateOwner:"42",tabletScope:"42",tabletMode:false,ownerFor:()=>"42",
    signedIn:()=>true,navigator:{onLine:true},cloudBooks:{},bookMeta:{},uploading:{},
    bookInfo:()=>({unit:"fixture-book"}),localStorage:{setItem(){}},toast(){},calls:[],rev:7,blob:pdf,own:[],
    hostedPrivate:id=>!!ctx.privateOwner&&!ctx.own.includes(id),
    PLAN:{days:[{refs:[{b:"a"},{b:"b"}]}]},depthRefs:d=>d.refs,
    api:async path=>{
      ctx.calls.push(path);
      if (path==="/books") return Response.json({books:ctx.denied ? [] : [row,other]});
      if (ctx.fail) throw Error("Disconnected");
      return new Response(new ReadableStream({start(c){
        c.enqueue(Buffer.from("abc"));
        if (!ctx.truncated) c.enqueue(Buffer.from("123"));
        c.close();
      }}));
    },
    idb:async (mode,fn)=>fn({get:key=>({result:key.startsWith("rev:")?ctx.rev:ctx.blob}),getKey:()=>({result:undefined})}).result,
    cacheBook:async (id,blob,rev)=>{ctx.blob=blob;ctx.rev=rev;},
    tabletSession:async()=>"42", tabletOffline:{info:async()=>ctx.record,put:()=>assert.fail("overwrote native shelf")}
  };
  ctx.window=ctx;
  vm.runInNewContext(code,ctx);
  return ctx;
}
(async()=>{
  const c = fixture(), messages=[];
  const open = ()=>c.readBook("a",true,false,m=>messages.push(m));
  assert.equal((await open()).blob,pdf);
  assert.deepEqual(c.calls,["/books"]);
  assert.deepEqual(messages,[]);
  c.denied=true;
  await assert.rejects(open(),e=>!e.download && /unavailable/.test(e.message));
  c.denied=false;
  c.rev=6;
  c.fail=true;
  await assert.rejects(open(),e=>e.download && /Disconnected/.test(e.message));
  c.fail=false;c.truncated=true;
  await assert.rejects(open(),e=>e.download && /incomplete/.test(e.message));
  assert.equal(c.rev,6);
  c.truncated=false;
  assert.equal((await open()).revision,7);
  assert.ok(messages.includes("Downloading PDF… 50%"));
  messages.length=0;
  await open();
  assert.deepEqual(messages,[]);
  c.blob=null;
  await c.prefetchNext("a");
  assert.equal((await c.readBook("b",true,false,m=>messages.push(m))).blob.size,6);
  assert.equal(c.calls.filter(x=>x==="/books/b").length,1);
  assert.deepEqual(messages,[]);
  const t=fixture();
  t.tabletMode=true;
  for (const state of ["clean","pending","conflict"]) {
    t.record={state,base:state==="clean"?7:5,generation:9};
    assert.equal((await t.readBook("a",false,true)).native,t.record);
  }
  assert.deepEqual(t.calls,["/books","/books","/books"]);
  // A private course's own-copy book is the learner's PDF: no hosted-document
  // check, so a listing without it still opens the cached copy.
  const o=fixture();
  o.own=["a"];o.denied=true;
  assert.equal((await o.readBook("a",true,false)).blob,pdf);
  const p=fixture();
  p.privateOwner=null;
  let release;
  p.api=()=>new Promise(resolve=>{release=resolve;});
  const result=await Promise.race([p.readBook("a",true,false),new Promise(resolve=>setTimeout(()=>resolve(null),100))]);
  assert.equal(result?.blob,pdf);
  release(Response.json({books:[row]}));
  console.log("PASS: cached, denied, own copy, interrupted, truncated, retry, prefetch, native edits and nonblocking Depth");
})().catch(error=>{console.error(error);process.exitCode=1;});
