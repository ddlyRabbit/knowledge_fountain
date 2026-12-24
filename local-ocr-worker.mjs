// Local handwriting worker based on official Pleias OCR grayscale/C TC input and decode.
// No network fetch, PDF or account data.
import * as ort from "./vendor/ocr/ort.wasm.bundle.min.mjs";
import dictionary from "./vendor/ocr/latin-vocab.mjs";
globalThis.fetch=()=>{throw Error("OCR worker network disabled");};
let session;
async function initialize(assets){
 if(session)throw Error("OCR worker already initialized");
 ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
 ort.env.wasm.wasmPaths={mjs:new URL("./vendor/ocr/ort-wasm-simd-threaded.mjs",import.meta.url).href};
 ort.env.wasm.wasmBinary=new Uint8Array(assets["ort-wasm-simd-threaded.wasm"]);
 session=await ort.InferenceSession.create(assets["inference.onnx"],{executionProviders:["wasm"],graphOptimizationLevel:"all"});

}
function preprocess({width,height,pixels}){
 if(!Number.isInteger(width)||!Number.isInteger(height)||Math.max(width,height)>1600||Math.min(width,height)<1||pixels.byteLength!==width*height*4)throw Error("Invalid local image");
 const input=new OffscreenCanvas(width,height),ctx=input.getContext("2d"),raw=new Uint8ClampedArray(pixels);
 ctx.putImageData(new ImageData(raw,width,height),0,0);
 let left=width,top=height,right=-1,bottom=-1;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;if(raw[i+3]>128&&(raw[i]+raw[i+1]+raw[i+2])/3<160){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}}
 if(right<left||bottom<top)return null;
 const pad=Math.max(2,Math.round((bottom-top)*.09));left=Math.max(0,left-pad);right=Math.min(width-1,right+pad);top=Math.max(0,top-pad);bottom=Math.min(height-1,bottom+pad);
 const cw=right-left+1,ch=bottom-top+1,H=64,scaled=Math.max(4,Math.min(2048,Math.round(H*cw/ch))),W=Math.ceil(scaled/4)*4;
 const c=new OffscreenCanvas(scaled,H),out=c.getContext("2d",{willReadFrequently:true});out.drawImage(input,left,top,cw,ch,0,0,scaled,H);
 const rgba=out.getImageData(0,0,scaled,H).data,values=new Float32Array(H*W);
 for(let y=0;y<H;y++)for(let x=0;x<scaled;x++){const i=(y*scaled+x)*4;values[y*W+x]=1-(rgba[i]*.299+rgba[i+1]*.587+rgba[i+2]*.114)/255;}
 return [new ort.Tensor("float32",values,[1,1,H,W]),new ort.Tensor("int64",new BigInt64Array([BigInt(scaled)]),[1])];
}
function decode(lg,ln){
 const dims=lg.dims,data=lg.data;const [N,steps,classes]=dims;const limit=Number(ln.data[0]);
 if(N!==1||classes!==dictionary.length+2||!Number.isSafeInteger(limit)||limit>steps||limit<1||data.length!==N*steps*classes)throw Error("Unexpected model shape "+dims);
 let text="",previous=-1,count=0,sum=0,min=1,margin=1;
 for(let t=0;t<limit;t++){
  let max=-Infinity,second=-Infinity,id=0;
  for(let j=0;j<classes;j++){const v=data[t*classes+j];if(v>max){second=max;max=v;id=j;}else if(v>second)second=v;}
  if(!Number.isFinite(max)||id===1)return {text:"",confidence:0,min:0,margin:0};
  if(id!==previous&&id>1){let z=0;for(let j=0;j<classes;j++)z+=Math.exp(data[t*classes+j]-max);
   const p=1/z,m=p-Math.exp(second-max)/z;sum+=p;min=Math.min(min,p);margin=Math.min(margin,m);count++;text+=dictionary[id-2];}
  previous=id;
 }
 return {text:text.trim(),confidence:count?sum/count:0,min:count?min:0,margin:count?margin:0};
}
async function recognize(image){
 if(!session)throw Error("Local handwriting model not ready");
 const tensors=preprocess(image);if(!tensors)return {text:"",confidence:0,min:0,margin:0};
 let values;try{values=await session.run({[session.inputNames[0]]:tensors[0],[session.inputNames[1]]:tensors[1]});return decode(values[session.outputNames[0]],values[session.outputNames[1]]);}
 finally{for(const t of tensors)t.dispose();for(const t of Object.values(values||{}))t.dispose();}
}
self.onmessage=async({data})=>{const {id,type}=data;try{if(type==="initialize"){await initialize(data.assets);self.postMessage({id,ready:true});}else self.postMessage({id,result:await recognize(data.image)});}catch(error){self.postMessage({id,error:String(error?.message||error).slice(0,300)});}};
