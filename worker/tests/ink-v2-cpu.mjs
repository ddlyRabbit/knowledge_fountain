// Optional, repeatable local CPU profile. It uses the real Worker endpoint and
// SQLite; these measurements do NOT predict Cloudflare Worker CPU precisely.
// We report process CPU and a rough estimate subtracting in-process SQL work.
import { createWorker } from "../src/index.js";
import { DatabaseSync } from "node:sqlite";
import { sha256Hex } from "../src/s3.js";
import { encodeInkChanges } from "../../ink-wire.mjs";

const worker=createWorker(),sql=new DatabaseSync(":memory:");
let sqlCpu=0;
const cpuMs=(start)=>{const {user,system}=process.cpuUsage(start);return (user+system)/1000;}
function dbCall(fn){const started=process.cpuUsage();try{return fn();}finally{sqlCpu+=cpuMs(started);}}
const DB={
  prepare(q) {
    function b(args) {
      return {
        bind(...a) {
          // D1 converts direct BLOB bindings into byte arrays. The normal
          // hex path avoids it; model the exceptional fallback overhead.
          for(const x of a)if(x instanceof Uint8Array)Array.from(x);
          return b(a);
        },
        async first(){return dbCall(()=>sql.prepare(q).get(...args)||null)},
        async all(){return dbCall(()=>({results:sql.prepare(q).all(...args)}))},
        runSync(){return sql.prepare(q).run(...args)}
      };
    }
    return b([]);
  },
  async batch(statements){
    return dbCall(()=>{
      sql.exec("BEGIN");
      try{const r=statements.map(x=>x.runSync());sql.exec("COMMIT");return r;}
      catch(e){sql.exec("ROLLBACK");throw e;}
    });
  }
};
const env={DB},tok="ink_benchmark_token_0000000000000000",doc="a".repeat(64);
await worker.fetch(new Request("https://api.example.test/books/emc/ink?v=2&doc="+doc+"&page=1"),env);
sql.prepare("INSERT INTO users VALUES(1,'cpu',NULL,0,0)").run();
sql.prepare("INSERT INTO sessions VALUES(?,1,0,?)").run(await sha256Hex(tok),Date.now()+1e8);
let seed=20261222;
const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
function realistic(page) {
  const points=[],samples=[],outlines=[];
  for(let i=0;i<20;i++){points.push(rand(),rand());samples.push(i*8,rand(),rand()*Math.PI/2,rand()*Math.PI*2);}
  for(let i=0;i<points.length-1;i++)outlines.push(Array.from({length:12},()=>rand()));
  return {inkId:crypto.randomUUID(),page,created:Date.now(),points,samples,outlines,brush:"pen",width:.002,color:[0,0,0],opacity:1};
}
let page=0;
async function profile(n){
  page++;
  const changes=Array.from({length:n},()=>{const mark=realistic(page);return {id:mark.inkId,mark};});
  const body=encodeInkChanges(changes);
  const url="https://api.example.test/books/emc/ink?v=2&doc="+doc+"&page="+page;
  let put,get;
  for(const method of ["PUT","GET"]){
    const req=new Request(url,{method,headers:{Authorization:"Bearer "+tok,...(method==="PUT"?{"Content-Type":"application/octet-stream"}:{})},...(method==="PUT"?{body}:{})});
    sqlCpu=0;
    const t=process.cpuUsage(),w=performance.now();
    const r=await worker.fetch(req,env);
    const elapsed=cpuMs(t),wall=performance.now()-w;
    if(r.status!==200)throw new Error("Unexpected response: "+r.status);
    const result={total:elapsed,nonSql:Math.max(0,elapsed-sqlCpu),wall,bytes:(await r.arrayBuffer()).byteLength};
    if(method==="PUT")put=result;else get=result;
  }
  return {put,get};
}
function summary(rows){
  const percentile=(k,p)=>{const x=rows.map(r=>r[k]).sort((a,b)=>a-b);return +x[Math.ceil(p*x.length)-1].toFixed(2);};
  return Object.fromEntries(["total","nonSql","wall"].map(k=>[k,{p50:percentile(k,.5),p95:percentile(k,.95)}]));
}
try {
  for(let i=0;i<64;i++)await profile(16);
  for(const n of [1,16,20,50,100]){
    const put=[],get=[];
    for(let i=0;i<30;i++){const r=await profile(n);put.push(r.put);get.push(r.get);}
    console.log(JSON.stringify({strokes:n,samples:30,put:summary(put),getFirstBatch:summary(get),getFirstBatchBytes:get[0].bytes}));
  }
} finally {sql.close();}
