import {cachedCatalog,refreshCatalog} from "/course-cache.mjs";
import {isPrivateCourseId,nativePrivateAccount,privateCatalog} from "/private-course-client.mjs";

const request=new URL(location.href).searchParams.get("course")||"cpp";
const full=/^[a-z][a-z0-9-]{0,39}$/;
const view=document.querySelector("main");
let running=false,opened=false;
function notice(title,message,retry){
  const heading=document.createElement("h1");heading.textContent=title;
  const body=document.createElement("p");body.textContent=message;body.setAttribute("role","status");
  const link=document.createElement("a");link.href="/";link.textContent="Back to Courses";
  const children=[heading,body];
  if(retry){
    const button=document.createElement("button");button.type="button";button.className="catalog-refresh-button";
    button.textContent="Retry";button.onclick=boot;children.push(button);
  }
  children.push(link);view.replaceChildren(...children);
}
async function boot(){
  if(running||opened)return;
  if(!full.test(request)){notice("Course unavailable","Visit Courses to select an available course.",false);return;}
  running=true;
  notice("Opening course","Checking for saved course content…",false);
  try{
    if(isPrivateCourseId(request)) {
      const account=nativePrivateAccount();
      if(!account){notice("Private course unavailable","Sign in from Courses and try again.",false);return;}
      const match=(await privateCatalog(account)).find(c=>c.id===request);
      const current=nativePrivateAccount();
      if(!match||current?.id!==account.id||current?.token!==account.token) {
        notice("Private course unavailable","This account does not have access to that course.",false);return;
      }
      await launch(match,account.id);
      return;
    }
    const local=await cachedCatalog();
    const find=s=>s?.courses.find(c=>c.id===request&&c.status==="available");
    const selected=find(local);
    let timer,remote;
    const refresh=refreshCatalog().catch(()=>null);
    if(selected) {
      try{
        remote=await Promise.race([refresh,new Promise(resolve=>{timer=setTimeout(resolve,1100,null);})]);
      }finally{clearTimeout(timer);}
    } else {
      notice("Opening course","Downloading course content…",false);
      remote=await refresh;
    }
    let course=find(remote||local);
    if(!course&&!remote&&!local)course=find(await cachedCatalog());
    if(!course){
      if(remote)notice("Course unavailable","This course is not in the current catalog.",true);
      else notice("Connection needed","Connect to the internet and tap Retry to download this course. Existing progress and PDFs are kept.",true);
      return;
    }
    await launch(course);
  }catch(error){
    if(error?.status===401){
      notice("Sign in again","Return to Courses and sign in to open this course.",false);
      return;
    }
    notice("Course could not open","Your progress and PDFs are kept. Tap Retry to try again.",true);
    console.warn("Local course bootstrap failed",error?.message);
  }finally{running=false;}
}
async function launch(course, privateOwner=null) {
  window.PLAN=course.plan;
  window.hostedCourse=Object.freeze({id:course.id,title:course.title,mark:course.mark,path:course.path,
    progressKey:course.progressKey,...(privateOwner && {privateOwner})});
  document.title=course.title+" · Learn";
  await import("/c++/app.js");
  opened=true;
}
void boot();
window.addEventListener("online",boot);
