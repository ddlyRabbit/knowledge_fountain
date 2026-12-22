// Lossless packed binary conversion runs away from the reader's UI thread.
import { executeCodec } from "./ink-codec.mjs";
self.onmessage=async ({data:{id,op,payload}})=>{
  try {
    const value=await executeCodec(op,payload);
    self.postMessage({id,value});
  }catch(error){
    self.postMessage({id,error:String(error?.message||error)});
  }
};

self.postMessage({ready:true});
