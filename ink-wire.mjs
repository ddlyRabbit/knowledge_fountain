// Lossless packed annotation records and wire batches, shared between browser
// workers and the API Worker. V2 preserves every IEEE-754 coordinate/sample
// (no quantization), with little-endian Float64 arrays replacing decimal JSON.
// The API can validate and store the exact uploaded mark bytes and return them
// unchanged without per-stroke gzip, transcoding or base64.
const MARK=0x324b4d49, PUT=0x32505549, PAGE=0x32475049; // IMK2, IUP2, IPG2
export const INK_WIRE_MAX_PUT=1_500_000;
export const INK_WIRE_MAX_GET=2_000_000;
export const INK_WIRE_MAX_ROWS=256;
const MAX_PAGE=1_000_000;
const utf8=new TextEncoder(),text=new TextDecoder("utf-8",{fatal:true});
const littleEndian=new Uint8Array(new Uint32Array([1]).buffer)[0]===1;
const HEX=Array.from({length:256},(_,i)=>i.toString(16).padStart(2,"0"));
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const scalarKeys=["inkId","created","page","brush","width","color","opacity","tool","text"];
// A cleaned-up handwriting text box carries its editable recognized text.
export const INK_TEXT_TOOL="handwriting-cleanup",INK_TEXT_MAX=400;
export function validInkText(mark){
  if(!own(mark,"text"))return true;
  const t=mark.text;
  return typeof t==="string"&&t.length>0&&t.length<=INK_TEXT_MAX&&t===t.trim()&&!/[\u0000-\u001f\u007f]/.test(t)&&mark.tool===INK_TEXT_TOOL;
}
const keys=new Set([...scalarKeys,"points","samples","outlines","native"]);
const nativeKeys=["frame","argb","size","epsilon","unit"];
const nativeMetaKeys=new Set(nativeKeys),nativeMarkKeys=new Set([...nativeKeys,"xy"]);
const metaKeys=new Set([...scalarKeys,"native","pointCount","rings"]);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const record=o=>o!==null&&typeof o==="object"&&!Array.isArray(o);
const strict=(o,allowed)=>record(o)&&Object.keys(o).every(k=>allowed.has(k));
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const array=a=>Array.isArray(a)||a instanceof Float64Array;
const align=n=>Math.ceil(n/8)*8;
function fail(){throw new Error("Invalid packed annotation");}
function asBytes(bytes){
  if(bytes instanceof Uint8Array)return bytes;
  if(bytes instanceof ArrayBuffer)return new Uint8Array(bytes);
  // D1 returns BLOBs as arrays of bytes.
  if(Array.isArray(bytes))return new Uint8Array(bytes);
  return fail();
}
function view(bytes){return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);}
function readId(bytes,offset){
  if(offset+16>bytes.length)fail();
  let hex="";
  for(let i=0;i<16;i++){
    if(i===4||i===6||i===8||i===10)hex+="-";
    hex+=HEX[bytes[offset+i]];
  }
  return hex;
}
function writeId(bytes,offset,id){
  if(typeof id!=="string"||!ID.test(id))fail();
  const hex=id.replace(/-/g,"");
  for(let i=0;i<16;i++)bytes[offset+i]=Number.parseInt(hex.slice(i*2,i*2+2),16);
}
function copyScalars(source,fieldNames) {
  const target={};
  for(const k of fieldNames)if(own(source,k))target[k]=source[k];
  return target;
}
function writeFloats(bytes,offset,values){
  if(!array(values)||!integer(values.length,0,INK_WIRE_MAX_PUT/8)||offset+8*values.length>bytes.length)fail();
  if(littleEndian && (bytes.byteOffset+offset)%8===0)
    new Float64Array(bytes.buffer,bytes.byteOffset+offset,values.length).set(values);
  else {
    const v=view(bytes);
    for(let i=0;i<values.length;i++)v.setFloat64(offset+8*i,values[i],true);
  }
  return offset+8*values.length;
}
function readFloats(bytes,offset,count,views){
  if(!integer(count,0,INK_WIRE_MAX_PUT/8)||offset+8*count>bytes.length)fail();
  let values;
  if(littleEndian && (bytes.byteOffset+offset)%8===0)
    values=new Float64Array(bytes.buffer,bytes.byteOffset+offset,count);
  else {
    values=new Float64Array(count);
    const v=view(bytes);
    for(let i=0;i<count;i++)values[i]=v.getFloat64(offset+8*i,true);
  }
  return views?values:Array.from(values);
}

