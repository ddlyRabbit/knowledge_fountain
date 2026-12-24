import {inspectCourseZip} from "./private-course-format.mjs";
self.onmessage=async event=>{
 try{
  const result=await inspectCourseZip(event.data);
  self.postMessage({ok:true,result},[...result.files.values()].map(bytes=>bytes.buffer));
 }catch(error){self.postMessage({ok:false,error:String(error?.message||"Invalid course ZIP").slice(0,500)});}
};
