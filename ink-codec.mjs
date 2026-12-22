// Fast, lossless binary codec. Device cache and wire use the SAME packed
// mark, so synced records need no decompression or transcoding on the server.
// This wrapper runs in a dedicated browser worker; only visible pages decode.
import {encodeInkMark,decodeInkMark,encodeInkChanges,decodeInkPage,
  INK_WIRE_MAX_PUT} from "./ink-wire.mjs";
const MAX_BATCH=8,TARGET_BYTES=64*1024;
function pack(mark){
  return mark===null?{deleted:true}:{codec:"packed",data:encodeInkMark(mark)};
}
function unmark(row){
  if(row.deleted===true)return null;
  // A raw structured-clone record is a crash-safe journal entry until compaction.
  if(row.mark!==undefined)return row.mark;
  if(row.codec!=="packed"||!(row.data instanceof Uint8Array))
    throw Error("Invalid local ink codec.");
  return decodeInkMark(row.data);
}
export async function executeCodec(op,payload){
  if(op==="pack")return payload.map(pack);
  if(op==="unpack")return payload.map(unmark);
  if(op==="decodeWire"){
    const {changes,more}=decodeInkPage(payload,{views:true,packed:true});
    // Keep only independent mark byte buffers and metadata. A subarray
    // shares the whole response buffer: storing 256 subarrays in IndexedDB
    // would replicate the full response backing buffer 256 times.
    return {changes:changes.map(({id,seq,page,data})=>data===null?
      {id,seq,page,deleted:true}:{id,seq,page,codec:"packed",data:data.slice()}),more};
  }
  if(op==="upload"){
    const changes=[],rows=Array.isArray(payload)?payload:payload.rows;
    const maxBatch=Math.max(1,Math.min(MAX_BATCH,Number(payload.limit)||MAX_BATCH));
    let size=8;
    for(const row of rows){
      let data=null;
      if(!row.deleted){
        if(row.mark!==undefined)data=encodeInkMark(row.mark);
        else if(row.codec==="packed"&&row.data instanceof Uint8Array)data=row.data;
        else throw Error("Invalid local ink codec.");
      }
      const next=size+24+(data?.byteLength||0);
      if(next>INK_WIRE_MAX_PUT||(changes.length&&next>TARGET_BYTES))break;
      changes.push({id:row.id,data});size=next;
      if(changes.length>=maxBatch)break;
    }
    if(!changes.length)throw Error("Stroke exceeds sync limit.");
    return {body:encodeInkChanges(changes),count:changes.length};
  }
  throw Error("Unknown ink codec operation.");
}
