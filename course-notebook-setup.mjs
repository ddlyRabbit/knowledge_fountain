// Starting a course sets up its one notebook, in the Learn folder of the
// learner's own Drive, without opening it. Needs a signed-in learner whose
// sign-in covers Drive; otherwise nothing is created and it tries again later.
import {sectionContext} from "./study-mode.mjs";
const done=(owner,course)=>"learn-course-notebook:"+owner+":"+course;
const running=new Set();
export async function setUpCourseNotebook({owner,course,plan,day,step,current}){
  const key=done(owner,course.id);
  if(running.has(key)||navigator.onLine===false)return false;
  try{if(localStorage.getItem(key))return false;}catch{return false;}
  running.add(key);
  try{
    const drive=await import("/c++/drive-session.mjs");
    const ready=()=>{const s=drive.driveSessionStatus();return current()&&s.owner===String(owner)&&s.workspaceConnected?s:null;};
    if(!ready()&&!await drive.autoConnectDrive({allowCreate:true}))return false;
    const grant=await (await import("/c++/membership-learn.mjs")).beginLearnWorkspace();
    const session=ready();if(!session||!grant.writable||!grant.stillCurrent())return false;
    const [{Library},{InkStore},{SyncEngine},{CourseNotebooks},{fileCourseNotebook},{syncFolderCatalog}]=await Promise.all(["library","ink","sync","course-notebooks","learn-folder","folder-model"].map(f=>import("/c++/notebooks/src/"+f+".js")));
    const library=new Library();await library.open();
    const sync=new SyncEngine(library,await InkStore.open(),{cloudAdapter:drive.studyDriveAdapter,admitSync:()=>!!ready()&&window.learnReleasePolicy?.required!==true});
    const binding={provider:"google",accountId:session.accountId};
    const {document:doc}=await new CourseNotebooks({library,cloudAdapter:drive.studyDriveAdapter,sync}).open(sectionContext(course,plan,day,step));
    if(!ready()||!grant.stillCurrent())return false;
    await fileCourseNotebook(library,doc.id,binding);
    const check=async()=>{if(!ready())throw Error("Account changed.");};
    await syncFolderCatalog(library,binding,await sync._backend(binding),{check});
    await (sync.syncDocument?sync.syncDocument(doc.id):sync.sync("google"));
    try{localStorage.setItem(key,"1");}catch{}
    return true;
  }finally{running.delete(key);}
}