export function encodeInkMark(mark){
  if(!strict(mark,keys)||!array(mark.points)||!array(mark.samples)||!Array.isArray(mark.outlines)||
     !mark.outlines.every(array)||mark.samples.length!==mark.points.length*2||!validInkText(mark))fail();
  const meta=copyScalars(mark,scalarKeys);
  const arrays=[mark.points,mark.samples,...mark.outlines];
  if(own(mark,"native")){
    if(mark.native===null)meta.native=null;
    else{
      if(!strict(mark.native,nativeMarkKeys)||!array(mark.native.xy)||
         mark.native.xy.length!==mark.points.length)fail();
      meta.native=copyScalars(mark.native,nativeKeys);
      arrays.push(mark.native.xy);
    }
  }
  meta.pointCount=mark.points.length;
  meta.rings=mark.outlines.map(a=>a.length);
  const metadata=utf8.encode(JSON.stringify(meta)),head=align(8+metadata.length);
  const length=head+8*arrays.reduce((n,a)=>n+a.length,0);
  if(length>INK_WIRE_MAX_PUT)fail();
  const bytes=new Uint8Array(length),v=view(bytes);
  v.setUint32(0,MARK,true);v.setUint32(4,metadata.length,true);
  bytes.set(metadata,8);
  let offset=head;
  for(const values of arrays)offset=writeFloats(bytes,offset,values);
  return bytes;
}

// Learn builds before text boxes reject unknown mark fields. Their GET replies
// carry the same mark without "text": the vector lettering still renders.
export function stripInkText(input){
  const bytes=asBytes(input),v=view(bytes);
  if(bytes.length<8||v.getUint32(0,true)!==MARK)fail();
  const metaLen=v.getUint32(4,true),offset=align(8+metaLen);
  if(metaLen<2||offset>bytes.length)fail();
  const meta=JSON.parse(text.decode(bytes.subarray(8,8+metaLen)));
  if(!record(meta)||!own(meta,"text"))return bytes;
  delete meta.text;
  const metadata=utf8.encode(JSON.stringify(meta)),head=align(8+metadata.length),payload=bytes.subarray(offset);
  const out=new Uint8Array(head+payload.length),w=view(out);
  w.setUint32(0,MARK,true);w.setUint32(4,metadata.length,true);out.set(metadata,8);out.set(payload,head);
  return out;
}

// 'views' is for server validation only; clients get ordinary JS arrays by
// default for JSON bridge/native reader and existing geometry code.
export function decodeInkMark(input,{views=false}={}){
  const bytes=asBytes(input),v=view(bytes);
  if(bytes.length<8||bytes.length>INK_WIRE_MAX_PUT||v.getUint32(0,true)!==MARK)fail();
  const metaLen=v.getUint32(4,true);
  let offset=align(8+metaLen);
  if(metaLen<2||metaLen>256_000||offset>bytes.length)fail();
  for(let i=8+metaLen;i<offset;i++)if(bytes[i]!==0)fail();
  const meta=JSON.parse(text.decode(bytes.subarray(8,8+metaLen)));
  if(!strict(meta,metaKeys)||!integer(meta.pointCount,2,Math.floor(INK_WIRE_MAX_PUT/24))||
     meta.pointCount%2||!Array.isArray(meta.rings)||meta.rings.length<1||
     meta.rings.length>INK_WIRE_MAX_PUT/48)fail();
  const count=meta.pointCount;
  const hasNative=meta.native!==null&&meta.native!==undefined;
  if(hasNative&&!strict(meta.native,nativeMetaKeys))fail();
  if(!hasNative&&meta.rings.length!==count-1)fail();
  // Check all dimensions and total byte length BEFORE allocating any array
  // views. In particular, malicious zero-length rings cannot trigger tens
  // of thousands of redundant allocations on a cheap request.
  let floats=count*(hasNative?4:3);
  for(const n of meta.rings){
    if(!integer(n,6,Math.floor(INK_WIRE_MAX_PUT/8))||n%2)fail();
    floats+=n;
    if(offset+8*floats>bytes.length)fail();
  }
  if(offset+8*floats!==bytes.length)fail();
  const mark=copyScalars(meta,scalarKeys);
  if(!validInkText(mark))fail();
  mark.points=readFloats(bytes,offset,count,views);offset+=count*8;
  mark.samples=readFloats(bytes,offset,count*2,views);offset+=count*16;
  mark.outlines=[];
  for(const count of meta.rings){
    mark.outlines.push(readFloats(bytes,offset,count,views));
    offset+=count*8;
  }
  if(own(meta,"native")){
    if(meta.native===null)mark.native=null;
    else{
      if(!strict(meta.native,nativeMetaKeys))fail();
      mark.native=copyScalars(meta.native,nativeKeys);
      mark.native.xy=readFloats(bytes,offset,count,views);
      offset+=count*8;
    }
  }
  if(offset!==bytes.length)fail();
  return mark;
}

