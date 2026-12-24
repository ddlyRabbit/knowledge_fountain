import * as driveRuntime from "./drive-session.mjs";
const {getDriveAccess,assertDriveAccess,invalidateDriveAccess,driveRequest}=driveRuntime;
import {requireCourseBinding} from "./private-course-store.mjs";
import {LIMITS} from "./private-course-zip.mjs";
const endpoint="https://api.societyofmind.co/auth-config";
export async function pickerConfig(){try{const r=await fetch(endpoint,{credentials:"omit",cache:"no-store",redirect:"error"});if(!r.ok)return null;const c=(await r.json()).drivePicker;return /^AIza[\w-]{20,70}$/.test(c?.apiKey||"")&&/^\d{5,20}$/.test(c?.projectNumber||"")?c:null;}catch{return null;}}
let library;
function loadPicker(){
  if(window.google?.picker)return Promise.resolve();
  return library||=new Promise((resolve,reject)=>{
    const fail=()=>{library=null;reject(Error("Google Drive Picker could not load. Download the ZIP and choose it from Files instead."));};
    const script=document.createElement("script");script.src="https://apis.google.com/js/api.js";script.async=true;
    const timeout=setTimeout(fail,15000);script.onerror=()=>{clearTimeout(timeout);fail();};
    script.onload=()=>{try{window.gapi.load("picker",{callback:()=>{clearTimeout(timeout);resolve();},onerror:()=>{clearTimeout(timeout);fail();}});}catch{clearTimeout(timeout);fail();}};
    document.head.append(script);
  });
}
export async function readSelectedDriveZip(fileId,{binding=requireCourseBinding(),token}={}){
  if(!/^[A-Za-z0-9_-]{1,200}$/.test(fileId))throw Error("Invalid Drive file selection");
  const {owner}=binding;token ||= await getDriveAccess({owner,interactive:false});
  const valid=()=>{requireCourseBinding(binding);assertDriveAccess({owner,token});};
  valid();
  const base="https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(fileId),headers={Authorization:"Bearer "+token};
  const meta=await driveRequest(base+"?fields=id,name,size,mimeType,trashed,ownedByMe,shared,capabilities(canDownload)",{headers});
  valid();if(meta.status===401){invalidateDriveAccess({owner,token});throw Error("Reconnect Google Drive first.");}
  if(!meta.ok)throw Error("Choose a ZIP file from your Google Drive using the file picker.");
  const f=await meta.json(),size=Number(f.size);
  if(f.id!==fileId||f.trashed||!f.ownedByMe||f.shared||f.capabilities?.canDownload!==true||!f.name?.toLowerCase().endsWith(".zip")||!Number.isSafeInteger(size)||size<22||size>LIMITS.zip||!["application/zip","application/x-zip-compressed","application/octet-stream"].includes(f.mimeType))throw Error("Choose a private, owned ZIP of at most 64 MiB.");
  // Unlike CapacitorHttp's text metadata response, fetch streams binary bytes.
  // Never follow an authenticated redirect or use a remote, user-provided URL.
  const r=await fetch(base+"?alt=media",{headers,credentials:"omit",redirect:"error",cache:"no-store"});
  valid();if(r.status===401){invalidateDriveAccess({owner,token});throw Error("Reconnect Google Drive first.");}if(!r.ok)throw Error("Drive ZIP could not download.");
  if(Number(r.headers.get("content-length")||0)>size)throw Error("Drive ZIP size changed.");
  const reader=r.body?.getReader();if(!reader)throw Error("Streaming download unavailable.");
  const bytes=new Uint8Array(size);let pos=0;
  try{while(true){const {done,value}=await reader.read();valid();if(done)break;if(pos+value.length>size)throw Error("Drive ZIP size changed.");bytes.set(value,pos);pos+=value.length;}}catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
  if(pos!==size)throw Error("Incomplete Drive ZIP.");return bytes;
}
export async function chooseDriveZip(config,binding=requireCourseBinding()){
  if(!config)throw Error("Google Picker isn't configured. Choose the ZIP from Files or download it from Drive first.");
  const token=await getDriveAccess({owner:binding.owner,interactive:true});requireCourseBinding(binding);await loadPicker();requireCourseBinding(binding);
  const p=window.google.picker;
  const file=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Google Drive selection timed out.")),120000);
    let picker;try{
      const view=new p.DocsView(p.ViewId.DOCS).setMode(p.DocsViewMode.LIST).setMimeTypes("application/zip,application/x-zip-compressed,application/octet-stream");
      picker=new p.PickerBuilder().setDeveloperKey(config.apiKey).setAppId(config.projectNumber).setOAuthToken(token).setOrigin(location.origin).setMaxItems(1).addView(view).setCallback(data=>{
        if(data.action===p.Action.CANCEL){clearTimeout(timer);resolve(null);}
        if(data.action===p.Action.PICKED){clearTimeout(timer);const docs=data[p.Response.DOCUMENTS];resolve(docs?.length===1?docs[0][p.Document.ID]:null);}
      }).build();picker.setVisible(true);
    }catch(e){clearTimeout(timer);reject(Error("Google Drive Picker unavailable; choose a ZIP from Files instead."));}
  });
  requireCourseBinding(binding);return file?readSelectedDriveZip(file,{binding,token}):null;
}
