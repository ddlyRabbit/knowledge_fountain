import {libraryHead} from "./discovery.js";
import {legalFooterCSS,legalFooterLinks} from "./privacy.js";
// The home page at learn.societyofmind.co: one card per course.

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function topicTags(topics=[]) {
  return topics.length ? `<ul class="topics">${topics.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
}

function card(c) {
  const tag = c.status === "coming-soon" ? "div" : "a";
  const attrs = c.status === "coming-soon" ? ' aria-disabled="true"' : ` href="${esc(c.path)}" data-key="${esc(c.progressKey || "")}"`;
  const cta = c.status === "coming-soon" ? '<span class="go off">Coming soon</span>' : '<span class="go">Start the course</span>';
  return `
  <${tag} class="course${c.status === "coming-soon" ? " is-soon" : ""}${c.theme ? " t-" + esc(c.theme) : ""}"${attrs}>
    <div class="art" aria-hidden="true">
      <span class="mark">${esc(c.mark)}</span>
      <pre class="code">${esc(c.code || "")}</pre>
    </div>
    <div class="body">
      <div class="eyebrow">${esc(c.eyebrow)}</div>
      <h2>${esc(c.title)}</h2>
      <p class="tag">${esc(c.tagline)}</p>
      <dl class="stats">${c.stats.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>
      ${topicTags(c.topics)}
      <div class="cta">${cta}</div>
    </div>
  </${tag}>`;
}

export function homePage(catalog=[], { preview = false, summaries = [], website = catalog.length > 0, provider = "github", authProvider = provider, appleAvailable=false, notebooksWebUrl="" } = {}) {
  provider=["google","github"].includes(authProvider)?authProvider:"pending";
  const providerName=provider==="google"?"Google":provider==="github"?"GitHub":"";
  const signInCaption=appleAvailable||provider==="google"?"Sign in":providerName?"Sign in with "+providerName:"Sign in";
  const neutralMark='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c0-4 3-6.1 7.5-6.1s7.5 2.1 7.5 6.1"/></svg>';
  const googleMark='<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.2 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l8 6.21C12.45 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.59 2.96-2.14 5.48-4.68 7.16l7.74 6C44.52 38 46.98 31.89 46.98 24.55z"/><path fill="#FBBC05" d="M10.53 28.57a14.45 14.45 0 0 1 0-9.14l-8-6.21a24 24 0 0 0 0 21.56l8-6.21z"/><path fill="#34A853" d="M24 48c6.47 0 11.91-2.12 15.88-5.77l-7.74-6c-2.15 1.45-4.91 2.31-8.14 2.31-6.26 0-11.55-4.22-13.44-9.94l-8 6.21C6.51 42.62 14.62 48 24 48z"/></svg>';
  const legacyMark='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
  let notebooksHref="";
  if(!preview&&typeof notebooksWebUrl==="string"&&notebooksWebUrl){
    try {const u=new URL(notebooksWebUrl);if(u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&
      (u.hostname==="societyofmind.co"||u.hostname.endsWith(".societyofmind.co")))notebooksHref=u.href;}catch{}
  }
  const notebooksLink=notebooksHref?`<a class="home-notebooks" href="${esc(notebooksHref)}" target="_blank" rel="noopener noreferrer">Notebooks</a>`:"";
  // Shown only where the Notebooks address is not set.
  const blogLink='<a class="home-blog" href="https://societyofmind.co/" target="_blank" rel="noopener noreferrer">Society of Mind | Blogs</a>';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${catalog.length && !preview ? '<link rel="manifest" href="/c++/learn.webmanifest"><link rel="apple-touch-icon" href="/c++/learn-192.png"><link rel="stylesheet" href="/c++/study.css"><link rel="stylesheet" href="/c++/concept-mind.css">' : ''}
${catalog.length && !preview ? libraryHead(catalog,summaries) : '<title>Learn · Society of Mind</title>'}
<meta name="theme-color" content="#F1E7DE" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#131419" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/c++/layers.svg?v=2">
<link rel="stylesheet" href="/c++/learn.css?v=51">
${!preview ? '<link rel="stylesheet" href="/c++/private-course.css"><script type="module" src="/c++/private-course-ui.mjs"></script>' : ''}
<link rel="stylesheet" href="/c++/tour.css"><script type="module" src="/c++/tour.mjs"></script><script type="module" src="/c++/sign-in.mjs"></script>
${catalog.length ? `<style>
.library .course[hidden]{display:none}
.library .listing .body{padding-top:var(--inset)}
.library .listing .tag{overflow-wrap:anywhere}
.library header .home-nav{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;column-gap:16px}
.library .home-nav .brand{justify-self:start}
.library .home-nav .acct{justify-self:end}
.library .home-nav .home-actions{justify-self:end;display:flex;align-items:center;gap:8px;min-width:0}
.library .home-nav .home-install{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:8px 14px;border:0;border-radius:10px;background:var(--action);color:#fff;font:600 14px/1.2 var(--sans);cursor:pointer;white-space:nowrap}
@media(max-width:480px){.library .home-nav .home-install{width:40px;padding:0;justify-content:center}.library .home-nav .home-install span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}
.library .home-nav .home-install[hidden]{display:none}
.library .home-nav [role="status"]{justify-self:end;color:var(--mute);font-size:13px;text-align:right}
.library .home-nav .home-notebooks,.library .home-nav .home-blog{display:inline-flex;align-items:center;min-height:44px;color:var(--accent);font-size:14px;font-weight:600;text-decoration:underline;text-underline-offset:.2em}
.library .home-nav .home-blog,.library .home-nav .home-notebooks{justify-self:end;white-space:nowrap}
.library footer.home-footer{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:0 24px}
@media(max-width:520px){
  .library header .home-nav{grid-template-columns:minmax(0,1fr) auto;column-gap:8px;row-gap:0;padding-bottom:4px}
  .library .home-nav .home-blog,.library .home-nav .home-notebooks{grid-column:1/-1;justify-self:start}
  .library .home-nav .brand{white-space:nowrap}
  /* With Notebooks the bar stays on one line, down to the narrowest phones. */
  .library header .home-nav:has(.home-notebooks){display:flex;align-items:center;gap:6px;min-height:64px;padding-block:8px}
  .library .home-nav:has(.home-notebooks) .brand{margin-right:auto;gap:6px;font-size:15px}
  .library .home-nav:has(.home-notebooks) .brand::before{width:22px;height:22px}
  .library .home-nav .home-notebooks{order:1;font-size:13px}
  .library .home-nav:has(.home-notebooks) :is(.acct,.home-actions){order:2}
  .library .home-nav:has(.home-notebooks) .acct:not(.in) svg{display:none}
  .library .home-nav:has(.home-notebooks) .acct{padding:8px 9px;font-size:13px}
  .library .home-nav:has(.home-notebooks) .acct.in{padding:4px}
  .library .home-nav:has(.home-notebooks) .acct.in:has(img) span{display:none}
  .library .home-nav:has(.home-notebooks) .home-actions{gap:6px}
  .library .home-nav:has(.home-notebooks) .home-install{width:36px;min-height:36px}
  .library .home-nav [role="status"]{max-width:112px}
}
/* Room for wide fallback fonts too. */
@media(max-width:374px){.library header .home-nav:has(.home-notebooks),.library .home-nav:has(.home-notebooks) .home-actions{gap:4px}.library .home-nav:has(.home-notebooks) .brand{font-size:14px;gap:4px}.library .home-nav .home-notebooks{font-size:12.5px}}
@media(max-width:359px){.library .home-nav:has(.home-notebooks) .home-install{display:none}}
@media(max-width:339px){.library .home-nav:has(.home-notebooks) .brand{font-size:13px}.library .home-nav:has(.home-notebooks) .brand::before{width:18px;height:18px}.library .home-nav:has(.home-notebooks) .acct{padding:8px 7px;font-size:12.5px}}
</style>` : ''}${website ? '\n'+legalFooterCSS : ''}
</head>
<body class="library" data-auth-provider="${provider}">
<header><div class="wrap${catalog.length ? ' home-nav' : ''}"><a class="brand" href="/">Society of Mind <span>Learn</span></a><a class="acct" id="acct" aria-label="${signInCaption}" href="${appleAvailable?"/c++/#/settings":"https://api.societyofmind.co/login?return=https%3A%2F%2Flearn.societyofmind.co%2F"}">${appleAvailable?neutralMark:provider==="google"?googleMark:provider==="github"?legacyMark:neutralMark}<span>Sign in</span></a>${catalog.length?notebooksLink||blogLink:""}</div></header>
<main class="wrap">
  <section class="hero">
    <h1>Learn by doing, one day at a time.</h1>
    <p>Build robotics skills with daily readings, videos, coding projects, and practice problems.</p>
  </section>
  <section class="courses" aria-label="Courses">
    ${catalog.map(card).join("")}
    ${summaries.map(c=>`<a class="course listing" href="${esc(c.path)}">
      <div class="body"><div class="eyebrow">Sign-in and course access required</div>
      <h2>${esc(c.title)}</h2><p class="tag">${esc(c.description)}</p>
      ${topicTags(c.topics)}
      <div class="cta"><span class="go">View course details</span></div></div></a>`).join("")}
  </section>
${catalog.length ? `<template id="enrolled-course-card">${card({status:"available",path:"#",mark:"",code:"",eyebrow:"",title:"",tagline:"",stats:[],topics:[]})}</template>` : ""}
${catalog.length ? '' : '  <p class="blog-nudge">More from Society of Mind: <a href="https://societyofmind.co/" target="_blank" rel="noopener noreferrer">visit the blog</a>.</p>\n'}</main>
${website ? `<footer class="wrap home-footer"><span>Progress saves in this browser. Sign in with ${providerName} to sync across devices.</span>${legalFooterLinks()}<button type="button" data-som-tour-replay>Quick tour</button></footer>` : '<footer class="wrap">Progress saves in this browser. Sign in to sync across devices. <button type="button" data-som-tour-replay>Quick tour</button></footer>'}
<script src="/c++/learn-web-session.js?v=2"></script>
<script>
(function () {
  var API = "https://api.societyofmind.co", AKEY = "cpp-refresh-account-v1";
  window.learnAuthProvider=${JSON.stringify(provider)};
  var b = document.getElementById("acct");
  var loginLink = b.cloneNode(true), alternativeSignIn=${JSON.stringify(Boolean(appleAvailable))};
  const signInMarks={google:${JSON.stringify(googleMark)},github:${JSON.stringify(legacyMark)}};
  function paintProvider(provider){
    if(window.tabletOffline&&typeof window.learnNativeSession?.consumeGoogle!=="function"){provider="github";alternativeSignIn=false;}
    if(provider!=="google"&&provider!=="github")return;
    window.learnAuthProvider=provider;document.body.dataset.authProvider=provider;
    loginLink.innerHTML=(alternativeSignIn?${JSON.stringify(neutralMark)}:signInMarks[provider])+'<span>Sign in</span>';
    loginLink.setAttribute("aria-label",alternativeSignIn?"Sign in":provider==="google"?"Sign in":"Sign in with GitHub");
    if(alternativeSignIn||window.__somIOSNative===true)loginLink.href=window.tabletOffline?"/c++/index.html#/settings":"/c++/#/settings";
    if(!b.classList.contains("in")){
      b.replaceChildren(...loginLink.cloneNode(true).childNodes);
      b.setAttribute("aria-label",loginLink.getAttribute("aria-label"));if(alternativeSignIn)b.href=loginLink.href;
    }
    window.dispatchEvent(new Event("learn-auth-provider-change"));
  }
  function get() { try { return JSON.parse(localStorage.getItem(AKEY)) || {}; } catch (e) { return {}; } }
  function paint(a) {
    a = a || get();
    if (!(a.token || a.cookie === true) || !a.user) {
      if (b.classList.contains("in")) {
        b.replaceChildren(...loginLink.cloneNode(true).childNodes);
        b.href = window.__somIOSNative===true?"/c++/#/settings":loginLink.href; b.setAttribute("aria-label",loginLink.getAttribute("aria-label")); b.removeAttribute("title"); b.classList.remove("in");
      }
      return;
    }
    var u = a.user || {};
    b.textContent = "";
    if (u.avatar && u.avatar.indexOf("https://") === 0) { var i = document.createElement("img"); i.src = u.avatar; i.alt = ""; b.appendChild(i); }
    var s = document.createElement("span"); s.textContent = u.login || "Account"; b.appendChild(s);
    b.removeAttribute("aria-label"); b.href = "/c++/#/settings"; b.title = "Signed in. Open your progress and account."; b.classList.add("in");
  }
  function msg(t) { var m = document.createElement("div"); m.className = "acct-msg"; m.textContent = t; document.querySelector(".hero").appendChild(m); }
  var h = location.hash, m = h.match(/^#login=([A-Za-z0-9_-]+)$/), e = h.match(/^#login-error=([a-z]+)$/);
  if (m || e) history.replaceState(null, "", location.pathname + location.search);
  if (e) msg(e[1] === "cancelled" ? "Sign-in was cancelled." : "Sign-in didn't finish. Try again.");
  if(window.__somIOSNative===true){alternativeSignIn=true;b.href="/c++/#/settings";loginLink.href="https://api.societyofmind.co/login?drive=0&return="+encodeURIComponent(location.origin+"/");}
  var web = window.learnWebSession;
  function adoptGrant(result) {
    const u=result?.user,owner=String(u?.id??"");
    if(u?.provider!=="google"||!u.googleSub||!owner)return;
    import("/c++/drive-session.mjs").then(drive=>{
      if(localOwner(get())!==owner||get()?.user?.googleSub!==u.googleSub)return;
      drive.bindStudyDriveHost({owner:()=>localOwner(get()),googleSub:()=>get()?.user?.provider==="google"?get().user.googleSub:null});
      return web?.adoptDriveGrant?.(result);
    }).catch(()=>{});
  }
  function store(value) {
    const oldOwner=localOwner(get());
    try { localStorage.setItem(AKEY, JSON.stringify(value)); } catch (error) {}
    if(oldOwner!==localOwner(value))window.dispatchEvent(new Event("learn-study-owner-change"));
    paint(value);
  }
  const grid = document.querySelector(".courses");
  const cardTemplate = document.getElementById("enrolled-course-card");
  const listings = grid.querySelectorAll(".listing");
  const publicLinks = grid.querySelectorAll(".course[data-key]");
  let admittedNodes = [], admittedOwner = null, admittedSignature = "";
  let catalogRequest = null, sessionReady = false;
  void import("/c++/learn-release-policy.mjs").then(m=>m.startLearnReleasePolicy()).catch(()=>{});
  const study = cardTemplate && !window.tabletOffline ? import("/c++/web-study.mjs")
    .then(module=>module.homeTools(grid)).catch(()=>null) : null;
  let studyEpoch=0;
  function updateTools(privateCourses=[]) {
    const epoch=++studyEpoch;
    study?.then(paint=>{if(epoch===studyEpoch)paint?.(localOwner(get()),privateCourses)});
  }
  updateTools();
  function localOwner(account) {
    return (account.cookie === true || account.token) && /^[0-9]{1,20}$/.test(String(account.user?.id))
      ? String(account.user.id) : "guest";
  }
  // Resume durable annotation batches on the launcher as well as course pages.
  // Never load a PDF or use a different signed-in account's pending queue.
  let homeInkJob=null,homeInkOwner=null;
  function resumeHomeInk(){
    if(window.learnReleasePolicy?.required===true)return;
    const account=get(),owner=localOwner(account);
    const native=!!window.tabletOffline;
    if(owner==="guest"||navigator.onLine===false||
      (native?!account.token:!sessionReady||account.cookie!==true))return;
    if(homeInkJob&&homeInkOwner===owner)return;
    const current=()=>{
      const active=get();
      return localOwner(active)===owner&&(native?
        !!active.token&&active.token===account.token:active.cookie===true&&sessionReady);
    };
    homeInkOwner=owner;
    const job=import("/c++/ink-layer.mjs?v=2").then(ink=>{
      if(!current())return;
      return ink.resumeAccountPending(owner,scope=>{
        if(scope[0]!==owner||!current())throw Error("Account changed.");
        const prefix="/courses/"+encodeURIComponent(scope[1]);
        return async(path,opts={})=>{
          if(window.learnReleasePolicy?.required===true&&!["GET","HEAD"].includes(String(opts.method||"GET").toUpperCase()))throw Error("Update required before synchronizing new changes.");
          if(!current())throw Error("Account changed.");
          const headers={...opts.headers};
          if(native)headers.Authorization="Bearer "+account.token;
          else headers["X-Learn-Account"]=owner;
          const response=await fetch(API+prefix+path,{...opts,headers,...(!native?{credentials:"include"}:{})});
          if(!current())throw Error("Account changed.");
          if(!response.ok){
            const detail=await response.json().catch(()=>({}));
            const error=new Error(detail.error||"Ink sync failed ("+response.status+")");
            error.status=response.status;
            throw error;
          }
          return response;
        };
      });
    }).catch(()=>{}).finally(()=>{if(homeInkJob===job){homeInkJob=null;homeInkOwner=null;}});
    homeInkJob=job;
  }
  window.addEventListener("online",resumeHomeInk);
  window.addEventListener("focus",resumeHomeInk);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)resumeHomeInk();});
  function paintProgress(link, owner) {
    let continued = false;
    try {
      const key = link.getAttribute("data-key");
      const snapshot = JSON.parse(localStorage.getItem(key + ":" + owner) || "{}");
      continued = Object.values(snapshot.checks || {}).some(Boolean);
    } catch (_) {}
    link.querySelector(".go").textContent = continued ? "Continue" : "Start the course";
  }
  function clearAdmitted() {
    updateTools();
    listings.forEach(link => link.hidden = false);
    admittedNodes.forEach(node => node.remove());
    admittedNodes = []; admittedOwner = null; admittedSignature = "";
  }
  function enrolledCard(course, owner) {
    const link = cardTemplate.content.querySelector(".course").cloneNode(true);
    function text(selector, value) { link.querySelector(selector).textContent = value; }
    function item(tag, value) { const node = document.createElement(tag); node.textContent = value; return node; }
    link.href = "/c++/?course=" + encodeURIComponent(course.id);
    link.dataset.key = course.progressKey;
    if (course.theme) link.classList.add("t-" + course.theme);
    text(".mark", course.mark);
    text(".code", course.code || "");
    text(".eyebrow", course.eyebrow);
    text("h2", course.title);
    text(".tag", course.tagline);
    const stats = link.querySelector(".stats");
    for (const [value, label] of course.stats) {
      const row = document.createElement("div"); row.append(item("dt", value), item("dd", label)); stats.append(row);
    }
    if (course.topics.length) {
      const topics = document.createElement("ul"); topics.className = "topics";
      topics.append(...course.topics.map(topic => item("li", topic)));
      link.querySelector(".cta").before(topics);
    }
    paintProgress(link, owner);
    return link;
  }
  function showAdmitted(courses, owner) {
    const signature = JSON.stringify(courses.map(({plan, ...metadata}) => metadata));
    if (admittedOwner !== owner || signature !== admittedSignature) {
      clearAdmitted();
      admittedNodes = courses.map(course => enrolledCard(course, owner));
      const admittedPaths = new Set(courses.map(c => "/courses/" + c.id.slice(8) + "/"));
      listings.forEach(link => link.hidden = admittedPaths.has(link.pathname));
      grid.append(...admittedNodes);
      admittedOwner = owner; admittedSignature = signature;
    } else admittedNodes.forEach(link => paintProgress(link, owner));
    updateTools(courses);
  }
  const privateClient = cardTemplate ? import("/c++/private-course-client.mjs") : null;
  // Saved cards for the signed-in account appear at once, before any request.
  function showSaved() {
    const account = get(), owner = localOwner(account);
    if (!privateClient || owner === "guest" || account.cookie !== true) return;
    privateClient.then(client => {
      const current = get();
      if (admittedOwner === null && current.cookie === true && localOwner(current) === owner) {
        const saved = client.cachedPrivate(owner);
        if (saved.length) showAdmitted(saved, owner);
      }
    }).catch(() => {});
  }
  // The course list can be requested together with the browser sign-in check.
  let early = null;
  async function refreshAdmitted() {
    if (!cardTemplate || !sessionReady) return;
    catalogRequest?.abort();
    const account = get(), owner = localOwner(account);
    publicLinks.forEach(link => paintProgress(link, owner));
    if (owner !== admittedOwner || account.cookie !== true) clearAdmitted();
    if (owner === "guest" || account.cookie !== true) {
      // Stop a list request that started before sign-out, so it can't save cards again.
      early?.controller.abort(); early = null;
      privateClient?.then(client => client.forgetPrivate()).catch(() => {});
      return;
    }
    showSaved();
    const request = catalogRequest = new AbortController();
    try {
      const client = await privateClient;
      if (request.signal.aborted) return;
      if (early && early.owner !== owner) early.controller.abort();
      const pending = early && early.owner === owner ? early.courses : client.privateCatalog({ id: owner }, { signal: request.signal });
      early = null;
      const courses = await pending;
      const current = get();
      if (request.signal.aborted || current.cookie !== true || localOwner(current) !== owner) return;
      showAdmitted(courses, owner);
    } catch (_) {
      // Offline or unavailable: keep the saved cards; only a refusal removes them.
    }
  }
  if (cardTemplate) {
    window.addEventListener("storage", event => {
      if (event.key === AKEY || event.key === null) { paint(); void refreshAdmitted(); }
    });
    window.addEventListener("pageshow", event => {
      if (event.persisted) { clearAdmitted(); void refreshAdmitted(); }
    });
    window.addEventListener("online", refreshAdmitted);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void refreshAdmitted();
    });
  }
  publicLinks.forEach(link => paintProgress(link, localOwner(get())));
  function legacyStart() {
    if (m) {
      fetch(API + "/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: m[1] }) })
        .then(function (r) { return r.json().then(function (x) { if (!r.ok) throw new Error(x.error || "sign-in failed"); return x; }); })
        .then(function (x) { store({ token: x.token, user: x.user, dirty: true, first: true, synced: 0 }); adoptGrant(x); resumeHomeInk(); })
        .catch(function (err) { msg("Sign-in didn't finish: " + err.message); });
    }
    paint();
    resumeHomeInk();
  }
  if (web && web.canonical()) {
    const prior = get();
    showSaved();
    if (privateClient && !m && prior.cookie === true && localOwner(prior) !== "guest") {
      const owner = localOwner(prior);
      const controller = new AbortController();
      early = { owner, controller, courses: privateClient.then(client => client.privateCatalog({ id: owner }, { signal: controller.signal })) };
      early.courses.catch(() => {});
    }
    web.probe().then(async function (result) {
      if (result.enabled === false) {
        if (!web.hasCookie(prior)) legacyStart();
        return;
      }
      if (m) result = await web.signIn(m[1]);
      else if (!result.user && prior.token) {
        try { result = await web.signIn(null, prior.token); }
        catch (error) { if (error.status !== 401) throw error; }
      }
      const current = web.account(result, prior);
      if (current.user && m) { current.first = true; current.dirty = true; }
      store(current);
      paintProvider(result.authProvider);
      adoptGrant(result);
      updateTools();
      sessionReady = result.enabled === true;
      if (sessionReady) { void refreshAdmitted(); resumeHomeInk(); }
    }).catch(function(error) { if (m) msg("Sign-in didn't finish: " + error.message); });
  } else if (window.tabletOffline || location.origin !== "https://learn.societyofmind.co") {
    legacyStart();
    if(window.tabletOffline)fetch(API+"/auth-config",{credentials:"omit",cache:"no-store"}).then(r=>r.ok?r.json():null).then(result=>{if(result?.appleWebEnabled)alternativeSignIn=true;paintProvider(result?.authProvider);}).catch(()=>{});
  } else if (m) {
    msg("Sign-in didn't finish: reload the course and try again.");
  }

})();
</script>
</body>
</html>`;
  if (!preview) return html;
  return html.replace(/<a class="acct" id="acct"[\s\S]*?<\/a>/, '<span role="status">PR preview · Guest only</span>')
    .replace(/<script src="\/c\+\+\/learn-web-session[\s\S]*?<\/script>[\s\S]*?<\/script>/, "")
    .replace("Progress saves in this browser. Sign in with "+providerName+" to sync across devices.",
      "Progress stays in this browser. Sign-in and sync are off in this preview.");

}
