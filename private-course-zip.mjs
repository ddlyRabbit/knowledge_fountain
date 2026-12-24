// ZIP parser for user-selected private courses only. No writes/extraction to
// filesystem, no remote URLs, no executable archive entries, bounded inflate.
import pako from "./notebooks/src/ink-pako.js";
export const LIMITS=Object.freeze({zip:64*1024*1024,total:128*1024*1024,pdf:32*1024*1024,manifest:1024*1024,entries:65,assets:32,days:100});
const utf8=new TextDecoder("utf-8",{fatal:true});
const require=(ok,reason)=>{if(!ok)throw Error("Invalid course ZIP: "+reason);};
export const safePath=name=>typeof name==="string"&&name.length<=128&&/^[A-Za-z0-9][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9][A-Za-z0-9_.-]*)*$/.test(name)&&name.split("/").every(x=>x!=="."&&x!==".."&&!x.endsWith("."));
const table=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0;});
export function crc32(a){let c=0xffffffff;for(const b of a)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function expand(input,want,method){
  if(method===0){require(input.length===want,"stored entry size");return input.slice();}
  const out=new Uint8Array(want),inflater=new pako.Inflate({raw:true,chunkSize:32768});let pos=0;
  inflater.onData=chunk=>{require(pos+chunk.length<=want,"expanded size exceeded");out.set(chunk,pos);pos+=chunk.length;};
  require(inflater.push(input,true)&&inflater.err===0&&inflater.ended&&pos===want&&inflater.strm.avail_in===0,"deflate stream or declared size mismatch");
  return out;
}
export function readCourseZip(buffer){
  const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
  require(bytes.length>=22&&bytes.length<=LIMITS.zip,"archive size (max 64 MiB)");
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=o=>d.getUint16(o,true),u32=o=>d.getUint32(o,true);
  let e=-1;for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--){if(u32(p)===0x06054b50&&p+22+u16(p+20)===bytes.length){e=p;break;}}
  require(e>=0,"end directory not found");require(!u16(e+4)&&!u16(e+6)&&u16(e+8)===u16(e+10),"split archive unsupported");
  const count=u16(e+10),size=u32(e+12),start=u32(e+16);
  require(count>0&&count<=LIMITS.entries&&start+size===e,"directory bounds");
  let p=start,total=0;const entries=[],names=new Set(),ranges=[];
  for(let i=0;i<count;i++){
    require(p+46<=e&&u32(p)===0x02014b50,"directory entry");
    const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),plain=u32(p+24),nl=u16(p+28),xl=u16(p+30),cl=u16(p+32),attr=u32(p+38),offset=u32(p+42),end=p+46+nl+xl+cl;
    require(end<=e&&nl&&u16(p+34)===0&&u16(p+6)<=20,"entry bounds or ZIP64 version");
    for(let ex=p+46+nl;ex<p+46+nl+xl;){require(ex+4<=p+46+nl+xl,"extra field");const len=u16(ex+2);require(u16(ex)!==1&&ex+4+len<=p+46+nl+xl,"ZIP64 or malformed extra field");ex+=4+len;}
    require(!(flags&~0x080e)&&!(flags&1)&&[0,8].includes(method),"encrypted or unsupported compression/flags");
    require((attr>>>28)===0||(attr>>>28)===8||(attr>>>28)===4,"symlinks and special files forbidden");
    const raw=bytes.subarray(p+46,p+46+nl),name=utf8.decode(raw),directory=name.endsWith("/");
    require(safePath(directory?name.slice(0,-1):name),"unsafe entry path");
    const fold=name.toLowerCase();require(!names.has(fold),"duplicate entry");names.add(fold);
    require(directory?plain===0&&(method===0?compressed===0:compressed<=64):(name==="manifest.json"||/^pdfs\/[A-Za-z0-9_.-]+\.pdf$/.test(name)),"only manifest.json and pdfs/*.pdf are accepted");
    require(!directory||(name==="pdfs/"),"unexpected directory");
    require(directory||plain>0&&plain<=(name==="manifest.json"?LIMITS.manifest:LIMITS.pdf),"entry size limit");
    total+=plain;require(total<=LIMITS.total,"expanded total limit");
    require(offset+30<=start&&u32(offset)===0x04034b50,"local header");
    const lnl=u16(offset+26),lxl=u16(offset+28),data=offset+30+lnl+lxl,endData=data+compressed;
    require(u16(offset+4)<=20&&lnl===nl&&data<=start&&endData<=start&&u16(offset+6)===flags&&u16(offset+8)===method&&raw.every((b,j)=>b===bytes[offset+30+j]),"local/directory disagreement");
    for(let ex=offset+30+lnl;ex<data;){require(ex+4<=data,"local extra field");const len=u16(ex+2);require(u16(ex)!==1&&ex+4+len<=data,"ZIP64 or malformed local extra field");ex+=4+len;}
    let rangeEnd=endData;
    if(flags&8){const signature=endData+4<=start&&u32(endData)===0x08074b50;const desc=endData+(signature?4:0);rangeEnd=desc+12;require(rangeEnd<=start&&u32(desc)===crc&&u32(desc+4)===compressed&&u32(desc+8)===plain,"data descriptor mismatch");}
    else require(u32(offset+14)===crc&&u32(offset+18)===compressed&&u32(offset+22)===plain,"local size mismatch");
    ranges.push([offset,rangeEnd]);entries.push({name,directory,crc,compressed,plain,data,method});p=end;
  }
  require(p===e&&entries.some(x=>x.name==="manifest.json"),"manifest missing or trailing directory data");
  ranges.sort((a,b)=>a[0]-b[0]);let cursor=0;for(const [a,b] of ranges){require(a===cursor&&b>=a,"overlapping or hidden archive data");cursor=b;}require(cursor===start,"hidden data");
  const result=new Map();
  for(const f of entries){const out=expand(bytes.subarray(f.data,f.data+f.compressed),f.plain,f.method);require(crc32(out)===f.crc,"checksum mismatch");if(!f.directory)result.set(f.name,out);}
  return result;
}
