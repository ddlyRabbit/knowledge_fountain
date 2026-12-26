import { sha256Hex } from './s3.js';
import deepLearning from '../../deep-learning-foundations/paper-sources.json' with { type: 'json' };
import pythonRobotics from '../../python-robotics/paper-sources.json' with { type: 'json' };

// Explicit reviewed allowlist, never a URL supplied by an API caller.
const sources = Object.freeze({'deep-learning-foundations': deepLearning, 'python-robotics': pythonRobotics});
export function publicPaperMasters(course) {
  if (course?.status !== 'available' || !Object.hasOwn(sources,course.id)) return [];
  const approved = sources[course.id];
  return (course.plan?.booklist || []).flatMap(book => {
    if (!Object.hasOwn(approved,book.id)) return [];
    const row = approved[book.id];
    if (book.unit !== 'personal-pdf:' + row.read) return [];
    return [{book:book.id, name:row.title+'.pdf',size:row.size,revision:row.revision,source:row.source,sha256:row.sha256}];
  });
}
export async function verifiedPublicPaper(master, fetchPaper=fetch) {
  if (!/^https:\/\/(?:arxiv\.org\/pdf\/\d{4}\.\d{4,5}v\d+|greenteapress\.com\/thinkpython2\/thinkpython2\.pdf)$/.test(master.source) ||
      !Number.isSafeInteger(master.size) || master.size<6 || master.size>24*1024*1024 ||
      !/^[0-9a-f]{64}$/.test(master.sha256)) throw Error('Invalid source');
  const request=()=>fetchPaper(master.source,{method:'GET',redirect:'manual',credentials:'omit',headers:{Accept:'application/pdf'},signal:AbortSignal.timeout(25_000)});
  let res=await request();
  // Small publishers have passing server errors; ask once more.
  if(res.status>=500){void res.body?.cancel().catch(()=>{});await new Promise(r=>setTimeout(r,600));res=await request();}
  if (res.status!==200 || res.redirected || (res.url && res.url!==master.source) || !/^application\/pdf(?:\s*;|\s*$)/i.test(res.headers.get('Content-Type') || '') || !res.body) {
    void res.body?.cancel().catch(()=>{}); throw Error('Invalid PDF response');
  }
  const declared=res.headers.get('Content-Length');
  if(declared!==null && declared!==String(master.size)) {void res.body.cancel().catch(()=>{});throw Error('Wrong PDF length');}
  const reader=res.body.getReader();const bytes=new Uint8Array(master.size);let seen=0;
  try {for (;;) {const {value,done}=await reader.read();if(done) break;if(seen+value.length>bytes.length) {void reader.cancel().catch(()=>{});throw Error('Oversize PDF');}bytes.set(value,seen);seen+=value.length;}}
  finally {reader.releaseLock();}
  if(seen!==bytes.length || ![37,80,68,70,45].every((v,i)=>bytes[i]===v) || await sha256Hex(bytes)!==master.sha256) throw Error('PDF digest differs');
  return bytes;
}