// IUP2: uint32 magic, uint32 count; repeating UUID[16], uint32 record
// length (0 = tombstone), uint32 reserved zero, and record bytes.
export function encodeInkChanges(changes){
  if(!Array.isArray(changes)||!integer(changes.length,1,INK_WIRE_MAX_ROWS))fail();
  const entries=changes.map(c=>{
    if(!record(c)||typeof c.id!=="string"||!ID.test(c.id))fail();
    let data;
    if(own(c,"data"))data=c.data===null?null:asBytes(c.data); // already-packed local cache
    else if(own(c,"mark"))data=c.mark===null?null:encodeInkMark(c.mark);
    else fail();
    if(data && (data.length===0||data.length%8))fail();
    return {id:c.id,data};
  });
  const length=entries.reduce((n,x)=>n+24+(x.data?.length||0),8);
  if(length>INK_WIRE_MAX_PUT)fail();
  const bytes=new Uint8Array(length),v=view(bytes);
  v.setUint32(0,PUT,true);v.setUint32(4,entries.length,true);
  let offset=8;
  for(const {id,data} of entries){
    writeId(bytes,offset,id);v.setUint32(offset+16,data?.length||0,true);offset+=24;
    if(data){bytes.set(data,offset);offset+=data.length;}
  }
  return bytes;
}
export function decodeInkChanges(input,{views=false,packed=false}={}){
  let bytes=asBytes(input);
  if(bytes.byteOffset%8)bytes=bytes.slice();
  const v=view(bytes);
  if(bytes.length<8||bytes.length>INK_WIRE_MAX_PUT||v.getUint32(0,true)!==PUT)fail();
  const count=v.getUint32(4,true);
  if(!integer(count,1,INK_WIRE_MAX_ROWS))fail();
  let offset=8;
  const result=[];
  for(let i=0;i<count;i++){
    if(offset+24>bytes.length)fail();
    const id=readId(bytes,offset),length=v.getUint32(offset+16,true);
    if(v.getUint32(offset+20,true)!==0 || length%8)fail();
    offset+=24;
    if(offset+length>bytes.length)fail();
    const data=length?bytes.subarray(offset,offset+length):null;
    const mark=data===null?null:decodeInkMark(data,{views});
    result.push({id,mark,...(packed?{data}:{})});
    offset+=length;
  }
  if(offset!==bytes.length)fail();
  return result;
}

// IPG2: uint32 magic, uint32 count, uint32 more flag, uint32 reserved zero;
// repeating Float64-safe sequence, UUID[16], uint32 page, uint32 packed
// record length (0 = tombstone), then record bytes. Database records can be
// returned as-is, without decoding/validating/compressing every stroke again.
export function encodeInkPage(rows,more){
  if(!Array.isArray(rows)||rows.length>INK_WIRE_MAX_ROWS||typeof more!=="boolean")fail();
  const entries=rows.map(row=>{
    if(!integer(row.seq,1,Number.MAX_SAFE_INTEGER)||!integer(row.page,1,MAX_PAGE)||
       typeof row.id!=="string"||!ID.test(row.id))fail();
    const data=own(row,"data")?(row.data===null?null:asBytes(row.data)):
      (row.mark===null?null:encodeInkMark(row.mark));
    if(data&&(data.length===0||data.length%8))fail();
    return {seq:row.seq,id:row.id,page:row.page,data};
  });
  const length=entries.reduce((n,x)=>n+32+(x.data?.length||0),16);
  if(length>INK_WIRE_MAX_GET)fail();
  const bytes=new Uint8Array(length),v=view(bytes);
  v.setUint32(0,PAGE,true);v.setUint32(4,entries.length,true);v.setUint32(8,more?1:0,true);
  let offset=16,previous=0;
  for(const {seq,id,page,data} of entries){
    if(seq<=previous)fail();
    previous=seq;
    v.setFloat64(offset,seq,true);writeId(bytes,offset+8,id);
    v.setUint32(offset+24,page,true);v.setUint32(offset+28,data?.length||0,true);offset+=32;
    if(data){bytes.set(data,offset);offset+=data.length;}
  }
  return bytes;
}
export function decodeInkPage(input,{views=false,packed=false}={}){
  let bytes=asBytes(input);
  if(bytes.byteOffset%8)bytes=bytes.slice();
  const v=view(bytes);
  if(bytes.length<16||bytes.length>INK_WIRE_MAX_GET||v.getUint32(0,true)!==PAGE||v.getUint32(12,true)!==0)fail();
  const count=v.getUint32(4,true),flag=v.getUint32(8,true);
  if(count>INK_WIRE_MAX_ROWS||flag>1||(flag===1&&count===0))fail();
  const changes=[];
  let offset=16,previous=0;
  for(let i=0;i<count;i++){
    if(offset+32>bytes.length)fail();
    const seq=v.getFloat64(offset,true),id=readId(bytes,offset+8),page=v.getUint32(offset+24,true),length=v.getUint32(offset+28,true);
    if(!integer(seq,previous+1,Number.MAX_SAFE_INTEGER)||!integer(page,1,MAX_PAGE)||length%8)fail();
    previous=seq;offset+=32;
    if(offset+length>bytes.length)fail();
    const data=length?bytes.subarray(offset,offset+length):null;
    const mark=data===null?null:decodeInkMark(data,{views});
    if(mark&&(mark.inkId!==id||mark.page!==page))fail();
    changes.push({seq,id,page,mark,...(packed?{data}:{})});
    offset+=length;
  }
  if(offset!==bytes.length)fail();
  return {changes,more:flag===1};
}
