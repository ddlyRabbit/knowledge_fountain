import {cachedCatalog,refreshCatalog} from "/course-cache.mjs";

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
    window.PLAN=course.plan;
    window.hostedCourse=Object.freeze({id:course.id,title:course.title,path:course.path,progressKey:course.progressKey});
    document.title=course.title+" · Learn";
    const brand=document.querySelector(".top-left .brand");if(brand)brand.textContent=course.title;
    await import("/c++/app.js");
    opened=true;
  }catch(error){
    notice("Course could not open","Your progress and PDFs are kept. Tap Retry to try again.",true);
    console.warn("Local course bootstrap failed",error?.message);
  }finally{running=false;}
}
void boot();
window.addEventListener("online",boot);
