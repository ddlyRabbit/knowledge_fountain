import { OPTIONAL_READ_CATALOG_PATH, validateHostedCourseCatalog } from "./course-catalog.mjs";
import { isPrivateCourseId, privateCatalog, storedAccount } from "./private-course-client.mjs";

const view = document.getElementById("view");
const root = new URL(".", import.meta.url);
const scriptUrl = new URL(import.meta.url);
const appVersion = scriptUrl.searchParams.get("app");
const locator = new URL(location.href).searchParams.getAll("course");
const explicitID=coursePath(location.pathname)==="/c++/"&&locator.length===1&&/^[a-z0-9-]{1,100}$/.test(locator[0])?locator[0]:null;
const driveID=explicitID&&/^drive-[a-f0-9]{32}$/.test(explicitID)?explicitID:null;
const privateID=explicitID&&isPrivateCourseId(explicitID)?explicitID:null;
const publicID=explicitID&&!privateID&&!driveID?explicitID:null;
let opening = false;
let opened = false;

function coursePath(pathname) {
  try { return decodeURIComponent(pathname).replace(/\/index\.html$/, "/"); }
  catch (_) { return null; }
}

function notice(title, message, retry) {
  const h = document.createElement("h1");
  const p = document.createElement("p");
  h.textContent = title;
  p.textContent = message;
  p.setAttribute("role", "status");
  view.replaceChildren(h, p);
  const link = document.createElement("a");
  link.href = "/";
  link.textContent = "Back to Courses";
  view.append(link);
  if (retry) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    button.textContent = "Retry";
    button.addEventListener("click", openCourse);
    view.append(" ", button);
  }
}

async function openPrivate(signal) {
  const web = window.learnWebSession;
  if (!web?.canonical() || document.body.hasAttribute("data-learn-preview")) return null;
  const session = await web.probe({ signal });
  const owner = String(session?.user?.id ?? "");
  if (!/^[0-9]{1,20}$/.test(owner) || session.enabled !== true || signal.aborted) return null;
  const course = (await privateCatalog({ id: owner }, { signal })).find(item => item.id === privateID);
  if (!course || signal.aborted) return null;
  // Seed the existing owner-keyed C++/Learn identity before the shared renderer
  // initializes, using only the verified HttpOnly cookie response.
  localStorage.setItem("cpp-refresh-account-v1", JSON.stringify(web.account(session, storedAccount())));
  return { ...course, privateOwner: owner };
}

async function openCourse() {
  if (opening || opened) return;
  opening = true;
  notice("Opening course", "Loading the latest course content…", false);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    let course;
    const preview=document.body.hasAttribute("data-learn-preview");
    const tools=preview?null:await import("./web-study.mjs").catch(()=>null);
    if(tools)window.learnStudy=tools.study;
    if (driveID) {
      const web=window.learnWebSession;if(!web?.canonical()||preview)throw Error("Sign in to Learn first.");
      const offline=navigator.onLine===false,prior=storedAccount();
      const session=offline?{enabled:prior.cookie===true,user:prior.user}:await web.probe({signal:controller.signal}),owner=String(session?.user?.id??"");
      if(session?.enabled!==true||!/^\d{1,20}$/.test(owner)||controller.signal.aborted)throw Error("Sign in to Learn first.");
      if(!offline)localStorage.setItem("cpp-refresh-account-v1",JSON.stringify(web.account(session,prior)));
      const mod=await import("./private-course-store.mjs"),state=mod.bindCourseDrive(),binding=mod.requireCourseBinding();
      const manifest=await mod.privateCourses.get(driveID,binding,{online:navigator.onLine!==false&&!state.needsAuthorization});
      if(controller.signal.aborted)throw Error("Course loading timed out.");
      window.drivePrivateCourse={manifest,binding,offlineIdentity:offline};course={...manifest.course,privateOwner:owner};
    } else if (privateID) {
      course = await openPrivate(controller.signal);
    } else if(tools) {
      const path=coursePath(location.pathname);
      const find=catalog=>catalog?.courses.find(item=>item.status==="available"&&(publicID?item.id===publicID:item.path===path));
      const local=find(await tools.savedCatalog());
      const refresh=tools.refreshPublic();
      if(local){
        const previous=JSON.stringify(local);
        course=local;
        refresh.then(snapshot=>{
          const latest=find(snapshot);
          if(latest&&JSON.stringify(latest)!==previous)tools.offerRefresh("New course content available.");
        }).catch(()=>{});
      }else course=find(await refresh);
    } else {
      const response = await fetch(OPTIONAL_READ_CATALOG_PATH, {
        signal: controller.signal, credentials: "omit", redirect: "error",
      });
      if (!response.ok || !/^application\/json\b/i.test(response.headers.get("content-type") || "")) throw Error("Missing course catalog");
      const catalog = validateHostedCourseCatalog(await response.json());
      const path = coursePath(location.pathname);
      course = catalog.courses.find(item => item.status === "available" && (publicID?item.id===publicID:item.path===path));
    }
    if (!course) {
      notice("Course unavailable", privateID
        ? "Open Courses and sign in to Learn. If you are already signed in, check that your account has access to this course."
        : "Choose an available course from the library.", false);
      return;
    }
    window.PLAN = document.body.hasAttribute("data-learn-preview")
      ? JSON.parse(JSON.stringify(course.plan).replace(/https:\/\/learn\.societyofmind\.co(?=\/[a-z0-9+_-]+\/read\/lessons\/)/gi, location.origin))
      : course.plan;
    // The Android shell serves its own origin locally, so v1 links use the
    // public Pages host. Web and PR previews serve these same files via Learn.
    if (course.id === "cpp") {
      for (const day of window.PLAN.days) {
        day.build = day.build.replace(
          /https:\/\/ddlyrabbit\.github\.io\/knowledge_fountain\/read\/build\/(\d{2}\.html)(?=")/,
          root.href + "read/build/$1"
        );
      }
    }
    window.hostedCourse = Object.freeze({
      id: course.id, title: course.title, mark: course.mark, path: course.path, assetBase: root.href,
      progressKey: course.progressKey,
      ...(course.privateOwner && { privateOwner: course.privateOwner }),
    });
    document.title = course.title + " · Learn";
    const renderer = new URL("app.js", root);
    if (appVersion !== null) renderer.searchParams.set("v", appVersion);
    await import(renderer.href);
    opened = true;
  } catch (_) {
    notice("Course could not open", "Your progress and PDFs are unchanged. Try loading the course again.", true);
  } finally {
    clearTimeout(timeout);
    opening = false;
  }
}

// Only the web entry point adds this notice, next to the book upload controls.
new MutationObserver(() => {
  const book = view.querySelector(".book-guide ~ section.book");
  if (!book || view.querySelector("[data-book-privacy]")) return;
  const note = document.createElement("p");
  note.className = "muted";
  note.dataset.bookPrivacy = "";
  const link = document.createElement("a");
  link.href = "/privacy/";
  link.textContent = "Learn privacy notice";
  note.append("About private PDF storage and sync: ", link);
  book.before(note);
}).observe(view, { childList: true });

void openCourse();
window.addEventListener("online", openCourse);

if (privateID || driveID) {
  window.addEventListener("pagehide", event => {
    if (event.persisted) document.body.hidden = true;
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });
}
