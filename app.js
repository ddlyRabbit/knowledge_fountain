(function () {
  "use strict";
  var PLAN = window.PLAN;
  var KEY_BASE = "cpp-refresh-progress-v1", BKEY_BASE = "cpp-refresh-books-v1";
  var AKEY = "cpp-refresh-account-v1";
  var previewMode = document.body.hasAttribute("data-learn-preview");
  const updateRequired=()=>window.learnReleasePolicy?.required===true;
  if(!previewMode)void import("/c++/learn-release-policy.mjs").then(m=>m.startLearnReleasePolicy()).catch(()=>{});
  var webSession = window.learnWebSession, canonicalWeb = location.origin === "https://learn.societyofmind.co" && !window.tabletOffline;
  var webSessionReady = !canonicalWeb, firstSession;
  var authProvider = ["google","github"].includes(document.body.dataset.authProvider)?document.body.dataset.authProvider:null;
  var authProviderKnown = document.body.dataset.authProvider === "google" || document.body.dataset.authProvider === "github";
  window.learnAuthProvider=authProvider;
  var storeAuthConfig={};
  function signInLabel(){return legacyAndroidClient()?"Sign in with GitHub (existing Android)":authProvider==="google"?"Sign in":authProvider==="github"?"Sign in with GitHub":"Sign in";}
  function legacyAndroidClient(){return !!window.tabletOffline&&typeof window.learnNativeSession?.consumeGoogle!=="function";}
  function showAuthProvider(value){
    if(value==="google"&&legacyAndroidClient())value="github";
    if(value!=="google"&&value!=="github")return;
    const changed=authProvider!==value;authProvider=value;authProviderKnown=true;
    window.learnAuthProvider=value;document.body.dataset.authProvider=value;
    if(changed){paintAcct();if(location.hash==="#/settings"&&!document.querySelector(".ink-reader"))render();}
    window.dispatchEvent(new Event("learn-auth-provider-change"));
  }
  // Provider configuration is public, never a cached identity or Drive grant.
  function loadAuthProvider(){
    if(!previewMode)fetch("https://api.societyofmind.co/auth-config",{cache:"no-store",credentials:"omit"})
      .then(r=>r.ok?r.json():null).then(x=>{if(!x)return;storeAuthConfig=x;showAuthProvider(x.authProvider);paintAcct();if(location.hash==="#/settings"&&!document.querySelector(".ink-reader"))render();}).catch(()=>{});
  }
  function googleSubject(account){
    return account?.user?.provider==="google"&&/^[A-Za-z0-9_-]{1,128}$/.test(String(account.user.googleSub||""))?String(account.user.googleSub):null;
  }
  function adoptDriveGrant(result){
    // The access grant is deliberately NOT copied to the persisted account.
    const session=acct,owner=ownerFor(session),subject=googleSubject(session);
    if(!signedIn()||String(result?.user?.id)!==owner||!subject||googleSubject({user:result.user})!==subject)return;
    return import("/c++/drive-session.mjs").then(drive=>{
      if(acct!==session||ownerFor(parseLocal(AKEY,{}))!==owner)return;
      drive.bindStudyDriveHost({owner:()=>signedIn()&&ownerFor(acct)===ownerFor(parseLocal(AKEY,{}))?ownerFor(acct):"guest",googleSub:()=>googleSubject(acct)});
      return webSession?.adoptDriveGrant?.(result);
    }).catch(()=>{});
  }
  var tabletMode = !!window.tabletOffline, tabletScope = ownerFor(parseLocal(AKEY, {}));
  var course = window.hostedCourse || { id: "cpp", title: PLAN.title, path: "/c++/" };
  var courseId = course.id;
  var privateOwner = course.privateOwner || null;
  var driveCourse=window.drivePrivateCourse||null,driveProgress=null,driveSyncJob=null;
  var quizAvailable=!driveCourse||!!driveCourse.manifest.quizPack;
  if(driveCourse&&!document.querySelector("link[data-drive-course-css]")){var sheet=document.createElement("link");sheet.rel="stylesheet";sheet.href="/c++/private-course.css";sheet.dataset.driveCourseCss="";document.head.append(sheet);}
  var assetBase = course.assetBase || new URL(".", location.href).href;
  var localCourse = courseId !== "cpp";
  if (localCourse) {
    KEY_BASE = course.progressKey || "som-course-v1:"+courseId+":progress";
    BKEY_BASE = "som-course-v1:"+courseId+":books";
  }
  var courseBrand = document.querySelector(".top-left .brand");
  if (courseBrand) {
    if(course.mark)courseBrand.dataset.courseMark=course.mark;
    var totalDays = document.createElement("span");
    totalDays.textContent = PLAN.days.length + (PLAN.days.length === 1 ? " day" : " days");
    courseBrand.replaceChildren(document.createTextNode(course.title + " "), totalDays);
  }
  function parseLocal(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch(e) { return fallback; }
  }
  function ownerFor(account) {
    return account && (account.token || (canonicalWeb && account.cookie === true)) && account.user && /^[0-9]{1,20}$/.test(String(account.user.id)) ?
      String(account.user.id) : "guest";
  }
  var legacyOwnerKey = "cpp-tablet-v1-legacy-owner";
  if (tabletMode && !localCourse) {
    // Tag legacy data only once; never allow a later account to adopt old PDFs.
    try {
      if (localStorage.getItem(legacyOwnerKey) === null) {
        localStorage.setItem(legacyOwnerKey, tabletScope);
        [KEY_BASE,BKEY_BASE].forEach(function (key) {
          var old = localStorage.getItem(key);
          if (old !== null && localStorage.getItem(key+":"+tabletScope) === null)
            localStorage.setItem(key+":"+tabletScope,old);
        });
      }
    } catch(e) {}
  } else if (!tabletMode && !privateOwner) {
    // Web's legacy owner marker and IDB namespaces are unchanged.
    try {
      var marker="cpp-web-v2-legacy-owner";
      if(localStorage.getItem(marker)===null){
        localStorage.setItem(marker,tabletScope);
        [KEY_BASE,BKEY_BASE].forEach(function(k){var old=localStorage.getItem(k);if(old!==null&&localStorage.getItem(k+":"+tabletScope)===null)localStorage.setItem(k+":"+tabletScope,old);});
      }
    } catch(e){}
  }
  function adoptHostedProgress(owner) {
    if(!localCourse||!course.progressKey)return;
    var from="som-course-v1:"+courseId+":progress:"+owner,to=KEY_BASE+":"+owner;
    try{
      var previous=localStorage.getItem(from);
      if(previous!==null&&localStorage.getItem(to)===null)localStorage.setItem(to,previous);
    }catch(e){}
  }
  adoptHostedProgress(tabletScope);
  var KEY = KEY_BASE+":"+tabletScope;
  // No start date until a visitor sets one; then each day gets a date in their browser.
  var SECTIONS = [
    ["topics", "Learn concepts", "Read or Watch each outcome · one shared checkbox"],
    ["depth", "Depth", "Book chapters"],
    ["build", "Build", "Apply the day's outcomes"],
    ["problems", "Problems", "Apply concepts through coding exercises"]
  ];
  // Sites known to refuse being shown inside another page.
  var NOFRAME = ["github.com", "leetcode.com", "mathworks.com", "colab.research.google.com", "cmake.org"];

  // ---------- state ----------
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "{}");
      return fix(s);
    } catch (e) {
      return fix({});
    }
  }
  // Earlier versions filled in a start date by default; that date no longer fits the plan,
  // so it is cleared. A date you picked yourself stays.
  function fix(s) {
    var migrated = migrateCourseProgress(s.checks || {}, s.notes || {});
    return { checks: normalizeDepthChecks(migrated.checks), notes: migrated.notes,
      start: (s.start && s.start !== PLAN.legacy_start) ? s.start : "",
      off: Array.isArray(s.off) ? s.off.filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }).sort() : [] };
  }
  var state = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
    cloudDirty();
  }

  // ---------- helpers ----------
  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) { var d = document.createElement("div"); d.textContent = s; return d.innerHTML; }
  function migrateCourseProgress(checks,notes) {
    var out = Object.assign({},checks), n = Object.assign({},notes), m = PLAN.migration;
    if (!m) return {checks:out,notes:n};
    var own = function(k){return Object.prototype.hasOwnProperty.call(out,k);};
    function copy(id,oldIds) {
      if(own(id)) return;
      var found = oldIds.filter(own);
      if(found.length) out[id] = found.every(function(k){return !!out[k];}) ? 1 : 0;
    }
    PLAN.days.forEach(function(d){
      (d.concepts||[]).forEach(function(c){copy(c.id,c.legacy||[]);});
      (d.refs||[]).forEach(function(r){
        var key=r.b+":"+r.k+":"+r.x, entries=m.depth[key]||[];
        copy(depthId(d,r),entries.map(function(e){return own(e.id)?e.id:e.aggregate;}));
      });
      (d.slots&&d.slots.problems||[]).forEach(function(id){
        if(String(id).startsWith("leetcode-")){
          var previous=m.problems[String(id).slice(9)]||[];
          var modern=previous.filter(function(k){return /^dv2-\d+-problems-leetcode-/.test(k)&&own(k);});
          copy("d"+d.n+"-problems-"+id,modern.length?modern:previous);
        }
        else if(m.localProblems&&m.localProblems[id])copy("d"+d.n+"-problems-"+id,m.localProblems[id]);
      });
    });
    out["course-schema-v2"]=1;
    return {checks:out,notes:n};
  }
  function depthRefs(d) { return d.refs || []; }
  function depthId(d,r) { return "d" + d.n + "-depth-" + r.b + ":" + r.k + ":" + r.x; }
  function legacyDepthId(d) { return "d" + d.n + "-depth-0"; }
  function normalizeDepthChecks(checks) {
    var out = Object.assign({}, checks);
    PLAN.days.forEach(function(d) {
      var refs = depthRefs(d);
      if (!refs.length) return;
      var old = legacyDepthId(d);
      if (!out[old] && !refs.some(function(r) { return Object.prototype.hasOwnProperty.call(out,depthId(d,r)); })) return;
      refs.forEach(function(r) {
        var id = depthId(d,r);
        if (!Object.prototype.hasOwnProperty.call(out,id) && (!String(d.n).startsWith("v2-")||out[old])) out[id] = out[old] ? 1 : 0;
      });
      out[old] = refs.every(function(r) {return !!out[depthId(d,r)];}) ? 1 : 0;
    });
    return out;
  }
  function setDepthCheck(d,ref,on) {
    // Materialize an explicit value for every reference before changing one.
    var old = legacyDepthId(d);
    depthRefs(d).forEach(function(r) {
      var id = depthId(d,r);
      if (!Object.prototype.hasOwnProperty.call(state.checks,id) && (!String(d.n).startsWith("v2-")||state.checks[old])) state.checks[id] = state.checks[old] ? 1 : 0;
    });
    state.checks[depthId(d,ref)] = on ? 1 : 0;
    state.checks[old] = depthRefs(d).every(function(r) {return !!state.checks[depthId(d,r)];}) ? 1 : 0;
  }
  function depthLabel(r) { return bookInfo(r.b).title + " · " + r.l; }
  function depthText(r, d) {
    if(driveCourse)return "<strong>"+esc(depthLabel(r))+"</strong><br><small>Your Drive PDF · p. "+esc(r.x)+"</small>";
    var f = pageOf(r.b,r.k + ":" + r.x);
    var optionalOnline = d && /no PDF upload is required/i.test(d.depth) && firstHref(d.depth);
    var status = !bookMeta[r.b] ? (optionalOnline ? "PDF copy optional · add in Books to annotate" : "Add PDF in Books") : !f ? "Set chapter page in Books" :
      "p. " + (f.label || f.p) + (f.ok ? "" : " · check page");
    return '<strong>' + esc(depthLabel(r)) + '</strong><br>' +
      (r.t ? esc(r.t) + ' · ' : '') + '<small>' + esc(status) + '</small>';
  }
  function depthNotes(d) {
    return depthRefs(d).length && /<a\b|\bskim\b|paper above/i.test(d.depth) ?
      '<p class="muted depth-note">' + d.depth + '</p>' : "";
  }
  // Keep hosted guides in the catalogue for offline downloads and old links.
  // In the checklist each guide belongs to its notebook's existing problem ID.
  var pythonLabs = courseId === "python-robotics";
  var labDays = new Map();
  if (pythonLabs) PLAN.days.forEach(function (day) {
    var index = day.slots?.problems?.indexOf("colab-lab-" + day.num) ?? -1;
    var guide = day.concepts?.find(function (c) { return c.readTitle === "Hands-on lab" && c.slug; });
    if (guide && index >= 0 && day.problems[index]) {
      labDays.set(day, { index: index, guide: guide, topics: day.concepts.filter(function (c) { return c !== guide; }) });
    }
  });
  function topicsFor(day) { return labDays.get(day)?.topics || day.concepts; }
  function conceptSummary(c){return "<strong>"+esc(c.title)+"</strong>";}
  function list(d, key) {
    if(key==="topics"&&d.concepts) return topicsFor(d).map(conceptSummary);
    if(key==="build" && labDays.has(d)) return []; // Cached five-lab catalogues repeated the problem here.
    if (key === "depth" && depthRefs(d).length) return depthRefs(d).map(function(r) { return depthText(r, d); });
    if (key==="depth" && !depthRefs(d).length) return [];
    if (d[key] === "") return []; // An empty single-item section has nothing to tick.
    return Array.isArray(d[key]) ? d[key] : [d[key]];
  }
  // Video ticks use a stable slot number, so reordering videos keeps ticks on the same video.
  function sid(d, sec, i) {
    if(sec==="topics" && topicsFor(d)?.[i]) return topicsFor(d)[i].id;
    if (sec === "depth" && depthRefs(d)[i]) return depthId(d,depthRefs(d)[i]);
    var slot = sec === "videos" && d.vk ? d.vk[i] :
      sec !== "depth" && sec !== "videos" && d.slots && d.slots[sec] && d.slots[sec][i] != null ? d.slots[sec][i] : i;
    return "d" + d.n + "-" + sec + "-" + slot;
  }
  function secLabel(d, s) {
    if (d.kind === "warmup" && s[0] === "build") return "Hands-on";
    if (d.kind === "warmup" && s[0] === "problems") return "Problems";
    return s[1];
  }
  function secNote(d, s) {
    if (d.kind === "warmup" && s[0] === "build") return "Small exercises, no project";
    if (d.kind === "warmup" && s[0] === "problems") return "Beginner-friendly coding exercises";
    return s[2];
  }
  // A section with nothing to show is left out; Depth may still have a note.
  function emptySection(d, key) { return !list(d, key).length && !(key === "depth" && d.depth); }

  // ---------- daily assessments ----------
  // Learning checklist percentages measure study activities, while the assessment
  // tab measures demonstrated understanding. Historic "Done when" checks stay
  // intact in the progress store; they never become invented quiz results.
  var quizUI = null, quizOwner = null, quizPromise = null, closeQuizView = null;
  function quizForScope() {
    var scope = tabletScope;
    if (quizUI && quizOwner === scope) return Promise.resolve(quizUI);
    if (quizPromise && quizOwner === scope) return quizPromise;
    if (quizUI) quizUI.dispose();
    quizUI = null; quizOwner = scope;
    var job = Promise.resolve(firstSession).catch(function(){}).then(async function () {
      if (tabletScope !== scope || quizOwner !== scope) return null;
      var mod = await import(new URL("daily-quiz.mjs?v=1", assetBase).href);
      if (tabletScope !== scope || quizOwner !== scope) return null;
      var packPath = "/quiz-packs/v1/" + encodeURIComponent(courseId) + ".json";
      var attemptsPath = "/courses/" + encodeURIComponent(courseId) + "/quiz-attempts";
      function ownerCurrent() {
        return quizOwner === scope && tabletScope === scope && ownerFor(parseLocal(AKEY, {})) === scope;
      }
      function accountReady() { return ownerCurrent() && signedIn() && !previewMode; }
      function timeout() { return AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined; }
      function accountJson(path, opts) {
        if (!accountReady()) return Promise.reject(new Error("Sign in to sync quiz results."));
        return api(path, Object.assign({ cache: "no-store", signal: timeout() }, opts)).then(r=>r.json());
      }
      async function getPack() {
        if (!ownerCurrent()) throw Error("Account changed.");
        if (privateOwner || courseId.startsWith("private-") || accountReady())
          return accountJson(packPath);
        // Web previews use their own reviewed packs; Android fetches the same
        // anonymous API resource instead of shipping course questions in the app.
        var response = await fetch((tabletMode ? API : "") + packPath, { credentials:"omit", cache:"no-store", signal:timeout() });
        if (!response.ok) { var error=Error("Quiz unavailable.");error.status=response.status;throw error; }
        return response.json();
      }
      if(driveCourse){const {privateQuizTransport}=await import("/c++/private-course-progress.mjs");const transport=privateQuizTransport(driveCourse.manifest,driveCourse.binding);quizUI=mod.createQuizUI({courseId:courseId,days:PLAN.days,owner:scope,current:ownerCurrent,signedIn:accountReady,privateCourse:true,...transport,getConcepts:()=>Promise.resolve([])});return quizUI;}
      quizUI = mod.createQuizUI({courseId:courseId,days:PLAN.days,owner:scope,current:ownerCurrent,
        signedIn:accountReady,privateCourse:!!privateOwner||courseId.startsWith("private-"),getPack:getPack,
        getAttempts:after=>accountJson(attemptsPath+(after?"?after="+encodeURIComponent(after):"")),
        sendAttempt:attempt=>accountJson(attemptsPath,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(attempt)}),
        getRevision:(day,revision)=>accountJson(packPath+"?day="+encodeURIComponent(day)+"&revision="+encodeURIComponent(revision)),
        getConcepts:()=>import(new URL(tabletMode?"/concept-registry.mjs":"concept-registry.mjs",assetBase).href).then(m=>m.concepts)});
      return quizUI;
    }).catch(function(e){ console.warn("Daily quiz unavailable",e); return null; }).finally(function () {
      if (quizPromise === job) quizPromise = null;
    });
    quizPromise = job;
    return job;
  }
  function releaseQuizView() {
    if (closeQuizView) {closeQuizView();closeQuizView=null;}
  }
  function quizHref(day) { return dayHref(day)+"/quiz"; }

  // ---------- notebook copies ----------
  // Courses whose exercises link Colab notebooks on GitHub can copy them into the
  // learner's Google Drive. Native Android supports the same least-scope
  // session as the web viewer. Saved starter mappings stay in Learn progress.
  var notebookTools = null, notebookAccount = null, resumeNext = null;
  function notebookModule() {
    if (previewMode || !(canonicalWeb || tabletMode) || !PLAN.days.some(function (d) {
      return (d.problems || []).some(function (row) { return /colab\.research\.google\.com\/github\//.test(row); });
    })) return Promise.resolve(null);
    notebookTools = notebookTools || import(new URL("notebook-copies.mjs?v=2", assetBase).href).catch(function () { notebookTools = null; return null; });
    return notebookTools;
  }
  function notebookOwner() { return ownerFor(parseLocal(AKEY, {})); }
  function canSetUpNotebooks() { return !tabletMode || !!window.studyDriveAuthBridge; }
  function notebookPath() { return "/courses/" + encodeURIComponent(courseId) + "/notebooks"; }
  // Learn-account copies, merged into this device's list. Failures leave the local list as it is.
  function accountCopies(nb) {
    // On the website, wait for the browser sign-in check (started after the first
    // render) before asking the account.
    return new Promise(function (resolve) { setTimeout(resolve, 0); }).then(function () { return firstSession; })
      .catch(function () {}).then(function () {
      var owner = notebookOwner();
      if (!signedIn() || owner === "guest" || courseId === "cpp") return nb.savedCopies(courseId, owner);
      notebookAccount = notebookAccount || api(notebookPath()).then(function (r) { return r.json(); }).then(function (body) {
        return nb.rememberCopies(courseId, owner, body && body.copies);
      }).catch(function () { notebookAccount = null; return nb.savedCopies(courseId, owner); });
      return notebookAccount;
    });
  }
  async function runNotebookSetup(nb, button, status, done) {
    var notebooks = nb.courseNotebooks(PLAN.days), owner = notebookOwner();
    if(owner==="guest"||!signedIn()){status.textContent=signInLabel()+" to connect Google Drive and keep your notebook copies with this Learn account.";return;}
    const grant=await membershipSession();
    if(notebookOwner()!==owner||!signedIn()||grant.stillCurrent&&!grant.stillCurrent())return;
    button.disabled = true;
    import("/c++/drive-session.mjs").then(function(drive){
      drive.bindStudyDriveHost({owner:()=>signedIn()&&notebookOwner()===ownerFor(acct)?notebookOwner():"guest",googleSub:()=>googleSubject(acct)});
      return nb.setUpNotebooks({ courseId: courseId, courseTitle: course.title, owner: owner, notebooks: notebooks, allowCreate:grant.writable,
      progress: function (message) { status.textContent = message; } });})
      .then(function (result) {
        status.textContent = result.missing ? "Found " + (notebooks.length-result.missing) + " existing notebooks. " + result.missing + " new copies require membership." : result.created ? "Copied " + result.created + " notebook" + (result.created === 1 ? "" : "s") + " to your Google Drive." :
          "All " + notebooks.length + " notebooks are already in your Google Drive.";
        notebookAccount = null;
        var saved = signedIn() && owner !== "guest" && notebookOwner() === owner && courseId !== "cpp" ?
          api(notebookPath(), { method: "PUT", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ copies: result.copies }) }).catch(function () {
            status.textContent += " They could not be saved to your Learn account, so the Android app may not show them yet.";
          }) : Promise.resolve();
        return saved.then(function () { if (done) done(result); if(result.missing&&signedIn()&&notebookOwner()===owner)membershipModule().then(m=>m.showLearnMembership(membershipSignIn)).catch(()=>{}); });
      }, function (error) { status.textContent = (error && error.message) || "Notebook setup failed. Try again."; })
      .finally(function () { button.disabled = false; });
  }
  function notebookPanel(v) {
    var hero = v.querySelector(".plan-hero");
    notebookModule().then(function (nb) { return nb && accountCopies(nb).then(function (copies) { return [nb, copies]; }); }).then(function (loaded) {
      // A later render replaces the hero; only the current page gets a panel.
      if (!loaded || !hero || !hero.isConnected || hero.nextElementSibling?.classList.contains("notebook-setup")) return;
      var nb = loaded[0], copies = loaded[1], notebooks = nb.courseNotebooks(PLAN.days);
      var have = notebooks.filter(function (item) { return copies[item.key]; }).length;
      var panel = el("section", { "class": "card notebook-setup" },
        '<div class="sec-h"><h2>Your notebooks</h2><small>Copies of the starter notebooks in your Google Drive</small></div>');
      var status = el("p", { "class": "muted", role: "status" });
      if (!canSetUpNotebooks()) {
        status.textContent = have === notebooks.length ? "All " + notebooks.length + " notebooks are set up. Open them from each exercise." :
          (have ? have + " of " + notebooks.length + " notebooks are set up. " : "") +
          "To copy the starter notebooks into your Google Drive, open this course on the Learn website, signed in with this account, and choose Set up my notebooks. Your copies then open here too.";
        panel.append(status);
      } else {
        status.textContent = have === notebooks.length ? "All " + notebooks.length + " notebooks are set up. Open them from each exercise." :
          have ? have + " of " + notebooks.length + " notebooks are set up." :
          "Copy all " + notebooks.length + " starter notebooks into your Google Drive once. Each exercise then opens your own copy in Colab.";
        var button = el("button", { type: "button", "class": "btn primary" }, have === notebooks.length ? "Check my notebooks" : "Set up my notebooks");
        button.onclick = function () { runNotebookSetup(nb, button, status, function (result) { button.textContent = result?.missing?"Set up my notebooks":"Check my notebooks"; }); };
        panel.append(status, button);
        nb.loadGoogle().catch(function () {});
      }
      hero.after(panel);
    });
  }
  function notebookButtons(slots) {
    if (!slots.length) return;
    notebookModule().then(function (nb) { return nb && accountCopies(nb).then(function (copies) { return [nb, copies]; }); }).then(function (loaded) {
      if (!loaded) return;
      var nb = loaded[0], copies = loaded[1];
      slots.forEach(function (slot) {
        if (!slot.node.isConnected) return;
        var linked = nb.notebooksInHtml(slot.html), mine = linked.filter(function (item) { return copies[item.key]; });
        slot.node.replaceChildren();
        if (mine.length) mine.forEach(function (item) {
          slot.node.appendChild(el("a", { "class": "btn", href: nb.colabUrl(copies[item.key]), target: "_blank", rel: "noopener noreferrer" },
            "Open my notebook in Colab ↗"));
        });
        else if (linked.length && canSetUpNotebooks()) {
          var status = el("small", { "class": "muted", role: "status" });
          var button = el("button", { type: "button", "class": "btn" }, "Set up my notebooks");
          button.onclick = function () { runNotebookSetup(nb, button, status, function () { notebookButtons(slots); }); };
          slot.node.append(button, " ", status);
          nb.loadGoogle().catch(function () {});
        }
      });
    });
  }
  function badgeText(d, long) {
    if (d.kind === "warmup") return "Warm-up";
    return d.kind === "project" ? (long ? "Project module" : "Project") : "Practice";
  }
  function idx(d) { return PLAN.days.indexOf(d); }
  function byKey(k) { var key=PLAN.migration&&PLAN.migration.notes[k]||k; return PLAN.days.filter(function (x) { return String(x.n) === String(key); })[0]; }
  function byNum(k) { return PLAN.days.filter(function (x) { return String(x.num) === String(k); })[0]; }
  function dayHref(d) { return "#/day/" + d.num; }
  function ids(d) {
    var out = [];
    SECTIONS.forEach(function (s) {
      list(d, s[0]).forEach(function (_, i) { out.push(sid(d, s[0], i)); });
    });
    return out;
  }
  function dayPct(d) {
    var all = ids(d), n = all.filter(function (id) { return state.checks[id]; }).length;
    return all.length ? Math.round(100 * n / all.length) : 0;
  }
  // Dates run day by day from the one start date set on the course's home page.
  function iso(dt) {
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }
  function schedule() {
    if (!state.start) return null;
    var first = new Date(state.start + "T00:00:00");
    return PLAN.days.map(function (d, i) { var dt = new Date(first); dt.setDate(dt.getDate() + i); return dt; });
  }
  // Returns the key (n) of today's day, or 0 with no start date or outside the plan.
  function todayN() {
    var sc = schedule();
    if (!sc) return 0;
    var t = iso(new Date());
    for (var i = 0; i < sc.length; i++) if (iso(sc[i]) === t) return PLAN.days[i].n;
    return 0;
  }
  function dateFor(dd) {
    var sc = schedule();
    if (!sc) return "";
    var d = sc[PLAN.days.indexOf(dd)];
    return d ? d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "";
  }
  function overall() {
    var all = [], done = 0;
    PLAN.days.forEach(function (d) { all = all.concat(ids(d)); });
    all.forEach(function (id) { if (state.checks[id]) done++; });
    var pct = all.length ? Math.round(100 * done / all.length) : 0;
    document.getElementById("overall-bar").style.width = pct + "%";
    document.getElementById("overall-pct").textContent = pct + "%";
  }
  function tableHTML(t) {
    var h = '<div class="tbl"><table><thead><tr>' +
      t.head.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr></thead><tbody>";
    t.rows.forEach(function (r) {
      h += "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>";
    });
    return h + "</tbody></table></div>";
  }
  // MRP build briefs use a plain opening paragraph as their title. The
  // remaining paragraphs are the task, including any reference links.
  function buildBrief(day, section, html) {
    if ((!driveCourse&&!/^(private-)?multi-robot-planning$/.test(courseId)) || !["build",...(driveCourse?["problems"]:[])].includes(section)) return null;
    var match = /^<p>([^<>]{1,80})<\/p>(?=<p>)/.exec(html);
    // Older cached catalogues start directly with instructions.
    return match ? { title: plain(match[1]), body: html.slice(match[0].length) }
                 : { title: day.theme, body: html };
  }
  function formatBrief(card) {
    card.classList.add("build-brief");
    card.querySelectorAll("p").forEach(function (p) {
      if (p.children.length === 1 && p.firstElementChild.tagName === "CODE" && p.childNodes.length === 1) {
        p.className = "command";
      } else if (!p.children.length && p.textContent.length <= 60 && !/[.!?]$/.test(p.textContent)) {
        var h = document.createElement("h3");
        h.textContent = p.textContent;
        p.replaceWith(h);
      }
    });
  }
  function firstHref(html) {
    var m = /href="([^"]+)"/.exec(html);
    return m ? m[1].replace(/&amp;/g, "&") : null;
  }
  function plain(html) { var d = document.createElement("div"); d.innerHTML = html; return d.textContent; }

  // What to show in the side pane for a link.
  function resource(href, clip, noteTime) {
    var u;
    try { u = new URL(href); } catch (e) { return null; }
    var host = u.hostname.replace(/^www\./, "");
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be") {
      var id = host === "youtu.be" ? u.pathname.slice(1) : u.searchParams.get("v");
      var t = parseInt((u.searchParams.get("t") || "0").replace(/s$/, ""), 10) || 0;
      var bounded = clip && Number.isInteger(clip.start) && Number.isInteger(clip.end) && clip.start >= 0 && clip.end > clip.start;
      var start=bounded?clip.start:t;
      if(Number.isSafeInteger(noteTime)&&noteTime>=0&&noteTime<=3599999&&(!bounded||noteTime>=clip.start&&noteTime<clip.end))start=noteTime;
      if (/^[A-Za-z0-9_-]{11}$/.test(id || "")) return { kind: "video", url: href, src: "https://www.youtube.com/embed/" + id + "?rel=0&autoplay=1" +
        (bounded ? "&start=" + start + "&end=" + clip.end : start ? "&start=" + start : "") };
    }
    if (host === "vimeo.com" && /^\/\d+/.test(u.pathname)) {
      return { kind: "video", url: href, src: "https://player.vimeo.com/video/" + u.pathname.split("/")[1] + "?autoplay=1" + (Number.isSafeInteger(noteTime)&&noteTime>=0&&noteTime<=3599999?"#t="+noteTime+"s":"") };
    }
    var blocked = u.protocol !== "https:" || NOFRAME.some(function (h) { return host === h || host.slice(-h.length - 1) === "." + h; });
    return { kind: blocked ? "external" : "page", url: href, src: href };
  }

  var WATCH_PARTIAL_NOTE = "Watch covers part of this topic. Use Read for the rest.";

  // HTML is document data, never injected into the privileged app DOM.
  function sanitizeReadLesson(html){
    var template=document.createElement("template");
    template.innerHTML=html;
    var out=document.createElement("div"), links=[];
    var allowed=new Set("article main section div h1 h2 h3 h4 h5 h6 p ul ol li dl dt dd pre code blockquote table caption thead tbody tfoot tr th td strong em b i small sub sup hr br span".split(" "));
    var drop=new Set("head script style base meta link form iframe frame object embed img video audio source svg math button input textarea select canvas noscript template".split(" "));
    function visit(node,parent){
      if(node.nodeType===3){parent.appendChild(document.createTextNode(node.nodeValue));return;}
      if(node.nodeType!==1)return;
      var tag=node.localName.toLowerCase();
      if(drop.has(tag))return;
      if(tag==="a"){
        var h=node.getAttribute("href")||"";
        if(/^#[a-zA-Z0-9_.:-]+$/.test(h)){
          var a=document.createElement("a");a.setAttribute("href",h);Array.from(node.childNodes).forEach(function(x){visit(x,a);});parent.appendChild(a);return;
        }
        try{var u=new URL(h);if(u.protocol==="https:"&&!u.username&&!u.password)links.push({url:u.href,title:node.textContent.trim()||u.hostname});}catch(e){}
        Array.from(node.childNodes).forEach(function(x){visit(x,parent);});return;
      }
      if(!allowed.has(tag)){Array.from(node.childNodes).forEach(function(x){visit(x,parent);});return;}
      var e=document.createElement(tag), id=node.getAttribute("id");
      if(id&&/^[a-zA-Z0-9_.:-]+$/.test(id))e.id=id;
      ["colspan","rowspan"].forEach(function(k){var v=node.getAttribute(k);if(/^[1-9][0-9]?$/.test(v||""))e.setAttribute(k,v);});
      Array.from(node.childNodes).forEach(function(x){visit(x,e);});parent.appendChild(e);
    }
    Array.from(template.content.childNodes).forEach(function(x){visit(x,out);});
    var dark=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;
    var css="*,*::before,*::after{box-sizing:border-box}"+
      "body{margin:0;padding:clamp(1rem,4vw,24px);max-width:76ch;margin-inline:auto;background:"+
      (dark?"#1C1E26":"#FFF2E4")+";color:"+(dark?"#E4D9CF":"#1C1E2A")+";font:16px/1.65 system-ui;overflow-wrap:anywhere}"+
      "pre,table{max-inline-size:100%;overflow-x:auto}"+
      "pre{background:"+(dark?"#262833":"#EAD0B8")+";padding:12px;white-space:pre-wrap}"+
      "code{font-family:monospace}table{display:block;width:100%;border-collapse:collapse}"+
      "td,th{border:1px solid #888;padding:6px}a{color:"+(dark?"#B29FC8":"#4D418D")+"}";
    var markup=out.innerHTML;
    return {markup:markup,links:links,document:"<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'\"><style>"+css+"</style></head><body>"+markup+"</body></html>"};
  }

  // ---------- nav ----------
  function nav(route) {
    var tabs = document.getElementById("tabs"), t = todayN();
    tabs.innerHTML = "";
    var dayRoute = route.match(/^#\/day\/(\d+)(?:\/quiz)?$/);
    var current = dayRoute && byNum(dayRoute[1]);
    var links = [["#/", "Full plan"], ["#/bank", "Concept Quiz"], ["#/books", "Books"], ["#/settings", "Progress"]];
    links.forEach(function (l) {
      if(!quizAvailable&&l[0]==="#/bank")return;
      var a = el("a", { href: l[0] }, l[1]);
      if (l[0] === route) { a.className = "on"; a.setAttribute("aria-current", "page"); }
      tabs.appendChild(a);
    });
    // Away from the day you were last working in, offer a way back to that task.
    var last = window.learnStudy && window.learnStudy.saved && window.learnStudy.saved(tabletScope, courseId);
    var lastDay = last && PLAN.days.find(function (day) { return day.num === last.day; });
    if (lastDay && lastDay !== current) {
      var back = el("a", { href: dayHref(lastDay), "class": "resume-link", title: "Back to " + lastDay.label + ": " + last.title });
      back.textContent = "↩ Back to " + lastDay.label;
      back.onclick = function () { resumeNext = last; };
      tabs.appendChild(back);
    }
    if (route !== "#/") {
      var switcher = el("div", { "class": "day-switch" });
      var picker = el("select", { "aria-label": "Jump to day" });
      if (!current) picker.appendChild(el("option", { value: "", disabled: "", selected: "" }, "Jump to day"));
      PLAN.days.forEach(function (day) {
        var option = el("option", { value: dayHref(day) });
        option.textContent = day.label + " · " + day.theme + (day.n === t ? " (today)" : "") +
          (dayPct(day) === 100 ? " ✓" : "");
        option.selected = day === current;
        picker.appendChild(option);
      });
      picker.onchange = function () { location.hash = picker.value; };
      function arrow(offset, label, symbol) {
        var day = PLAN.days[idx(current) + offset];
        return day ? el("a", { href: dayHref(day), "aria-label": label, title: day.label }, symbol)
          : el("span", { "aria-hidden": "true" }, symbol);
      }
      var position = current && (/^(private-)?multi-robot-planning$/.test(courseId) ? "Day " + current.num : current.label);
      var choice = el("label", null, current ? position + " of " + PLAN.days.length + " ▾" : "Jump to day ▾");
      choice.appendChild(picker);
      if (current) switcher.appendChild(arrow(-1, "Previous day", "←"));
      switcher.appendChild(choice);
      if (current) switcher.appendChild(arrow(1, "Next day", "→"));
      tabs.appendChild(switcher);
      return;
    }
    var on = tabs.querySelector(".on");
    if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "center" });
  }

  // ---------- full plan ----------
  function lesson(d) {
    var pct = dayPct(d), date = dateFor(d);
    var details = el("details", { "class": "lesson" });
    var sections = SECTIONS.map(function (s) {
      var key = s[0];
      if (emptySection(d, key)) return "";
      var items = list(d, key).map(function (html, i) {
        var brief = buildBrief(d, key, html);
        if (brief) html = esc(brief.title);
        if (key === "depth" && depthRefs(d)[i]) {
          var r = depthRefs(d)[i];
          html = '<button type="button" class="bref" data-b="' + esc(r.b) + '" data-key="' + esc(r.k + ":" + r.x) + '">' + html + '</button>';
        }
        return '<li class="' + (state.checks[sid(d, key, i)] ? 'ok' : '') + '">' + html + '</li>';
      });
      return '<section><h4>' + secLabel(d, s) + '</h4><ul class="cell">' + items.join("") + '</ul>' +
        (key === "depth" ? (depthNotes(d) || (!depthRefs(d).length?'<div class="muted depth-note">'+d.depth+'</div>':"")) : "") + '</section>';
    });
    details.innerHTML = '<summary><span class="day-label">' + d.label + '</span>' +
      '<span class="day-theme">' + d.theme + (date ? '<small>' + date + '</small>' : '') + '</span>' +
      '<span class="day-kind">' + badgeText(d) + '</span>' +
      '<span class="completion"><span class="bar"><i style="width:' + pct + '%"></i></span>' + pct + '%</span></summary>' +
      '<div class="resources">' + sections.join("") + (quizAvailable?'<section><h4>Daily Quiz</h4><ul class="cell"><li><a href="' + quizHref(d) + '">Timed self-assessment</a></li></ul></section>':"") + "</div>";
    var row = el("div", { "class": "plan-row" });
    row.appendChild(details);
    row.appendChild(el("a", { href: dayHref(d), "aria-label": "Open " + d.label }, "Open →"));
    return row;
  }

  function overview(v) {
    document.body.classList.add("plan-page");
    var today = todayN();
    var next = byKey(today) || PLAN.days.find(function (d) { return dayPct(d) < 100; });
    var action = !next ? "Review" : today ? "Today ·" : dayPct(next) ? "Continue" : "Start";
    next = next || PLAN.days[0];
    var anchors = new Set(PLAN.days.flatMap(function(d){return (d.refs || []).map(function(r){return r.b+":"+r.k+":"+r.x;});})).size;
    var videos = PLAN.days.reduce(function(total,d){return total+(d.concepts||[]).filter(function(c){return !!c.watch;}).length;},0);
    var hero = el("section", { "class": "plan-hero" },
      '<h1>' + esc(course.title) + '</h1><p>' + esc(plain(PLAN.lead)) + '</p>' +
      '<div class="stats"><span>' + PLAN.days.length + (PLAN.days.length===1?' day':' days') + '</span>' +
      '<span>' + videos + ' Watch routes</span>' + (anchors ? '<span>' + anchors + ' book anchors</span>' : '') + '</div>' +
      '<div class="row"><a class="plan-action" href="' + dayHref(next) + '">' + action + ' ' + next.label + ' →</a>' +
      (!PLAN.showcase.rows.length?'':'<button type="button">' + (pythonLabs ? 'Lab overview' : 'Showcase project') + ' ↓</button>') + '</div>');
    var showcaseButton=hero.querySelector("button");
    if(showcaseButton)showcaseButton.onclick = function () { document.getElementById("showcase").scrollIntoView(); };
    v.appendChild(hero);
    if(!driveCourse)notebookPanel(v);

    if(!driveCourse) window.learnStudy?.downloads(v,course,PLAN.days,privateDocument,readBook,
      tabletMode ? async id=>window.tabletOffline.info(await tabletSession(),id) : webDownloadInfo,
      id=>cloudBooks[id]?.size||bookMeta[id]?.size,tabletMode ? null : removeWebDownload,
      ()=>quizForScope().then(q=>q?.download()||false),
      ()=>quizForScope().then(q=>q?.removeDownload()||false),
      ()=>quizForScope().then(q=>q?.downloaded()||false));
    var guide = el("details", { "class": "guide" }, '<summary>How the course works</summary><div class="lead-groups">' +
      PLAN.leadGroups.map(function (g) {
        return '<section class="lg"><h3>' + g.title + '</h3><ul class="lead-list">' +
          g.items.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul>" +
          (g.chips.length ? '<ul class="lg-chips">' + g.chips.map(function (c) { return "<li>" + c + "</li>"; }).join("") + "</ul>" : "") + "</section>";
      }).join("") + '</div>');
    v.appendChild(guide);
    var heading = el("div", { "class": "plan-heading" }, '<h2>Full plan</h2><button id="expand">Expand all</button>');
    var begin = el("label", { "class": "plan-start" }, "<span>Start date</span>");
    var startDate = el("input", { type: "date", id: "start-date", value: state.start });
    startDate.addEventListener("change", function () { state.start = startDate.value || ""; save(); render(); });
    begin.appendChild(startDate);
    if (state.start) begin.appendChild(el("small", null, "Ends " + esc(dateFor(PLAN.days[PLAN.days.length - 1]))));
    heading.insertBefore(begin, heading.lastChild);
    v.appendChild(heading);
    var weeks=Array.from(new Set(PLAN.days.map(function(d){return d.week;}))).sort(function(a,b){return a-b;});
    weeks.forEach(function (w) {
      var title = "Week " + (w + 1);
      var days = PLAN.days.filter(function (d) { return d.week === w; });
      var keys = days.flatMap(ids);
      var pct = keys.length ? Math.round(100 * keys.filter(function (id) { return state.checks[id]; }).length / keys.length) : 0;
      var week = el("section", { "class": "phase" },
        '<h3>' + title + '<small>' + pct + '% complete</small></h3>');
      days.forEach(function (d) {
        var row = lesson(d);
        if (d.n === today) row.classList.add("current");
        week.appendChild(row);
      });
      v.appendChild(week);
    });
    var lessons = Array.from(v.querySelectorAll(".lesson"));
    var expand = heading.querySelector("button");
    function allOpen() { return lessons.every(function (item) { return item.open; }); }
    function updateLabel() { expand.textContent = allOpen() ? "Collapse all" : "Expand all"; }
    lessons.forEach(function (item) { item.addEventListener("toggle", updateLabel); });
    expand.onclick = function () {
      var open = !allOpen();
      lessons.forEach(function (item) { item.open = open; });
      updateLabel();
    };

    // Showcase: a panel in the same family as the week panels, with one card per module.
    if (!PLAN.showcase.rows.length) return;
    var scDays = PLAN.showcase.rows.map(function (r) { return byNum(r[0]); }).filter(Boolean);
    var scPct = scDays.length ? Math.round(scDays.reduce(function (a, d) { return a + dayPct(d); }, 0) / scDays.length) : 0;
    var sc = el("section", { id: "showcase", "class": "week wp-sec" });
    sc.appendChild(el("div", { "class": "week-band" },
      '<div class="wb-text"><div class="wb-eyebrow">' + (pythonLabs ? 'Lab overview' : 'Showcase project') + ' · ' +
      esc(scDays.length ? scDays[0].label + (scDays.length > 1 ? ' to ' + scDays[scDays.length - 1].label : '') : course.title) + '</div>' +
      '<h2><span class="wb-k">' + esc(plain(PLAN.showcase.head[1]) === 'Module' ? 'Engineering portfolio' : plain(PLAN.showcase.head[1])) + '</span></h2></div>' +
      '<div class="wb-prog"><div class="wb-pct">' + scPct + '%</div><div class="wb-bar"><i style="width:' + scPct + '%"></i></div><div class="wb-lbl">study progress</div></div>'));
    var body = el("div", { "class": "week-body wp-body" });
    var top = el("div", { "class": "wp-top" });
    top.appendChild(el("div", { "class": "wp-intro" },
      "<p>" + PLAN.showcase.intro + "</p>"));
    if (PLAN.showcase.visual) top.appendChild(el("figure", { "class": "wp-figcard" }, PLAN.showcase.visual));
    body.appendChild(top);
    var grid = el("ol", { "class": "wp-mods" });
    PLAN.showcase.rows.forEach(function (r, i) {
      var d = byNum(r[0]);
      var tag = /<code>/.test(r[1]) ? '<div class="wm-tag">' + r[1] + "</div>" : "";
      var li = el("li", { "class": "wp-mod" },
        '<div class="wm-head"><span class="wm-step">' + (i + 1) + '</span><span class="wm-day">Day ' + r[0] + "</span></div>" +
        '<div class="wm-name">' + r[1] + "</div>" + tag +
        '<p class="wm-adds">' + r[2] + "</p>" +
        '<p class="wm-feeds"><span aria-hidden="true">→</span> ' + r[3] + "</p>");
      if (d) {
        li.setAttribute("data-href", dayHref(d));
        li.setAttribute("tabindex", "0");
        li.setAttribute("role", "link");
        li.setAttribute("aria-label", "Open Day " + r[0]);
        var go = function () { location.hash = dayHref(d); };
        li.addEventListener("click", go);
        li.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
      }
      grid.appendChild(li);
    });
    body.appendChild(grid);
    sc.appendChild(body);
    v.appendChild(sc);
  }

  // ---------- day: checklist on the left, the resource on the right ----------
  // Desktop reader width is a device preference, separate from synced progress.
  var widthKey = localCourse?"som-course-v1:"+courseId+":checklist-width":"cpp-refresh-checklist-width";
  var preferredWidth = 0;
  try { preferredWidth = Number(localStorage.getItem(widthKey)) || 0; } catch (e) {}

  function updateSplit() {
    var grip = document.querySelector(".day.open .splitter");
    if (!grip || !grip.offsetWidth) return;
    var layout = grip.parentNode;
    var available = layout.clientWidth - grip.offsetWidth;
    var max = Math.floor(available / 2);
    var initial = Math.min(500, Math.max(340, Math.round(available * 0.31)));
    var width = Math.max(260, Math.min(max, preferredWidth || initial));
    layout.style.setProperty("--list-width", width + "px");
    grip.setAttribute("aria-valuemax", max);
    grip.setAttribute("aria-valuenow", width);
    grip.setAttribute("aria-valuetext", width + " pixels");
  }

  function readerSplitter() {
    var grip = el("div", {
      "class": "splitter", role: "separator", tabindex: "0", "aria-orientation": "vertical",
      "aria-label": "Checklist width", "aria-controls": "day-checklist", "aria-valuemin": "260",
      title: "Drag or use arrow keys to resize. Double-click to reset."
    });
    function saveWidth() {
      try { localStorage.setItem(widthKey, String(preferredWidth)); } catch (e) {}
    }
    function resize(width) {
      preferredWidth = Math.max(260, Math.min(Number(grip.getAttribute("aria-valuemax")), Math.round(width)));
      updateSplit();
    }
    function reset() { preferredWidth = 0; updateSplit(); saveWidth(); }
    var startX, startWidth;
    grip.onpointerdown = function (event) {
      if (event.button !== 0 || !event.isPrimary) return;
      startX = event.clientX;
      startWidth = Number(grip.getAttribute("aria-valuenow"));
      grip.setPointerCapture(event.pointerId);
      grip.parentNode.classList.add("resizing");
    };
    grip.onpointermove = function (event) {
      if (grip.hasPointerCapture(event.pointerId)) resize(startWidth + event.clientX - startX);
    };
    grip.onlostpointercapture = function () {
      grip.parentNode.classList.remove("resizing");
      saveWidth();
    };
    grip.ondblclick = reset;
    grip.onkeydown = function (event) {
      var width = Number(grip.getAttribute("aria-valuenow"));
      var step = event.shiftKey ? 48 : 12;
      if (event.key === "ArrowLeft") resize(width - step);
      else if (event.key === "ArrowRight") resize(width + step);
      else if (event.key === "Home") resize(260);
      else if (event.key === "End") resize(Infinity);
      else if (event.key === "Enter") reset();
      else return;
      event.preventDefault();
      saveWidth();
    };
    return grip;
  }

  function dayView(v, k, autoQuiz) {
    var d = /^w/.test(k) ? byKey(k) : byNum(k);
    if (!d) { v.appendChild(el("p", null, "No such day.")); return; }
    document.body.classList.add("plan-page", "day-page");
    document.title = d.label + " · " + d.theme + " | " + course.title;
    var di = idx(d), prevD = PLAN.days[di - 1], nextD = PLAN.days[di + 1];

    var steps = [];
    SECTIONS.forEach(function (s) {
      list(d, s[0]).forEach(function (html, i) {
        var brief = buildBrief(d, s[0], html);
        var lab = s[0] === "problems" && labDays.get(d);
        steps.push({
          id: sid(d, s[0], i), sec: s[0], label: secLabel(d, s), i: i, html: html,
          brief: brief, href: brief ? null : firstHref(html),
          ref: s[0] === "depth" ? depthRefs(d)[i] : null,
          guide: lab && lab.index === i ? lab.guide : null,
          concept: s[0] === "topics" ? topicsFor(d)?.[i] : null
        });
      });
    });

    var date = dateFor(d);
    var hero = el("section", { "class": "plan-hero day-hero" },
      '<div class="day-meta">' + d.label + ' · ' + badgeText(d, true) +
      (date ? ' · ' + date : '') + (todayN() === d.n ? ' · Today' : '') + '</div><h1>' + d.theme + '</h1>');
    var startBtn = el("button", { type: "button", "class": "plan-action" });
    hero.appendChild(startBtn);
    v.appendChild(hero);

    var layout = el("div", { "class": "day" });
    var left = el("div", { "class": "checklist", id: "day-checklist" });
    var pane = el("aside", { "class": "pane", "aria-label": "Resource viewer" });
    var outline = el("nav", { "class": "outline", "aria-label": "Day sections" },
      '<div class="outline-head"><strong>Learning progress</strong><b></b></div>' +
      '<div class="bar"><i></i></div><small aria-live="polite"></small>');
    var shortcuts = el("div", { "class": "shortcuts", id: "shortcuts" });
    outline.appendChild(shortcuts);
    layout.append(outline, left, readerSplitter(), pane);
    v.appendChild(layout);

    var counts = [];
    function addShortcut(card, title, section) {
      var jump = el("button", { type: "button" }, '<span>' + title + '</span><small></small>');
      var counter = jump.querySelector("small");
      if (section) {
        counts.push({ node: counter, items: steps.filter(function (item) { return item.sec === section; }) });
      } else counter.textContent = "↓";
      card.tabIndex = -1;
      jump.onclick = function () {
        card.scrollIntoView({ block: "start" });
        card.focus({ preventScroll: true });
      };
      shortcuts.appendChild(jump);
    }

    var lis = {}, cur = -1, openEpoch = 0;
    function nextOpen(from) {
      for (var k = from; k < steps.length; k++) if (!state.checks[steps[k].id]) return k;
      return -1;
    }
    function refresh() {
      var pct = dayPct(d);
      var total = 0;
      counts.forEach(function (group) {
        var done = group.items.filter(function (item) { return state.checks[item.id]; }).length;
        total += done;
        group.node.textContent = done + " / " + group.items.length;
        group.node.parentNode.classList.toggle("complete", done === group.items.length);
      });
      outline.querySelector("b").textContent = pct + "%";
      outline.querySelector(".bar i").style.width = pct + "%";
      outline.querySelector("small").textContent = total + " of " + steps.length + " items complete";
      var k = nextOpen(0);
      startBtn.textContent = k < 0 ? (quizAvailable?"Daily quiz: assess your learning":"Day complete") : (k === 0 ? "Start the day" : "Continue: " + steps[k].label + " item " + (steps[k].i + 1));
      overall();
      var selected = document.querySelector(".day-switch option:checked");
      if (selected) selected.textContent = selected.textContent.replace(/ ✓$/, "") + (pct === 100 ? " ✓" : "");
    }
    // The first lesson opened or item ticked starts the course: its notebook is
    // set up quietly, once the lesson itself has had time to load.
    function startNotebook(step) {
      var session=acct;
      if(previewMode||updateRequired()||!signedIn()||!googleSubject(session)||step.sec==="quiz")return;
      var same=function(){return acct===session||ownerFor(acct)===ownerFor(session);};
      setTimeout(function(){if(same())import("/c++/course-notebook-setup.mjs").then(function(m){return m.setUpCourseNotebook({owner:ownerFor(session),course:course,plan:PLAN,day:d,step:step,current:same});}).catch(function(e){console.warn("Course notebook will be set up later:",e.message);});},1000);
    }
    function setCheck(step, on) {
      if(on)startNotebook(step);
      if(updateRequired()){toast("Update required before recording new progress.");const cb=lis[step.id]?.querySelector("input");if(cb)cb.checked=!!state.checks[step.id];return;}
      if (step.ref) setDepthCheck(d,step.ref,on);
      else if (step.concept || step.sec==="problems") state.checks[step.id] = on?1:0;
      else if (on) state.checks[step.id] = 1; else delete state.checks[step.id];
      var li = lis[step.id];
      li.classList.toggle("checked", on);
      li.querySelector("input").checked = on;
      save(); refresh();
      if (steps[cur] === step) paneFoot();
    }

    var notebookSlots = [];
    SECTIONS.forEach(function (s) {
      if (emptySection(d, s[0])) return;
      var card = el("section", { "class": "card sec sec-" + s[0] });
      var sl = secLabel(d, s), sn = secNote(d, s);
      addShortcut(card, sl, s[0]);
      card.appendChild(el("div", { "class": "sec-h" }, "<h2>" + sl + "</h2>" + (sn ? "<small>" + sn + "</small>" : "")));
      var ul = el("ul", { "class": "items" });
      steps.forEach(function (step, k) {
        if (step.sec !== s[0]) return;
        var li = el("li", { "data-k": k });
        var title = step.ref ? depthLabel(step.ref) + (step.ref.t ? " · " + step.ref.t : "") :
          step.concept?.title || step.guide?.title || step.brief?.title || plain(step.html).trim();
        var cb = el("input", { type: "checkbox", "aria-label": title || sl + " item " + (step.i + 1) });
        cb.checked = !!state.checks[step.id];
        if (cb.checked) li.classList.add("checked");
        cb.addEventListener("change", function () { setCheck(step, cb.checked); });
        li.appendChild(cb);
        var txt = el("div", { "class": "txt" }, step.brief ? esc(step.brief.title) : step.html);
        if (pythonLabs && step.sec === "problems") txt.classList.add("lab-problem");
        if(step.concept || step.guide){
          var concept = step.concept || step.guide, routes = el("div", { "class": "concept-routes" });
          var read = concept.read ? [{ url: concept.read, title: concept.readTitle }] : [];
          var readUrls = new Set([concept.read]);
          (concept.readOptions || []).forEach(function (entry) {
            if (!readUrls.has(entry.url)) { readUrls.add(entry.url); read.push(entry); }
          });
          var watch = concept.watchSteps && concept.watchSteps.length ? concept.watchSteps
            : concept.watch ? [{ url: concept.watch, title: concept.watchTitle }] : [];
          step.sourceButtons = [];
          function sourceButtons(type, entries) {
            if (!entries.length) return;
            var group = el("div", { "class": "source-group", role: "group", "aria-label": type + " sources" });
            entries.forEach(function (entry, index) {
              var label = type + (entries.length > 1 ? " · " + entry.title : "") + (entry.range ? " · " + entry.range : "");
              var accessible = index === 0 ? type + " " + concept.title : type + " " + entry.title + " for " + concept.title;
              if (entries.length > 1) accessible += index === 0 ? " · " + entry.title : "";
              if (entry.range && index) accessible += " · " + entry.range;
              var button = el("button", { type: "button", "class": "btn", "aria-label": accessible,
                "data-source-kind": type.toLowerCase(), "data-source-index": index, "aria-pressed": "false" });
              button.textContent = label;
              button.onclick = function () { open(k, entry.url); };
              step.sourceButtons.push({ url: entry.url, button: button });
              group.appendChild(button);
            });
            routes.appendChild(group);
          }
          sourceButtons("Read", read);
          sourceButtons("Watch", watch);
          txt.appendChild(routes);
          var source = el("small", { "class": "muted" });
          source.textContent = (read.length === 1 ? "Read: " + read[0].title : "") +
            (read.length === 1 && watch.length === 1 ? " · " : "") +
            (watch.length === 1 ? "Watch: " + (concept.watchTitle || watch[0].title) : "");
          if (source.textContent) txt.appendChild(source);
          if(concept.watchStatus==="partial")txt.appendChild(el("div",{"class":"muted"},WATCH_PARTIAL_NOTE));
        }
        li.appendChild(txt);
        if (step.sec === "problems" && /colab\.research\.google\.com\/github\//.test(step.html)) {
          var notebookSlot = el("div", { "class": "notebook-slot" });
          txt.appendChild(notebookSlot);
          notebookSlots.push({ node: notebookSlot, html: step.html });
        }
        if (!step.concept) {
          var go = el("button", { "class": "open", title: "Open here", "aria-label": "Open " + (title || sl + " item " + (step.i + 1)) + " here" }, "▸");
          go.addEventListener("click", function () { open(k); });
          li.appendChild(go);
        }
        lis[step.id] = li;
        ul.appendChild(li);
      });
      card.appendChild(ul);
      if (s[0] === "depth" && depthNotes(d)) card.appendChild(el("div",null,depthNotes(d)));
      if(s[0]==="depth"&&!depthRefs(d).length)card.appendChild(el("div",{"class":"muted depth-note"},d.depth));
      left.appendChild(card);
    });
    if(!driveCourse)notebookButtons(notebookSlots);

    var quizDetails;
    if(quizAvailable){var quizCard = el("section", { "class": "card sec sec-quiz" },
      '<div class="sec-h"><h2>Daily Quiz</h2><small>Test your understanding</small></div>');
    var quizDetails = el("div", {"class":"quiz-card-details"});
    var quizFallback=el("button",{"class":"btn primary",type:"button"},"Open quiz");
    quizFallback.onclick=openQuiz;
    quizDetails.append(quizFallback);
    quizCard.append(quizDetails);
    left.appendChild(quizCard); addShortcut(quizCard,"Daily Quiz");
    quizForScope().then(function(q) {
      if (q && quizDetails.isConnected) {
        quizDetails.replaceChildren();
        q.card(d.num,quizDetails,openQuiz);
      }
    });

    }
    var notes = el("section", { "class": "card notes" }, '<div class="sec-h"><h2>Notes and gaps</h2><small>Saved as you type</small></div>');
    addShortcut(notes, "Notes and gaps");
    var ta = el("textarea", { "aria-label": "Notes and gaps", placeholder: "One-line notes per topic, or gaps to revisit..." });
    ta.value = state.notes[d.n] || "";
    if(driveCourse)ta.maxLength=16000;
    ta.addEventListener("input", function () { state.notes[d.n] = ta.value; save(); });
    notes.appendChild(ta);
    var older=(d.oldNoteKeys||[]).filter(function(k){return !!state.notes[k];});
    if(older.length){var archived=el("details",{"class":"guide"},"<summary>Earlier course notes</summary>");
      older.forEach(function(k){var entry=el("p");entry.textContent=state.notes[k];archived.appendChild(entry);});
      notes.appendChild(archived);}
    left.appendChild(notes);

    var pager = el("div", { "class": "pager" });
    pager.appendChild(prevD ? el("a", { "class": "btn", href: dayHref(prevD) }, "← " + prevD.label) : el("span"));
    if (nextD) pager.appendChild(el("a", { "class": "back-plan", href: "#/" }, "Full plan"));
    pager.appendChild(nextD ? el("a", { "class": "btn primary", href: dayHref(nextD) }, nextD.label + " →") : el("a", { "class": "btn", href: "#/" }, "Full plan"));
    left.appendChild(pager);

    // ----- pane -----
    var pHead = el("div", { "class": "p-head" });
    var pBody = el("div", { "class": "p-body" });
    var pFoot = el("div", { "class": "p-foot" });
    // One slim bar: step buttons, title and tools. Everything else is content.
    // The quiz keeps its own footer below the questions.
    var pBar = el("div", { "class": "p-bar" });
    pBar.append(pFoot, pHead); pane.append(pBar, pBody);
    var BAR_ICONS = { prev: "m14 6-6 6 6 6", next: "m10 6 6 6-6 6", tick: "m5 12.5 4.5 4.5L19 7.5", close: "m6 6 12 12M18 6 6 18", tab: "M14 5h5v5M19 5l-8 8M17 14v5H5V7h5" };
    function barIcon(b, icon, name, words) {
      b.setAttribute("aria-label", name); b.title = name;
      b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + BAR_ICONS[icon] + '"/></svg>' + (words ? '<span class="p-word">' + words + "</span>" : "");
      return b;
    }
    // The study timer stays in reach while the site header is covered.
    var timer = el("button", { "class": "btn p-timer", type: "button" });
    timer.onclick = function () { document.querySelector("#pomo .pm-go")?.click(); paintTimer(); };
    function paintTimer() {
      var time = document.querySelector("#pomo .pm-time"), go = document.querySelector("#pomo .pm-go");
      if (!time || !go) { timer.hidden = true; return; }
      timer.textContent = time.textContent; timer.classList.toggle("on", go.textContent === "Pause");
      timer.title = go.textContent + " the timer"; timer.setAttribute("aria-label", go.textContent + " the timer, " + time.textContent);
    }
    var timerTick = setInterval(function () { if (!layout.isConnected) clearInterval(timerTick); else if (layout.classList.contains("open")) paintTimer(); }, 1000);
    paintTimer();

    var studyHost = null, studyModule = null, studyRestoreList = false, studyHref=null;
    function studyReference(context,page,time) {
      if(cur<0||!studyModule)return context;
      var step=steps[cur], source=step.sourceButtons?.findIndex(x=>x.url===studyHref);
      var label=step.sourceButtons?.[source]?.button.textContent || step.concept?.title || step.guide?.title || step.brief?.title || context.topicTitle || context.dayTitle || step.label;
      var clip=(step.concept?.watchSteps||step.guide?.watchSteps||[]).find(x=>x.url===studyHref);
      return studyModule.sourceReference(context,d.num,{index:source,label:label,page:page,time:time,video:resource(studyHref)?.kind==="video",minTime:clip?.start,maxTime:clip?.end});
    }
    function studyContext(step) {
      return studyModule?.sectionContext(course,PLAN,d,step);
    }
    async function bindStudyViewer() {
      if (cur < 0 || previewMode) return;
      var step = steps[cur], marker = openEpoch;
      try {
        var [mod, drive] = await Promise.all([import("/c++/study-mode.mjs"), import("/c++/drive-session.mjs")]);
        if (!layout.isConnected || marker!==openEpoch || cur<0) return;
        studyModule=mod;
        if (!studyHost) studyHost=mod.createStudyHost(pane,{
          sourceProvider:context=>studyReference(context),loginHref:loginHref,
          onOpen:function(){
            drive.bindStudyDriveHost({owner:()=>tabletScope===ownerFor(acct)&&tabletScope===ownerFor(parseLocal(AKEY,{}))?tabletScope:"guest",googleSub:()=>googleSubject(acct)});
            studyRestoreList=!layout.classList.contains("collapsed");
            if(studyRestoreList){layout.classList.add("collapsed");describeDrawer();updateSplit();}
          },
          onClose:function(){
            if(studyRestoreList){layout.classList.remove("collapsed");describeDrawer();updateSplit();}
            studyRestoreList=false;
          }
        });
        studyHost.setContext(studyContext(step));
        var tools=pHead.querySelector(".p-tools");
        if(tools)studyHost.attachButton(tools,tools.querySelector('[aria-label="Close viewer"]'));
      } catch(e) { console.warn("Study notebook not available",e); }
    }
    // Zoom for web pages in the viewer, remembered per website. Pages from other
    // sites cannot be zoomed from inside, so the frame is scaled instead.
    var PANE_ZOOM_KEY = "learn-pane-zoom-v1", PANE_ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
    function paneZoomOf(site) {
      try { var z = JSON.parse(localStorage.getItem(PANE_ZOOM_KEY) || "{}")[site]; return PANE_ZOOMS.indexOf(z) >= 0 ? z : 1; }
      catch (e) { return 1; }
    }
    function savePaneZoom(site, z) {
      try {
        var all = JSON.parse(localStorage.getItem(PANE_ZOOM_KEY) || "{}");
        if (z === 1) delete all[site]; else all[site] = z;
        localStorage.setItem(PANE_ZOOM_KEY, JSON.stringify(all));
      } catch (e) {}
    }
    function applyPaneZoom(frame, z) {
      var keys = ["position", "left", "top", "width", "height", "transform", "transform-origin", "flex", "min-height"];
      keys.forEach(function (k) { frame.style.removeProperty(k); });
      pBody.style.removeProperty("position");
      pBody.style.removeProperty("overflow");
      if (z === 1) return;
      pBody.style.position = "relative";
      pBody.style.overflow = "hidden";
      Object.assign(frame.style, { position: "absolute", left: "0", top: "0", width: (100 / z) + "%", height: (100 / z) + "%",
        transform: "scale(" + z + ")", transformOrigin: "0 0", flex: "none", minHeight: "0" });
    }
    function paneZoom(site, frame) {
      var tools = pHead.querySelector(".p-tools");
      if (!tools || !site) return;
      var z = paneZoomOf(site), index = function () { return PANE_ZOOMS.indexOf(z); };
      var group = el("span", { "class": "pane-zoom", role: "group", "aria-label": "Page zoom" });
      var less = el("button", { type: "button", "class": "btn", "aria-label": "Zoom out", title: "Zoom out" }, "−");
      var label = el("button", { type: "button", "class": "btn", "aria-label": "Reset zoom", title: "Reset zoom" });
      var more = el("button", { type: "button", "class": "btn", "aria-label": "Zoom in", title: "Zoom in" }, "+");
      function set(next, remember) {
        z = next;
        if (remember) savePaneZoom(site, z);
        applyPaneZoom(frame, z);
        label.textContent = Math.round(z * 100) + "%";
        less.disabled = index() <= 0;
        more.disabled = index() >= PANE_ZOOMS.length - 1;
      }
      less.onclick = function () { set(PANE_ZOOMS[Math.max(0, index() - 1)], true); };
      more.onclick = function () { set(PANE_ZOOMS[Math.min(PANE_ZOOMS.length - 1, index() + 1)], true); };
      label.onclick = function () { set(1, true); };
      group.append(less, label, more);
      tools.insertBefore(group, tools.firstChild);
      set(z, false);
    }
    function show(href,notePosition) {
      var step=steps[cur], concept=step.concept;
      if (step.guide && step.sourceButtons.some(function (entry) { return entry.url === href; })) concept = step.guide;
      if(concept && !href)href=concept.read || concept.readOptions?.[0]?.url || concept.watchSteps?.[0]?.url || concept.watch;
      studyHref=href;
      var managed = privateDocument(href);
      if (managed) {
        if(notePosition?.page)managed={...managed,page:notePosition.page};
        showManagedPdf(managed, href, step);
        return;
      }
      var parts=concept?(concept.watchSteps||[]):[];
      var clip=parts.find(function(part){return part.url===href;});
      var r = href ? resource(href,clip,notePosition?.time) : null;
      var isRead = !!(concept && href && !clip && !(r && r.kind === "video"));
      syncViewerFocus();
      steps.forEach(function (item) {
        (item.sourceButtons || []).forEach(function (source) {
          source.button.setAttribute("aria-pressed", String(item === step && source.url === href));
        });
      });
      pBody.innerHTML = ""; pBody.style.removeProperty("position"); pBody.style.removeProperty("overflow");
      var title = concept ? concept.title : step.guide ? step.guide.title : step.brief ? step.brief.title :
        href ? plain(step.html).replace(/^Start here:\s*/, "").split(":")[0] : step.label;
      if (pythonLabs && step.sec === "problems" && !step.guide) {
        title = lis[step.id].querySelector(".txt a")?.textContent || title;
      }
      pHead.innerHTML = '<div class="p-crumb">' + esc(step.label) + " · item " + (step.i + 1) + " of " + list(d, step.sec).length +
        '</div><div class="p-title" title="' + esc(title) + '">' + esc(title) + "</div>";
      var tools = el("div", { "class": "p-tools" });
      if (href && (!step.guide || concept)) tools.appendChild(el("a", { "class": "btn", href: href, target: "_blank", rel: "noopener noreferrer" }, "Open in new tab ↗"));
      if (tools.firstChild) barIcon(tools.firstChild, "tab", "Open in new tab ↗");
      var x = el("button", { "class": "btn", "aria-label": "Close viewer" }, "✕");
      x.addEventListener("click", close);
      tools.appendChild(x);
      pHead.appendChild(tools);

      if(concept&&concept.slug&&href===concept.read){
        showHostedArticle(concept);
        paneFoot();return;
      }
      if (r && (r.kind === "video" || r.kind === "page")) {
        var attrs = { src: r.src, title: title, referrerpolicy: "strict-origin-when-cross-origin", loading: "eager" };
        if (r.kind === "video") {
          // A trusted, scriptless wrapper permits real provider storage but
          // forbids navigation of its child to the privileged Learn origin.
          // All Learn HTML (web and Android) also denies foreign ancestors.
          var provider = new URL(r.src), providerOrigin = provider.origin;
          if (providerOrigin !== "https://www.youtube.com" && providerOrigin !== "https://player.vimeo.com") throw new Error("Unsupported video provider");
          delete attrs.src;
          attrs["data-video-src"] = r.src;
          attrs.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen; microphone 'none'; camera 'none'";
          attrs.allowfullscreen = "";
          attrs.sandbox = "allow-scripts allow-same-origin allow-presentation";
          attrs.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; frame-src ${providerOrigin}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'"><style>html,body,iframe{width:100%;height:100%;margin:0;border:0;background:#000;display:block;overflow:hidden}</style></head><body><iframe title="Video player" src="${esc(r.src).replace(/"/g,"&quot;")}" sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; microphone 'none'; camera 'none'" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;
        } else {
          attrs.sandbox = "allow-scripts allow-forms";
          attrs.allow = "microphone 'none'; camera 'none'";
        }
        var pageFrame = el("iframe", attrs);
        pBody.appendChild(pageFrame);
        pBody.className = "p-body " + r.kind + (isRead ? " read-frame" : "");
        if (r.kind === "page") try { paneZoom(new URL(r.src).host, pageFrame); } catch (e) {}
      } else {
        pBody.className = "p-body text";
        var c = el("div", { "class": "p-card txt" }, step.brief ? step.brief.body : step.html);
        if (step.brief) formatBrief(c);
        if (step.guide) {
          c.classList.add("lab-problem");
          var summary = PLAN.showcase.rows.find(function (row) { return row[0] === d.num; });
          if (summary && summary[3] && c.firstElementChild?.tagName === "P") c.firstElementChild.textContent = plain(summary[3]);
          var guideButton = el("button", { type: "button", "class": "btn" }, "Read lab guide");
          guideButton.onclick = function () { open(cur, step.guide.read); };
          c.appendChild(guideButton);
          var slot = el("div", { "class": "notebook-slot" });
          c.appendChild(slot);
          notebookButtons([{node: slot, html: step.html}]);
        }
        if (r && r.kind === "external" && step.sec !== "problems") c.appendChild(el("p", { "class": "muted" }, "This site can't be shown inside another page, so it opens in a new tab."));
        if (step.sec === "build" && !step.brief && step.href) {
          c.appendChild(el("p", { "class": "muted" }, "Links above open in this pane. Use Notes and gaps for anything to revisit."));
        }
        pBody.appendChild(c);
      }
      pBody.scrollTop = 0;
      paneFoot();
    }
    function showManagedPdf(managed, href, step) {
      var epoch = openEpoch;
      var active = function () { return epoch === openEpoch && layout.isConnected; };
      syncViewerFocus();
      pHead.replaceChildren(el("div", {"class":"p-title"}, esc(step.ref ? depthLabel(step.ref) : step.concept?.title || step.label)));
      var tools = el("div", {"class":"p-tools"});
      var dismiss = el("button", {type:"button","class":"btn","aria-label":"Close viewer"}, "✕");
      dismiss.onclick = close;
      tools.appendChild(dismiss); pHead.appendChild(tools);
      pBody.className = "p-body text";
      var panel = el("div", {"class":"p-card","data-opening-course-pdf":""});
      var status = el("p", {role:"status"}, "Opening PDF…");
      panel.appendChild(status);
      pBody.replaceChildren(panel);
      pFoot.replaceChildren();
      (step.sourceButtons || []).forEach(function (source) {
        source.button.setAttribute("aria-pressed", String(source.url === href));
      });
      var restoreFocus = function () {
        if (!layout.isConnected || cur !== -1) return;
        var source = (step.sourceButtons || []).find(function (entry) { return entry.url === href; });
        (source?.button || lis[step.id].querySelector(".open, .concept-routes button"))?.focus({preventScroll:true});
      };
      studyHref=href;
      var noteWasOpen=!!studyHost?.active;studyHost?.close();
      var noteContext = previewMode ? Promise.resolve(null) : Promise.all([import("/c++/study-mode.mjs"),import("/c++/drive-session.mjs")]).then(function(mod){
        var context=mod[0].sectionContext(course,PLAN,d,step),index=step.sourceButtons?.findIndex(x=>x.url===href);
        return {context:context,loginHref:loginHref,sourceProvider:(ctx,page)=>mod[0].sourceReference(ctx,d.num,{index,label:step.sourceButtons?.[index]?.button.textContent||step.concept?.title||step.ref?.l||step.label,page}),open:noteWasOpen,
          bind:()=>mod[1].bindStudyDriveHost({owner:()=>tabletScope===ownerFor(acct)&&tabletScope===ownerFor(parseLocal(AKEY,{}))?tabletScope:"guest",googleSub:()=>googleSubject(acct)})};
      }).catch(()=>null);
      openAnnotatedPdf(managed.id, managed.page, null, active, function (message) {
        if (active()) status.textContent = message;
      },noteContext).then(function () {
        if (!active()) return;
        // The reader is already open. Closing it returns to the lesson's card,
        // not to a second "open PDF" screen.
        var reader = document.querySelector(".ink-reader[open]");
        if (reader) reader.addEventListener("close", restoreFocus, {once:true});
        close(false);
        if (!reader) restoreFocus();
      }).catch(function (error) {
        if (!active()) return;
        status.textContent = "Couldn’t open PDF. " + error.message;
        if (!error.download) return;
        var retry = el("button", {type:"button","class":"btn"}, "Retry");
        retry.onclick = function () { open(cur, href); };
        panel.appendChild(retry);
      });
    }
    async function showHostedArticle(concept){
      var token=openEpoch, slug=concept.slug;
      pBody.className="p-body text";
      var panel=el("div",{"class":"p-card",role:"status"},"Loading hosted article…");
      pBody.appendChild(panel);
      function fallback(){
        if(concept.fallback){
          var link=el("a",{href:concept.fallback,target:"_blank",rel:"noopener noreferrer","class":"btn"},"External reference ↗");
          panel.appendChild(link);
        }
      }
      try{
        if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||slug.length>96||
           concept.read!==(previewMode ? location.origin : "https://learn.societyofmind.co")+course.path+"read/lessons/"+slug+".html")throw Error("Invalid lesson");
        var html, controller;
        if(window.learnStudy) html=await window.learnStudy.article(course,concept);
        else if(tabletMode){
          var bridge=window.Capacitor&&window.Capacitor.Plugins&&window.Capacitor.Plugins.Tablet;
          if(!bridge||!bridge.fetchReadLesson)throw Error("Hosted article requires the updated app bridge.");
          var result=await bridge.fetchReadLesson({slug:slug,coursePath:course.path});html=result&&result.html;
        }else{
          controller=new AbortController();
          var timer=setTimeout(function(){controller.abort();},15000);
          try{
            var response=await fetch(concept.read,{credentials:"omit",redirect:"error",signal:controller.signal});
            if(!response.ok||!/text\/html/i.test(response.headers.get("content-type")||""))throw Error("Article unavailable");
            var reader=response.body&&response.body.getReader();
            if(!reader)throw Error("Response unavailable");
            var chunks=[],size=0;
            for(;;){
              var item=await reader.read();if(item.done)break;
              size+=item.value.byteLength;if(size>1024*1024){await reader.cancel();throw Error("Article too large");}
              chunks.push(item.value);
            }
            var bytes=new Uint8Array(size),offset=0;
            chunks.forEach(function(chunk){bytes.set(chunk,offset);offset+=chunk.length;});
            html=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
          }finally{clearTimeout(timer);}
        }
        if(typeof html!=="string"||html.length>1024*1024)throw Error("Invalid article");
        if(token!==openEpoch||!layout.isConnected)return;
        var sanitized=sanitizeReadLesson(html);
        if(!sanitized.markup.trim())throw Error("No readable article");
        pBody.innerHTML=""; pBody.style.removeProperty("position"); pBody.style.removeProperty("overflow");pBody.className="p-body page hosted-read";
        var frame=el("iframe",{sandbox:"",title:concept.title,referrerpolicy:"no-referrer"});
        frame.srcdoc=sanitized.document;
        pBody.appendChild(frame);
        try { paneZoom(new URL(concept.read).host, frame); } catch (e) {}
        var card = lis[steps[cur].id].querySelector(".concept-routes");
        var previous = card.querySelector(".concept-citations");
        if (previous) previous.remove();
        var refs = el("details", { "class": "concept-citations" }), citations = el("ul");
        var seen = new Set([concept.read].concat((concept.readOptions || []).map(function (entry) { return entry.url; })));
        sanitized.links.some(function (ref) {
          if (seen.has(ref.url)) return false;
          seen.add(ref.url);
          var link = el("a", { href: ref.url, target: "_blank", rel: "noopener noreferrer" });
          link.textContent = ref.title + " ↗";
          var item = el("li"); item.appendChild(link); citations.appendChild(item);
          return citations.children.length === 30;
        });
        if (citations.children.length) {
          refs.appendChild(el("summary", null, "Article references (" + citations.children.length + ")"));
          refs.appendChild(citations);
          card.appendChild(refs);
        }
      }catch(e){
        if(token!==openEpoch||!layout.isConnected)return;
        panel.textContent="Hosted article unavailable. Internet access is required; retry or use an external reference.";
        var retry=el("button",{type:"button","class":"btn"},"Retry");
        retry.onclick=function(){open(cur,concept.read);};panel.appendChild(retry);fallback();
      }
    }
    function paneFoot() {
      var step = steps[cur];
      pFoot.innerHTML = "";
      var prev = barIcon(el("button", { "class": "btn", type: "button" }), "prev", "← Previous");
      prev.disabled = cur <= 0;
      prev.addEventListener("click", function () { open(cur - 1); });
      var done = !!state.checks[step.id];
      var tick = barIcon(el("button", { "class": "btn p-tick", type: "button", "aria-pressed": String(done) }), "tick", done ? "Untick" : "Tick");
      tick.addEventListener("click", function () {
        setCheck(step, !state.checks[step.id]);
        pFoot.children[1].focus({ preventScroll: true });
      });
      var nxt = barIcon(el("button", { "class": "btn p-next", type: "button" }), "next", done ? "Next →" : "Tick and next →", done ? "Next" : "Tick and next");
      nxt.addEventListener("click", function () {
        if (!state.checks[step.id]) setCheck(step, true);
        var k = nextOpen(cur + 1);
        if (k < 0) k = nextOpen(0);
        if (k < 0) { finished(); return; }
        open(k);
      });
      pFoot.appendChild(prev); pFoot.appendChild(tick); pFoot.appendChild(nxt);
    }
    function finished() {
      studyHost?.close();
      syncViewerFocus();
      pHead.innerHTML = '<div class="p-title">' + d.label + " complete</div>";
      var tools = el("div", { "class": "p-tools" }), x = el("button", { "class": "btn", "aria-label": "Close viewer" }, "✕");
      x.addEventListener("click", close); tools.appendChild(x); pHead.appendChild(tools);
      pBody.className = "p-body text";
      pBody.innerHTML = '<div class="p-card"><p>All learning activities for today are complete.' + (quizAvailable?' Check your understanding with the daily quiz.':'') + '</p><p class="quiz-finish-link"></p>' +
        (nextD ? '<p><a class="btn primary" href="' + dayHref(nextD) + '">Go to ' + nextD.label + " →</a></p>" : '<p><a class="btn primary" href="#/">Full plan</a></p>') + "</div>";
      pFoot.innerHTML = "";
      var assess=el("button",{"class":"btn primary",type:"button"},"Open daily quiz");assess.onclick=openQuiz;
      if(quizAvailable)pBody.querySelector(".quiz-finish-link").appendChild(assess);
      focusViewer();
      Object.keys(lis).forEach(function (k) { lis[k].classList.remove("current"); });
    }
    // Keep the same iframe mounted while switching between split and full width.
    var drawer = el("button", { "class": "btn drawer-toggle", type: "button", "aria-controls": left.id },
      '<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">' +
      '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M9 4v16"/><path class="drawer-arrow" d="m17 9-3 3 3 3"/></svg>');
    function describeDrawer() {
      var expanded = !layout.classList.contains("collapsed");
      drawer.title = expanded ? "Hide checklist" : "Show checklist";
      drawer.setAttribute("aria-label", drawer.title);
      drawer.setAttribute("aria-expanded", expanded);
    }
    drawer.onclick = function () {
      var hidden = layout.classList.toggle("collapsed");
      try { localStorage.setItem("learn-viewer-list", hidden ? "hidden" : "shown"); } catch (e) {}
      describeDrawer();
      updateSplit();
      if (!hidden && cur >= 0) lis[steps[cur].id].scrollIntoView({ block: "nearest" });
    };
    function focusViewer() {
      describeDrawer();
      pHead.prepend(drawer);
      pHead.querySelector(".p-tools")?.prepend(timer);
      void bindStudyViewer();
      syncViewerFocus();
      pHead.querySelector('.p-tools [aria-label="Close viewer"]').focus({ preventScroll: true });
    }
    function revealViewer() {
      var first = !layout.classList.contains("open");
      layout.classList.add("open");
      // The lesson gets the whole width; a checklist left open stays open next time.
      if (first) { var list = null; try { list = localStorage.getItem("learn-viewer-list"); } catch (e) {} layout.classList.toggle("collapsed", list !== "shown"); }
      document.body.classList.add("wide", "viewing");
      updateSplit();
      if (window.innerWidth > 900) {
        if (first && layout.getBoundingClientRect().top > document.querySelector(".top").offsetHeight + 14) {
          layout.scrollIntoView({ block: "start" });
        }
        if (cur >= 0) lis[steps[cur].id].scrollIntoView({ block: "nearest" });
      }
    }
    function openQuiz() {
      if(updateRequired()){toast("Update required before starting another quiz.");return;}
      if(!quizAvailable){finished();return;}
      studyHost?.close();
      releaseQuizView();
      if(location.hash!==quizHref(d)) {history.replaceState(null,"",quizHref(d));v.dataset.route=quizHref(d);}
      var epoch=++openEpoch;
      cur=-1;
      Object.keys(lis).forEach(function (id) { lis[id].classList.remove("current"); });
      steps.forEach(function(item){(item.sourceButtons||[]).forEach(function(source){source.button.setAttribute("aria-pressed","false");});});
      syncViewerFocus();
      revealViewer();
      pHead.innerHTML='<div class="p-crumb">Daily Quiz</div><div class="p-title">'+esc(d.label+' · '+d.theme)+'</div>';
      var tools=el("div",{"class":"p-tools"});
      var x=el("button",{"class":"btn","aria-label":"Close viewer",type:"button"},"✕");x.onclick=close;
      tools.appendChild(x);pHead.appendChild(tools);
      pBody.style.removeProperty("position");pBody.style.removeProperty("overflow");pBody.className="p-body quiz-pane";
      pBody.replaceChildren(el("p",{"class":"quiz-status",role:"status"},"Opening daily quiz…"));
      pFoot.replaceChildren();pFoot.classList.add("quiz-foot");pane.appendChild(pFoot);focusViewer();
      quizForScope().then(function(q){
        if (epoch!==openEpoch || !layout.isConnected) return;
        if (!q) {pBody.replaceChildren(el("p",{"class":"quiz-status",role:"status"},"Quiz unavailable. Try reopening the course."));return;}
        function reviewMaterials(){close(false);var first=left.querySelector(".sec-topics")||left.querySelector(".card");first?.scrollIntoView({block:"start"});first?.focus({preventScroll:true});}
        function sourceControl(source){
          var managed=privateDocument(source.url);
          if(!managed){
            // A citation to today's Build item should reuse the same signed-in
            // course pane rather than open a second browser/login session.
            // Only the exact current course/day/Build identity is eligible.
            try{
              var url=new URL(source.url,"https://learn.societyofmind.co/"),params=url.searchParams;
              var courseIDs=params.getAll("course"),items=params.getAll("item");
              if(url.origin!=="https://learn.societyofmind.co"||url.username||url.password||
                !["/c++/","/c++/index.html"].includes(url.pathname)||url.hash!==dayHref(d)||
                courseIDs.length!==1||courseIDs[0]!==courseId||items.length!==1||
                Array.from(params.keys()).some(key=>key!=="course"&&key!=="item"))return null;
              var buildIndex=steps.findIndex(step=>step.sec==="build"&&step.id===items[0]);
              if(buildIndex<0)return null;
              var buildButton=el("button",{"class":"btn quiz-source",type:"button"},"Review material: "+esc(source.label));
              buildButton.onclick=function(){open(buildIndex);};
              return buildButton;
            }catch{return null;}
          }
          var i=steps.findIndex(step=>step.concept?.read===source.url || step.sourceButtons?.some(x=>x.url===source.url) ||
            step.href===source.url || step.ref?.b===managed.id);
          if(i<0)i=steps.findIndex(step=>[step.href,step.concept?.read,...(step.sourceButtons||[]).map(x=>x.url)].some(url=>privateDocument(url)?.id===managed.id));
          var b=el("button",{"class":"btn quiz-source",type:"button"},"Review material: "+esc(source.label));
          b.onclick=i>=0?function(){open(i,source.url);}:reviewMaterials;
          return b;
        }
        closeQuizView=q.open(d.num,pBody,pFoot,{reviewMaterials:reviewMaterials,sourceControl:sourceControl});
      });
    }
    function open(k, href, resume,notePosition) {
      if (k < 0 || k >= steps.length) return;
      releaseQuizView(); pFoot.classList.remove("quiz-foot"); pBar.prepend(pFoot);
      if(location.hash===quizHref(d)){history.replaceState(null,"",dayHref(d));v.dataset.route=dayHref(d);}
      var epoch = ++openEpoch, step = steps[k], ref = step.ref;
      var chapter = ref && pageOf(ref.b, ref.k + ":" + ref.x);
      if (ref && !hostedPrivate(ref.b) && !chapter) { location.hash = "#/books"; return; }
      window.learnStudy?.remember(tabletScope,courseId,d,step,href||step.concept?.read,steps[nextOpen(k+1)]||steps[nextOpen(0)]);
      cur = k;studyHref=href||step.concept?.read||step.href;startNotebook(step);
      Object.keys(lis).forEach(function (id) { lis[id].classList.remove("current"); });
      var li = lis[steps[k].id];
      li.classList.add("current");
      revealViewer();
      var explicitPdf=href&&privateDocument(href);
      if(ref&&explicitPdf?.id===ref.b){
        showManagedPdf({id:ref.b,page:notePosition?.page|| (resume?0:explicitPdf.page)},href,step);
        focusViewer();
        return;
      }
      if (ref && window.learnStudy && !hostedPrivate(ref.b) && !window.tabletReader) {
        showManagedPdf({id:ref.b,page:notePosition?.page || (resume ? 0 : chapter.p)},null,step);
        focusViewer();
        return;
      }
      if (ref && (hostedPrivate(ref.b) || window.tabletReader)) {
        showManagedPdf({id:ref.b, page:notePosition?.page || (driveCourse ? Number(ref.x) : resume ? 0 : chapter?.p || 1)}, null, step);
        focusViewer();
        return;
      }
      var resourceUrl=href || (step.concept?step.concept.read:step.href);
      var savedPdf=resume && privateDocument(resourceUrl);
      if(savedPdf)showManagedPdf({id:savedPdf.id,page:notePosition?.page||0},resourceUrl,step);
      else show(resourceUrl,notePosition);
      focusViewer();
      if (ref) {
        var active = function () { return epoch === openEpoch && layout.isConnected; };
        var panel = el("div", {"class":"p-card","data-opening-course-pdf":""});
        var status = el("p", {role:"status"}, "Opening your chapter…");
        panel.appendChild(status);
        pBody.replaceChildren(panel);
        openRef(ref.b,ref.k + ":" + ref.x,function (url,f) {
          openBook(k,url,depthLabel(ref),ref.b,f.p);
        }, active, function (message) {
          if (active()) status.textContent = message;
        }, function (error) {
          status.textContent = "Couldn’t open chapter. " + error.message;
          if (!error.download) return;
          var retry = el("button", {type:"button","class":"btn"}, "Retry");
          retry.onclick = function () { open(k); };
          panel.appendChild(retry);
        });
      }
    }
    // Show the visitor's own copy of a book at the found page.
    function openBook(k, href, label, id, page) {
      syncViewerFocus();
      if (k >= 0 && k < steps.length) {
        cur = k;
        Object.keys(lis).forEach(function (id) { lis[id].classList.remove("current"); });
        lis[steps[k].id].classList.add("current");
      }
      revealViewer();
      pHead.innerHTML = '<div class="p-crumb">Depth · your copy</div><div class="p-title">' + esc(label) + "</div>";
      var tools = el("div", { "class": "p-tools" });
      tools.appendChild(el("a", { "class": "btn", href: href, target: "_blank", rel: "noopener noreferrer" }, "Open in new tab ↗"));
      var x = el("button", { "class": "btn", "aria-label": "Close viewer" }, "✕");
      x.addEventListener("click", close); tools.appendChild(x);
      tools.appendChild(inkButton(id, page, function (url, number) {
        if (!tools.isConnected) return;
        var next = url + "#page=" + number;
        tools.querySelector("a").href = next;
        pBody.querySelector("iframe").src = next;
      }));
      pHead.appendChild(tools);
      pBody.innerHTML = ""; pBody.style.removeProperty("position"); pBody.style.removeProperty("overflow"); pBody.className = "p-body page";
      pBody.appendChild(el("iframe", { src: href, title: label, sandbox:"allow-downloads",allow:"microphone 'none'; camera 'none'" }));
      if (cur >= 0) paneFoot(); else pFoot.innerHTML = "";
      focusViewer();
    }
    function close(restore) {
      studyHost?.close();
      var quizWasOpen=pBody.classList.contains("quiz-pane");
      releaseQuizView();pFoot.classList.remove("quiz-foot");pBar.prepend(pFoot);
      if(location.hash===quizHref(d)){history.replaceState(null,"",dayHref(d));v.dataset.route=dayHref(d);}
      openEpoch++;
      var active = cur >= 0 ? lis[steps[cur].id] : quizWasOpen ? quizDetails : null;
      layout.classList.remove("open", "collapsed");
      pBody.innerHTML = ""; pBody.style.removeProperty("position"); pBody.style.removeProperty("overflow");
      document.body.classList.remove("viewing");
      steps.forEach(function (item) {
        (item.sourceButtons || []).forEach(function (source) { source.button.setAttribute("aria-pressed", "false"); });
      });
      syncViewerFocus();
      Object.keys(lis).forEach(function (id) { lis[id].classList.remove("current"); });
      cur = -1;
      if (active && restore !== false) {
        active.scrollIntoView({ block: "nearest" });
        active.querySelector(".open, .concept-routes button, button")?.focus({ preventScroll: true });
      }
      if (redrawAfterViewer && restore !== false && !updateRequired()) { redrawAfterViewer=false; const y=window.scrollY; render(); window.scrollTo(0,y); }
    }

    startBtn.addEventListener("click", function () {
      var k = nextOpen(0);
      if (k < 0) openQuiz(); else open(k);
    });

    // Links in the checklist or the pane open in the pane; Ctrl/Cmd-click still opens a tab.
    layout.addEventListener("click", function (e) {
      var bc = e.target.closest && e.target.closest(".bref");
      if (bc) {
        e.preventDefault();
        var bli = bc.closest("li[data-k]"), bk = bli ? parseInt(bli.getAttribute("data-k"), 10) : cur;
        if (bli && steps[bk]?.ref?.b === bc.getAttribute("data-b") &&
            steps[bk].ref.k + ":" + steps[bk].ref.x === bc.getAttribute("data-key")) {
          open(bk); return;
        }
        var blabel = bc.textContent.replace(/\s*\?$/, "");
        openRef(bc.getAttribute("data-b"), bc.getAttribute("data-key"), function (href, f) { openBook(bk, href, blabel, bc.getAttribute("data-b"), f.p); });
        return;
      }
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a) {
        // A click anywhere else on a checklist item opens it, apart from its checkbox and buttons.
        var hit = e.target.closest && e.target.closest(".checklist li[data-k]");
        if (hit && !e.target.closest("input, button, textarea, summary") && !(window.getSelection && String(window.getSelection()).length)) {
          open(parseInt(hit.getAttribute("data-k"), 10));
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      if (a.closest(".depth-note") || a.closest(".p-tools") || a.closest(".pager") || a.closest(".concept-citations") || a.getAttribute("href").charAt(0) === "#") return;
      var r = resource(a.href);
      if (!privateDocument(a.href) && (!r || r.kind === "external")) return;
      var li = a.closest("li[data-k]");
      // A link outside any checklist item (such as papers in a Depth note) has
      // no item to show it under, so it opens normally in a new tab. Links in
      // the open viewer still open there.
      if (!li && (cur < 0 || !a.closest(".pane"))) return;
      e.preventDefault();
      open(li ? parseInt(li.getAttribute("data-k"), 10) : cur, a.href);
    });
    document.addEventListener("keydown", escClose);
    function escClose(e) {
      if (!document.body.contains(layout)) { document.removeEventListener("keydown", escClose); return; }
      if (!e.defaultPrevented && e.key === "Escape" && !document.querySelector(".ink-reader") && layout.classList.contains("open")) { if(studyHost?.active)studyHost.close();else close(); }
    }
    refresh();
    if(autoQuiz){openQuiz();return;}
    var back = resumeNext && resumeNext.day === d.num ? resumeNext : null;
    resumeNext = null;
    if (back) {
      // Reopen the task (and the Read or Watch source) left from "Back to".
      var bk = steps.findIndex(function (item) {
        return item.id === back.id || (item.guide && (item.guide.id === back.id || back.id === "d"+d.n+"-build-0"));
      });
      if (bk >= 0) open(bk, steps[bk].sourceButtons && steps[bk].sourceButtons[back.source] ? steps[bk].sourceButtons[back.source].url : null, true);
    } else if(window.learnStudy)Promise.resolve(firstSession).then(function(){
      if(!layout.isConnected||cur!==-1||pBody.classList.contains("quiz-pane")&&layout.classList.contains("open"))return;
      var target=window.learnStudy.target(tabletScope,courseId,d,steps);
      if(target?.mind && steps[target.k].ref && !hostedPrivate(steps[target.k].ref.b)){
        var ref=steps[target.k].ref;
        if(!pageOf(ref.b,ref.k+":"+ref.x)){
          // Keep a missing personal book on the requested day, with its setup link visible.
          var entry=lis[steps[target.k].id];
          entry.scrollIntoView({block:"center"});
          entry.querySelector("button,input")?.focus({preventScroll:true});
          return;
        }
      }
      if(target) open(target.k,target.href,target.resume,target.notePosition);
    });
  }

  function toolHeader(v, page, title, description, meta) {
    document.body.classList.add("plan-page", "tools-page", page + "-page");
    document.title = title + " | " + course.title;
    var hero = el("section", { "class": "plan-hero tool-hero" },
      '<div class="day-meta">' + meta + '</div><h1>' + title + '</h1><p>' + description + '</p>');
    v.appendChild(hero);
  }

  function bank(v) {
    if(!quizAvailable){v.appendChild(el("p",null,"This private course does not include timed quizzes."));return;}
    var legacyIndex = new URLSearchParams(location.search).get("question");
    var row = legacyIndex !== null && /^\d+$/.test(legacyIndex) ? PLAN.bank.rows[Number(legacyIndex)] : null;
    if (row) {
      toolHeader(v,"bank","Concept Quiz","Archived practice question from the previous course bank.","Legacy question");
      var card=el("section",{"class":"card legacy-quiz"}),back=el("button",{"class":"btn",type:"button"},"Back to performance");
      back.onclick=function(){
        var url=new URL(location.href);url.searchParams.delete("question");url.searchParams.delete("mind");
        history.replaceState(null,"",url.href);render();
      };
      card.append(back,el("h2",null,"Question "+esc(String(row[0]))),el("p",null,row[1]),el("p",{"class":"muted"},row[2]));
      var ans=(PLAN.answers||{})[row[0]];
      if(ans)card.appendChild(el("details",{"class":"ans"},"<summary>Show answer</summary><p>"+ans+"</p>"));
      v.appendChild(card);return;
    }
    toolHeader(v,"bank","Concept Quiz","Review your daily quiz results and assess your understanding.","Course performance");
    var host=el("div",{"class":"quiz-dashboard-host"});v.appendChild(host);
    host.appendChild(el("p",{"class":"quiz-status",role:"status"},"Opening quiz history…"));
    quizForScope().then(function(q){
      if (!host.isConnected) return;
      host.replaceChildren();
      if (!q) {host.appendChild(el("p",{"class":"quiz-status",role:"status"},"Quiz history unavailable. Try reopening the course."));return;}
      q.dashboard(host,quizHref);
    });
  }

  // ---------- books: each visitor's own PDFs, kept in this browser ----------
  var BKEY = BKEY_BASE+":"+tabletScope;
  var bookMeta = (function () { try { return JSON.parse(localStorage.getItem(BKEY)) || {}; } catch (e) { return {}; } })();
  function saveBooks() { try { localStorage.setItem(BKEY, JSON.stringify(bookMeta)); } catch (e) {} cloudDirty(); }
  function bookInfo(id) { return PLAN.booklist.filter(function (b) { return b.id === id; })[0]; }
  // A private course hosts its PDFs, except books marked as the learner's own
  // copy (see OWN_COPY_UNIT in course-catalog.mjs). Those work like a public
  // course's Depth books: the learner adds a PDF, which syncs to their account.
  function ownCopy(id) { var b = bookInfo(id); return !!(privateOwner && b && b.unit === "your copy"); }
  function personalPaper(id) { return !privateOwner && bookInfo(id)?.unit.startsWith("personal-pdf:"); }
  function hostedPrivate(id) { return !!privateOwner && !ownCopy(id) || personalPaper(id); }
  // Every reference to a book across the plan, once each, with the days that use it.
  function bookRefs(id) {
    var out = [], seen = {};
    PLAN.days.forEach(function (d) {
      (d.refs || []).forEach(function (r) {
        if (r.b !== id) return;
        var key = r.k + ":" + r.x;
        if (!seen[key]) { seen[key] = { k: r.k, x: r.x, t: r.t, l: r.l, key: key, days: [] }; out.push(seen[key]); }
        if (seen[key].days.indexOf(d.num) < 0) seen[key].days.push(d.num);
      });
    });
    return out;
  }
  function pageOf(id, key) { var m = bookMeta[id]; return m && m.pages ? m.pages[key] : null; }

  var dbP = null;
  function switchTabletScope(account) {
    var next = ownerFor(account);
    if (next === tabletScope) return;
    if(driveCourse&&driveProgress)try{driveProgress.flush();}catch(e){}
    releaseQuizView();if(quizUI)quizUI.dispose();quizUI=null;quizPromise=null;quizOwner=null;
    writeLocal();
    warmPdf = null;
    Object.keys(urls).forEach(dropURL);
    tabletScope=next; window.dispatchEvent(new Event("learn-study-owner-change")); baseScope=null; adoptHostedProgress(next);
    KEY=KEY_BASE+":"+next; BKEY=BKEY_BASE+":"+next;
    state=load(); bookMeta=parseLocal(BKEY,{}); dbP=null;
  }
  function tabletSession() { return window.tabletOffline.session(acct); }
  function legacyPdf(id,owner) {
    if(localCourse)return Promise.resolve(null);
    // One-time narrow migration from the previous release's browser cache.
    var marker = "cpp-tablet-v1-migrated:"+owner+":"+id;
    try {
      if (localStorage.getItem(legacyOwnerKey)!==owner || localStorage.getItem(marker)) return Promise.resolve(null);
    } catch(e) { return Promise.resolve(null); }
    return new Promise(function(resolve,reject) {
      var rq=indexedDB.open("cpp-refresh-books",1);
      rq.onupgradeneeded=function(){ if(!rq.result.objectStoreNames.contains("pdfs")) rq.result.createObjectStore("pdfs"); };
      rq.onerror=function(){reject(rq.error)};
      rq.onsuccess=function(){
        var d=rq.result, tx=d.transaction("pdfs","readonly"), st=tx.objectStore("pdfs");
        var b=st.get(id), r=st.get("rev:"+id);
        tx.oncomplete=function(){d.close();resolve(b.result?{blob:b.result,revision:r.result,marker:marker}:null)};
        tx.onerror=function(){d.close();reject(tx.error)};
      };
    });
  }
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (res, rej) {
      var legacyOwner=localStorage.getItem("cpp-web-v2-legacy-owner");
      var dbName=localCourse ? "som-course-v1:"+courseId+":pdfs:"+tabletScope :
        (tabletMode || legacyOwner!==tabletScope ? "cpp-refresh-books:"+tabletScope : "cpp-refresh-books");
      var rq = indexedDB.open(dbName, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore("pdfs"); };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
    });
    return dbP;
  }
  function idb(mode, fn) {
    var scope=tabletScope;
    return db().then(function (x) {
      if(scope!==tabletScope)throw new Error("Account changed.");
      return new Promise(function (res, rej) {
        var tx = x.transaction("pdfs", mode), rq = fn(tx.objectStore("pdfs"));
        tx.oncomplete = function () { if(scope!==tabletScope)rej(new Error("Account changed."));else res(rq && rq.result); };
        tx.onabort = tx.onerror = function () { rej(tx.error || Error("Storage changed.")); };
      });
    });
  }
  var urls = {};
  async function cacheBook(id, blob, revision) {
    if (tabletMode) {
      var owner=await tabletSession(), current=await window.tabletOffline.info(owner,id);
      var base=typeof revision==="number" ? revision : (current ? current.base : 0);
      var saved=await window.tabletOffline.put(owner,id,blob,blob.name || (bookMeta[id]&&bookMeta[id].name) || id+".pdf",
        base,typeof revision==="number" ? "cache" : "local",current&&current.generation);
      try{if(!localCourse)localStorage.setItem("cpp-tablet-v1-migrated:"+owner+":"+id,"1");}catch(e){}
      return saved;
    }
    return idb("readwrite", function (st) {
      st.put(revision, "rev:" + id);
      return st.put(blob, id);
    });
  }
  async function bookURL(id, progress) {
    var scope=tabletScope,blob = (await readBook(id, false, false, progress)).blob;
    if(scope!==tabletScope)throw new Error("Account changed.");
    if (!blob) return null;
    dropURL(id);
    return urls[id] = URL.createObjectURL(blob);
  }
  async function remoteBook(id, signal) {
    var scope=tabletScope,list = await (await api("/books", { cache: "no-store", signal: signal })).json();
    if(scope!==tabletScope)throw new Error("Account changed.");
    var row = list.books.find(function (b) { return b.book === id; });
    list.books.forEach(function (entry) { cloudBooks[entry.book] = entry; });
    if (!row) delete cloudBooks[id];
    return row;
  }
  async function checkBook(id) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); },8000);
    try { return await remoteBook(id,controller.signal); }
    catch (error) {
      if (error.name === "AbortError") throw Error("Checking PDF access timed out. Reopen the PDF.");
      throw error;
    } finally { clearTimeout(timer); }
  }
  // One speculative PDF, held in memory only. Never write ahead into a
  // shelf that may acquire local edits while the download is in flight.
  var warmPdf = null;
  async function prefetchNext(id) {
    // Source downloads are started by the learner, not speculatively.
    if (personalPaper(id)) return;
    var session = acct, connection = navigator.connection;
    if (!signedIn() || navigator.onLine === false || connection?.saveData ||
        /2g/.test(connection?.effectiveType) || connection?.type === "cellular") return;
    var order = [];
    for (var day of PLAN.days) {
      for (var lesson of day.concepts || []) {
        var doc = privateDocument(lesson.read);
        if (doc) order.push(doc.id);
      }
      for (var ref of depthRefs(day)) order.push(ref.b);
    }
    var at = order.indexOf(id);
    if (at < 0) return;
    var next = order.slice(at + 1).find(function (key) { return key !== id; });
    if (warmPdf?.ready && warmPdf.id !== next) warmPdf = null;
    var row = cloudBooks[next];
    if (!next || personalPaper(next) || !row || !(row.size > 0 && row.size <= 16 * 1024 * 1024) || warmPdf) return;
    try {
      var present = tabletMode ? await window.tabletOffline.info(await tabletSession(),next) :
        await idb("readonly", function (st) { return st.getKey(next); });
      if (present || session !== acct || warmPdf || uploading[next]) return;
      var slot = warmPdf = {session:session,id:next,revision:row.updated};
      slot.promise = fetchPdf(next,row,function (message) { slot.notify?.(message); });
      await slot.promise;
      slot.ready = true;
    } catch (_) {
      if (slot && warmPdf === slot) warmPdf = null;
    }
  }
  async function downloadBook(id, row, progress) {
    var slot = warmPdf;
    if (slot && slot.id === id && slot.session === acct && slot.revision === row.updated) {
      warmPdf = null;
      if (!slot.ready) {
        slot.notify = progress;
        progress?.("Downloading PDF…");
      }
      return slot.promise;
    }
    return fetchPdf(id,row,progress);
  }
  async function fetchPdf(id,row,progress) {
    var controller = new AbortController(), timer;
    function reset() {
      clearTimeout(timer);
      timer = setTimeout(function () { controller.abort(); }, 30000);
    }
    try {
      progress?.("Downloading PDF…");
      reset();
      var response = await api("/books/" + id, {cache:"no-store",signal:controller.signal});
      var total = Number(response.headers.get("Content-Length")) || row.size;
      var reader = response.body?.getReader(), blob;
      if (reader) {
        var chunks = [], bytes = 0, last = "";
        for (;;) {
          var part = await reader.read();
          if (part.done) break;
          reset();
          bytes += part.value.byteLength;
          if (bytes > MAX_UPLOAD) { controller.abort(); throw Error("PDF exceeds 100 MB."); }
          chunks.push(part.value);
          var label = total ? Math.min(99,Math.floor(bytes * 100 / total)) + "%" :
            (bytes / 1048576).toFixed(1) + " MB";
          if (label !== last) progress?.("Downloading PDF… " + label);
          last = label;
        }
        blob = new Blob(chunks,{type:"application/pdf"});
      } else blob = await response.blob();
      if (!blob.size || (row.size && row.size !== blob.size)) throw Error("PDF size changed or download incomplete.");
      progress?.("Opening PDF…");
      return blob;
    } catch (error) {
      if (controller.signal.aborted === false) controller.abort();
      var failure = Error(error.name === "AbortError" ? "Download timed out." : error.message);
      failure.download = ![401,403,404].includes(error.status);
      throw failure;
    } finally { clearTimeout(timer); }
  }
  // Private opens must verify enrollment even on cache hits. Start that request
  // alongside local I/O and reuse its revision for the download decision.
  async function readBook(id, editing, nativeReader, progress) {
    var session = acct;
    if (warmPdf && warmPdf.session !== session) warmPdf = null;
    var access = hostedPrivate(id) ? authorizePrivateBook(id) : null;
    var local = tabletMode ? localTabletBook(id) : localWebBook(id);
    var [authorized, cached] = await Promise.all([access, local]);
    if (session !== acct) throw Error("Account changed.");
    var remote = authorized;
    if (!hostedPrivate(id) && signedIn() && navigator.onLine !== false && (!cached.dirty || (editing && !tabletMode))) {
      if (cached.present && !cached.dirty && (!cloudBooks[id] || cloudBooks[id].updated === cached.revision)) {
        // Keep the revision actually opened for optimistic save checks. A
        // background check can flag a newer copy for the next open.
        checkBook(id).catch(function () {});
      } else {
        try { remote = await checkBook(id); }
        catch (error) {
          if (!cached.present || session !== acct || (editing && cached.dirty)) throw error;
          toast("Offline copy · couldn’t check for updates.",5000);
        }
      }
    }
    if (session !== acct) throw Error("Account changed.");
    if (cached.dirty && editing && !tabletMode && signedIn() && (remote || cloudBooks[id]))
      throw Error("Sync your local replacement from Books before editing.");
    if (warmPdf?.id === id && (cached.present || warmPdf.revision !== remote?.updated)) warmPdf = null;
    if (remote && !cached.dirty && (!cached.present || cached.revision !== remote.updated)) {
      var fresh = await downloadBook(id, remote, progress);
      if (session !== acct) throw Error("Account changed.");
      if (tabletMode) {
        // A different device may have saved during a long native download.
        var after = await checkBook(id);
        if (session !== acct || !after || after.updated !== remote.updated)
          throw Error("Account PDF changed during download; reopen to retry.");
        cached.record = await window.tabletOffline.put(cached.owner,id,fresh,after.name || id+".pdf",
          after.updated,"cache",cached.record && cached.record.generation);
      } else {
        await cacheBook(id, fresh, remote.updated);
        cached.blob = fresh;
        cached.revision = remote.updated;
      }
    }
    if (session !== acct) throw Error("Account changed.");
    if (!tabletMode) return {blob:cached.blob,revision:cached.dirty ? 0 : cached.revision || 0,
      name:remote?.name || cloudBooks[id]?.name};
    var record = cached.record;
    if (!record) return {blob:null,revision:0};
    var get = function () { return window.tabletOffline.blob(record); };
    return {blob:nativeReader ? null : await get(),native:record,revision:record.base,name:record.name,loadBlob:get};
  }
  async function localTabletBook(id) {
    var account=acct, owner=await tabletSession(), record=await window.tabletOffline.info(owner,id);
    function sameAccount(){if(acct!==account || owner!==tabletScope) throw new Error("Account changed. Reopen the book.");}
    sameAccount();
    if (!record) {
      var old=await legacyPdf(id,owner);
      if (old) {
        sameAccount();
        record=await cacheBook(id,old.blob,old.revision);
        try { localStorage.setItem(old.marker,"1"); } catch(e) {}
      }
    }
    sameAccount();
    return {owner:owner,record:record,present:!!record,revision:record?.base,
      dirty:!!record && (record.state !== "clean" || !!record.inkJournal)};
  }
  async function webDownloadInfo(id) {
    var owner=tabletScope, row=await localWebBook(id);
    if(!row.present)return null;
    return {id,owner,size:row.blob.size,revision:row.revision,
      state:Number.isSafeInteger(row.revision)&&row.revision>0&&!uploading[id]?"clean":"local"};
  }
  async function removeWebDownload(entry){
    if(entry.owner!==tabletScope||entry.state!=="clean"||uploading[entry.id])throw Error("Protected file");
    await idb("readwrite",function(store){
      var revision=store.get("rev:"+entry.id);
      revision.onsuccess=function(){
        if(entry.owner!==tabletScope||revision.result!==entry.revision||uploading[entry.id]){
          store.transaction.abort();return;
        }
        store.delete(entry.id);store.delete("rev:"+entry.id);
      };
    });
    dropURL(entry.id);
  }
  async function localWebBook(id) {
    var rev;
    var blob = await idb("readonly", function (st) {
      rev = st.get("rev:" + id);
      return st.get(id);
    });
    return {blob:blob,present:!!blob,revision:rev.result,dirty:!!blob && rev.result === "local"};
  }
  async function getBlob(id) { return (await readBook(id, false)).blob; }

  function privateDocument(href) {
    if (!href) return null;
    if(driveCourse){const m=/^https:\/\/private-course\.invalid\/document\/([a-z][a-z0-9-]{0,39})#page=([1-9]\d{0,4})$/.exec(href);const a=m&&driveCourse.manifest.assets.find(x=>x.id===m[1]);return a&&Number(m[2])<=a.pageCount?{id:a.id,page:Number(m[2])}:null;}
    if (!privateOwner) {
      // A book reading can name its chapter's page: original.pdf#page=125.
      var at = /^([^#]+)(?:#page=([1-9]\d{0,4}))?$/.exec(href);
      var paper = at && PLAN.booklist.find(function (book) { return book.unit === "personal-pdf:" + at[1]; });
      return paper ? {id:paper.id,page:Number(at[2] || 1)} : null;
    }
    try {
      var url = new URL(href);
      var match = /^\/courses\/([^/]+)\/books\/([a-z][a-z0-9-]{0,39})$/.exec(url.pathname);
      var page = /^#page=([1-9][0-9]{0,4})$/.exec(url.hash);
      if (url.origin === "https://api.societyofmind.co" && !url.username && !url.password &&
          !url.search && match?.[1] === courseId && (!url.hash || page) && bookInfo(match[2]) && !ownCopy(match[2])) {
        return {id: match[2], page: Number(page?.[1] || 1)};
      }
    } catch (_) {}
    return null;
  }
  function recognizePrivateBook(row) {
    if (!row || !bookInfo(row.book) || !Number.isSafeInteger(row.size) ||
        row.size < 1 || typeof row.name !== "string") return;
    if (!bookMeta[row.book]) {
      bookMeta[row.book] = {name:row.name,size:row.size,pages:{},at:Date.now()};
      try {localStorage.setItem(BKEY,JSON.stringify(bookMeta));} catch (_) {}
    }
  }
  async function authorizePrivateBook(id) {
    if (!hostedPrivate(id)) return;
    var owner = ownerFor(acct);
    if (!signedIn()) throw Error(signInLabel()+" to download and annotate your copy.");
    if (privateOwner && owner !== privateOwner) throw Error("Sign in to the account that opened this course.");
    var remote = await checkBook(id);
    if (!remote || ownerFor(acct) !== owner) throw Error("This PDF is unavailable for your account.");
    recognizePrivateBook(remote);
    return remote;
  }

  // A PDF opened from Books has no lesson of its own: its notebook opens at the
  // first day that uses the book, or at the start of the course.
  function bookNotes(id) {
    if (previewMode) return Promise.resolve(null);
    return Promise.all([import("/c++/study-mode.mjs"),import("/c++/drive-session.mjs")]).then(function(mod){
      var uses=function(d){return (d.refs||[]).some(function(r){return r.b===id;})||(d.concepts||[]).some(function(c){return [c.read].concat((c.readOptions||[]).map(function(o){return o.url;})).some(function(u){return privateDocument(u)?.id===id;});});};
      var d=PLAN.days.find(uses)||PLAN.days[0];if(!d)return null;
      return {context:mod[0].sectionContext(course,PLAN,d,null),loginHref:loginHref,sourceProvider:function(ctx,page){return mod[0].sourceReference(ctx,d.num,{label:bookInfo(id)?.title,page:page});},
        bind:function(){return mod[1].bindStudyDriveHost({owner:function(){return tabletScope===ownerFor(acct)&&tabletScope===ownerFor(parseLocal(AKEY,{}))?tabletScope:"guest";},googleSub:function(){return googleSubject(acct);}});}};
    }).catch(function(){return null;});
  }
  async function openAnnotatedPdf(id, page, refresh, active, progress,noteContext) {
    if(driveCourse){if(active&&!active())return;const mod=await import("/c++/private-course-pdf.mjs");if(active&&!active())return;return mod.openPrivatePdf({manifest:driveCourse.manifest,binding:driveCourse.binding,assetId:id,page:page||1,current:()=>(!active||active())&&ownerFor(acct)===privateOwner});}
    var session = acct;
    function current() {
      if (active && !active()) return false;
      if (acct !== session) throw Error("Account changed. Reopen the PDF.");
      return true;
    }
    if (uploading[id]) throw new Error("Wait for the upload to finish first.");
    var [source, editor, lib, membershipAccess] = await Promise.all([
      readBook(id, !window.tabletReader, tabletMode && !!window.tabletReader, progress),
      import("./annotate.mjs?v=45"),
      window.tabletReader ? null : pdfjs(),
      membershipSession()
    ]);
    if (!current()) return;
    if (!source.blob && !source.native) throw new Error("Add the PDF again from Books.");
    const scope=[tabletScope,courseId,id];
    const ink=await import("./ink-layer.mjs?v=2");
    const request=signedIn() ? (path,opts)=>{
      if(acct!==session || !signedIn()) throw Error("Account changed.");
      return api(path,opts);
    } : null;
    const openInk=(doc,options)=>ink.openLayer(scope,doc,request,options);
    var name = source.name || bookMeta[id].name;
    var study=await (noteContext||bookNotes(id));
    if (!current()) return;
    if (window.tabletReader) {
      await window.tabletReader({id: id, blob: source.blob, page: page, name: name, openInk, pdfjs: pdfjs, editor: editor, stored:source.native, loadBlob:source.loadBlob,study,readOnly:!membershipAccess.writable,authorize:current});
    } else {
      const doc=await ink.digest(source.blob);
      const key=JSON.stringify(scope);
      let initialPage=page;
      if(!initialPage)try{initialPage=JSON.parse(localStorage.getItem("learn-position:"+key))?.page;}catch{}
      initialPage=Number.isSafeInteger(Number(initialPage))&&Number(initialPage)>0&&Number(initialPage)<=1000000?Number(initialPage):1;
      const layer=await openInk(doc,{page:initialPage});
      if (current()) await editor.openReader(lib,source.blob,page,name,{key,layer,initialPage,study,readOnly:!membershipAccess.writable,authorize:current});
    }
    if (session === acct) prefetchNext(id).catch(function () {});
  }

  function inkButton(id, page, refresh) {
    var button = el("button", { "class": "btn ink-launch" }, "Annotate");
    button.onclick = async function () {
      button.disabled = true;
      var label = button.textContent;
      try {
        await openAnnotatedPdf(id,page,refresh,null,function (message) {
          button.textContent = message;
        });
      } catch (error) { toast("Couldn’t open PDF. " + error.message, 6500); }
      finally { button.textContent = label; button.disabled = false; }
    };
    return button;
  }
  function dropURL(id) { if (urls[id]) { URL.revokeObjectURL(urls[id]); delete urls[id]; } }

  var pdfjsP = null;
  function pdfjs() {
    if (!pdfjsP) pdfjsP = import("./vendor/pdfjs/pdf.min.mjs").then(function (m) {
      m.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs", assetBase).href;
      return m;
    });
    return pdfjsP;
  }
  // Read a PDF and find the page of every reference this plan makes to the book.
  function indexBook(id, blob, onProgress) {
    return pdfjs().then(function (lib) {
      return blob.arrayBuffer().then(function (buf) { return lib.getDocument({ data: new Uint8Array(buf) }).promise; });
    }).then(function (pdf) {
      var refs = bookRefs(id), sections = {}, scope=tabletScope, storageKey=BKEY;
      return BookIndex.locate(pdf, refs, onProgress, sections).then(function (found) {
        // Optional device-only index. Don't add headings to synced PDF/progress metadata.
        if(window.learnStudy && Object.keys(sections).length){
          import(tabletMode?"/concept-graph.mjs":"/c++/concept-graph.mjs").then(function (graph) {
            if(scope!==tabletScope)return;
            var terms={};
            Object.keys(sections).forEach(function (key) {
              terms[key]={page:found[key].p,words:graph.sectionTerms(sections[key])};
            });
            localStorage.setItem("learn-map-book:"+storageKey+":"+id,JSON.stringify({size:blob.size,terms:terms}));
          }).catch(function(){});
        }
        var old = (bookMeta[id] && bookMeta[id].pages) || {};
        Object.keys(old).forEach(function (k) { if (old[k].how === "manual" && bookMeta[id].size === blob.size) found[k] = old[k]; });
        return { numPages: pdf.numPages, pages: found };
      });
    });
  }

  // Open a book reference in a new tab (or hand it to the day pane through show).
  function openRef(b, key, show, active, progress, failure) {
    var f = pageOf(b, key);
    if (hostedPrivate(b)) { inkButton(b, driveCourse?Number(String(key).split(":").at(-1)):f?.p || 1).click(); return; }
    if (!bookMeta[b] || !f) { location.hash = "#/books"; return; }
    if (window.tabletReader) { inkButton(b, f.p).click(); return; }
    bookURL(b, progress).then(function (u) {
      if (active && !active()) return;
      if (!u) { location.hash = "#/books"; return; }
      prefetchNext(b).catch(function () {});
      var href = u + "#page=" + f.p;
      if (show) show(href, f); else window.open(href, "_blank", "noopener");
    }).catch(function(e) {
      if (active && !active()) return;
      if (failure) failure(e);
      else toast("Couldn’t open chapter. " + e.message,6500);
    });
  }
  document.addEventListener("click", function (e) {
    var c = e.target.closest && e.target.closest(".bref");
    if (!c || c.closest(".day")) return;
    e.preventDefault();
    openRef(c.getAttribute("data-b"), c.getAttribute("data-key"));
  });

  var foldKey=localCourse?"som-course-v1:"+courseId+":bookfold":"cpp-refresh-bookfold-v1";
  var shutBooks=parseLocal(foldKey,{});
  function saveBookChanges() {
    saveBooks();
    // Indexing can finish after the reader has already opened a lesson.
    if (location.hash === "#/books") render();
  }
  function books(v) {
    var hostedDocs = PLAN.booklist.filter(function (b) { return hostedPrivate(b.id); });
    if (hostedDocs.length || privateOwner) {
      // Provisioned course documents are already on the learner's shelf,
      // including those linked only from Read or Build. Fetch lazily on open.
      toolHeader(v, "books", "Course PDFs", privateOwner ? "Open a PDF to read and annotate your copy." : "Download and annotate your own copy from the original source. Marks sync privately.",
        hostedDocs.length + " course PDFs");
      for (var doc of hostedDocs) {
        var shelfCard = el("section", {"class":"card book"});
        var shelfHead = el("div", {"class":"sec-h"}, "<h3>" + esc(doc.title) + "</h3>");
        shelfHead.prepend(el("span", {"class":"book-spine","aria-hidden":"true"}));
        var shelfRow = el("div", {"class":"row"});
        var shelfOpen = inkButton(doc.id, 1);
        shelfOpen.textContent = "Read & annotate";
        shelfOpen.setAttribute("aria-label", "Read and annotate " + doc.title);
        shelfRow.appendChild(shelfOpen);
        var shelfWhere = el("span", {"class":"where muted"}, personalPaper(doc.id) ? "Original-source download · private annotations" : "Opens online the first time");
        if(driveCourse)shelfWhere.textContent="Your Google Drive · private annotations";
        if (!driveCourse&&!personalPaper(doc.id)) shelfWhere.setAttribute("data-place",doc.id);
        shelfRow.appendChild(shelfWhere);
        if (!driveCourse&&!personalPaper(doc.id) && (cloudBooks[doc.id] || bookMeta[doc.id])) bookPlace(doc.id,shelfWhere,shelfRow);
        shelfCard.append(shelfHead,shelfRow);
        v.appendChild(shelfCard);
      }
      if (!PLAN.booklist.some(function (b) { return !hostedPrivate(b.id) && bookRefs(b.id).length; })) return;
    }
    var available = PLAN.booklist.filter(function (book) { return bookRefs(book.id).length && !hostedPrivate(book.id); });
    var added = available.filter(function (book) { return bookMeta[book.id]; }).length;
    if (privateOwner) v.appendChild(el("div", { "class": "sec-h" }, "<h3>Your copies</h3><small>" + added + " of " + available.length + " added · Learn can’t host these, so add a PDF you have access to</small>"));
    else toolHeader(v, "books", "Books for depth", "Add your PDFs to open the right chapter from each day’s Depth section.", added + " of " + available.length + " books added");
    v.appendChild(el("details", { "class": "guide book-guide" },
      '<summary>How PDF matching and storage work</summary>' +
      '<p>We check bookmarks first, then headings. If a title does not match, check the entry marked “?” and edit its PDF page number. Scans without text need bookmarks or manual page numbers.</p>' +
      '<p>Open a PDF here or from a day’s Depth section to write with a stylus. Save marks keeps your annotations separate from the original PDF and syncs them privately when you are signed in. Export PDF lets you save or share a separate complete or selected-page copy with your marks included.</p>' +
      '<p>PDFs stay in this browser. When you sign in, copies up to 100 MB can sync privately to your account for use on other devices.</p>'));
    available.forEach(function (b) {
      var refs = bookRefs(b.id);
      var m = bookMeta[b.id];
      var card = el("section", { "class": "card book" });
      var head = el("div", { "class": "sec-h" }, "<h3>" + esc(b.title) + "</h3><small>" + refs.length + " references, used on Day" + (function () {
        var ds = []; refs.forEach(function (r) { r.days.forEach(function (x) { if (ds.indexOf(x) < 0) ds.push(x); }); });
        ds.sort(function (a, c) { return a - c; });
        return (ds.length > 1 ? "s " : " ") + ds.join(", ");
      })() + "</small>");
      head.prepend(el("span", { "class": "book-spine", "aria-hidden": "true" }));
      card.appendChild(head);
      var row = el("div", { "class": "row" });
      var file = el("input", { type: "file", accept: "application/pdf,.pdf", hidden: "" });
      var add = el("button", { "class": "btn" + (m ? "" : " primary"), "aria-label": (m ? "Replace PDF for " : "Add your PDF for ") + b.title }, m ? "Replace PDF" : "Add your PDF");
      var status = el("span", { "class": "muted", role: "status" });
      add.addEventListener("click", async function () { if(await membershipWrite())file.click(); });
      file.addEventListener("change", async function () {
        var f = file.files[0]; if (!f) return;
        if(!await membershipWrite()){file.value="";return;}
        var importAccount=acct,scope=tabletScope;
        add.disabled = true; status.textContent = "Reading " + f.name + "...";
        cacheBook(b.id, f, "local").then(function () {
          dropURL(b.id);
          return indexBook(b.id, f, function (p, n) { status.textContent = "Finding pages: " + p + " of " + n + "..."; });
        }).then(function (r) {
          if(scope!==tabletScope || (tabletMode && acct!==importAccount)) throw new Error("Account changed while indexing. Reopen your book.");
          bookMeta[b.id] = { name: f.name, size: f.size, numPages: r.numPages, pages: r.pages, at: new Date().toISOString() };
          saveBookChanges();
          if (signedIn()) uploadBook(b.id, f);
        }).catch(function (err) {
          add.disabled = false;
          status.textContent = "Couldn't read that PDF (" + (err && err.message ? err.message : err) + "). Is it password protected?";
        });
      });
      row.appendChild(add); row.appendChild(file);
      if (m) {
        var again = el("button", { "class": "btn" }, "Find pages again");
        again.addEventListener("click", function () {
          var scope=tabletScope;
          again.disabled = true; status.textContent = "Finding pages...";
          getBlob(b.id).then(function (blob) {
            if (!blob) throw new Error("the PDF is no longer stored in this browser; add it again");
            return indexBook(b.id, blob, function (p, n) { status.textContent = "Finding pages: " + p + " of " + n + "..."; });
          }).then(function (r) { if(scope!==tabletScope)throw new Error("Account changed.");bookMeta[b.id].pages = r.pages; bookMeta[b.id].numPages = r.numPages; saveBookChanges(); })
            .catch(function (err) { again.disabled = false; status.textContent = "Couldn't read it: " + (err && err.message ? err.message : err); });
        });
        var rm = el("button", { "class": "btn danger" }, "Remove");
        rm.addEventListener("click", function () {
          if (!confirm("Remove your copy of " + b.title + (signedIn() && cloudBooks[b.id] ? " from this browser and your account?" : " from this browser?"))) return;
          if(tabletMode) {
            (async function(){
              var owner=await tabletSession(), entry=await window.tabletOffline.info(owner,b.id);
              if(entry && ["pending","auth","conflict"].indexOf(entry.state)>=0) throw new Error("Resolve or download the unsynced PDF before removing it.");
              // Do not queue a destructive delete; require the live account operation to succeed.
              if(signedIn()) { var remote=await remoteBook(b.id); if(remote) await api("/books/"+b.id,{method:"DELETE"}); delete cloudBooks[b.id]; }
              if(entry) await window.tabletOffline.discard(entry);
              try{if(!localCourse)localStorage.setItem("cpp-tablet-v1-migrated:"+owner+":"+b.id,"1");}catch(e){}
              dropURL(b.id);delete bookMeta[b.id];try{localStorage.removeItem("learn-map-book:"+BKEY+":"+b.id)}catch(_){}saveBookChanges();
            })().catch(function(e){toast("Couldn't remove PDF: "+e.message,6000)});
            return;
          }
          idb("readwrite", function (st) { st.delete("rev:" + b.id); return st.delete(b.id); }).then(function () {
            dropURL(b.id); delete bookMeta[b.id];try{localStorage.removeItem("learn-map-book:"+BKEY+":"+b.id)}catch(_){} saveBookChanges();
            if (signedIn() && cloudBooks[b.id]) cloudDeleteBook(b.id);
          });
        });
        var read = inkButton(b.id, window.tabletReader || window.learnStudy ? 0 : 1);
        if (window.tabletReader) read.textContent = "Read & annotate";
        row.appendChild(read); row.appendChild(again); row.appendChild(rm);
        var nf = refs.filter(function (r) { return m.pages[r.key]; }).length;
        var nb = refs.filter(function (r) { return m.pages[r.key] && m.pages[r.key].how === "bookmark"; }).length;
        var nq = refs.filter(function (r) { return m.pages[r.key] && !m.pages[r.key].ok; }).length;
        status.textContent = m.name + " · " + m.numPages + (m.numPages === 1 ? " page" : " pages") + " · found " + nf + " of " + refs.length + " (" + nb + " from bookmarks)" + (nq ? " · " + nq + " to check" : "");
      }
      row.appendChild(status);
      if (m) {
        var where = el("span", { "class": "where muted" });
        row.appendChild(where);
        bookPlace(b.id, where, row);
      }
      card.appendChild(row);
      if (m) {
        var t = el("table", { "class": "refs" });
        t.innerHTML = "<thead><tr><th>Reference</th><th>Expected heading</th><th>Days</th><th>PDF page</th><th>Found by</th><th></th></tr></thead>";
        var tb = el("tbody");
        refs.forEach(function (r) {
          var f = m.pages[r.key], tr = el("tr", { "class": f ? (f.ok ? "" : "check") : "miss" });
          tr.appendChild(el("td", null, esc(r.l)));
          tr.appendChild(el("td", null, esc(r.t || "") + (f && f.title && f.how !== "manual" ? '<div class="muted">Found: ' + esc(f.title) + "</div>" : "")));
          tr.appendChild(el("td", null, r.days.join(", ")));
          var td = el("td");
          var inp = el("input", { type: "number", min: "1", max: String(m.numPages || 9999), value: f ? String(f.p) : "", "aria-label": "PDF page for " + r.l });
          inp.addEventListener("change", function () {
            var p = parseInt(inp.value, 10);
            if (p >= 1 && p <= (m.numPages || 9999)) m.pages[r.key] = { p: p, how: "manual", ok: true };
            else delete m.pages[r.key];
            saveBookChanges();
          });
          td.appendChild(inp);
          if (f && f.label) td.appendChild(el("span", { "class": "muted" }, " printed p. " + esc(f.label)));
          tr.appendChild(td);
          tr.appendChild(el("td", null, f ? ({ bookmark: "Bookmark", text: "Heading", manual: "You" }[f.how] || f.how) + (f.ok ? "" : " · check") : "Not found"));
          var o = el("td");
          if (f) {
            var ob = el("button", { "class": "btn" }, "Open");
            ob.addEventListener("click", function () { openRef(b.id, r.key); });
            o.appendChild(ob);
          }
          tr.appendChild(o);
          Array.from(tr.cells).forEach(function (cell, i) {
            cell.setAttribute("data-label", t.tHead.rows[0].cells[i].textContent);
          });
          tb.appendChild(tr);
        });
        t.appendChild(tb);
        var wrap = el("div", { "class": "tablewrap" }); wrap.appendChild(t);
        card.appendChild(wrap);
        // The page list folds away: a click on the top of the card (not its buttons) opens or closes it.
        card.classList.add("fold");
        if (shutBooks[b.id]) card.classList.add("shut");
        head.appendChild(el("span", { "class": "fold-ic", "aria-hidden": "true" }, "▾"));
        head.setAttribute("title", "Show or hide the pages found");
        head.setAttribute("role", "button");
        head.tabIndex = 0;
        head.setAttribute("aria-expanded", String(!shutBooks[b.id]));
        head.onkeydown = function (e) {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); head.click(); }
        };
        var flip = function (e) {
          if (e.target.closest("button, input, a, label, select, textarea")) return;
          var shut = card.classList.toggle("shut");
          head.setAttribute("aria-expanded", String(!shut));
          if (shut) shutBooks[b.id] = 1; else delete shutBooks[b.id];
          try { localStorage.setItem(foldKey, JSON.stringify(shutBooks)); } catch (x) {}
        };
        head.addEventListener("click", flip);
        row.addEventListener("click", flip);
      }
      v.appendChild(card);
    });
    v.appendChild(el("h2", null, "What each book is for"));
    v.appendChild(el("div", { "class": "card" }, tableHTML(PLAN.books)));
    v.appendChild(el("p", { "class": "muted" }, PLAN.notes));
  }

  function settings(v) {
    var completed = PLAN.days.filter(function (d) { return dayPct(d) === 100; }).length;
    var all = PLAN.days.flatMap(ids);
    var checked = all.filter(function (id) { return state.checks[id]; }).length;
    toolHeader(v, "settings", "Your progress", signedIn() ? "Your study data syncs across signed-in devices." : "Your progress is saved in this browser.",
      completed + " of " + PLAN.days.length + " days complete · " + checked + " of " + all.length + " items");
    var panels = el("div", { "class": "settings-grid" });
    v.appendChild(panels);
    panels.appendChild(accountCard());
    panels.appendChild(createCourseCard());
    const help=el("section",{"class":"card"});help.appendChild(el("div",{"class":"sec-h"},"<h3>Help</h3><small>Explore the learning tools at your own pace.</small>"));
    help.appendChild(el("button",{"class":"btn","type":"button","data-som-tour-replay":""},"Quick tour"));panels.appendChild(help);
    if (window.tabletUpdates) panels.appendChild(window.tabletUpdates.card());
  }

  // ---------- Society of Mind membership ----------
  const membershipModule=()=>import("/c++/membership-learn.mjs");
  const membershipSignIn=()=>{location.href=loginHref();};
  const membershipWrite=async()=>{if(updateRequired())return false;try{return previewMode||await (await membershipModule()).checkLearnWorkspace(membershipSignIn);}catch{toast("Membership status unavailable. Try again later.");return false;}};
  const membershipSession=async()=>{if(updateRequired())return {writable:false};try{return previewMode?{writable:true}:await (await membershipModule()).beginLearnWorkspace();}catch{return {writable:false};}};
  function appendMembership(card){if(previewMode)return;membershipModule().then(m=>{if(card.isConnected)card.append(m.learnMembershipPanel(membershipSignIn));}).catch(()=>{});}
  // ---------- account: sign-in, synced progress, books kept in your account ----------
  var API = "https://api.societyofmind.co";
  var redrawAfterViewer = false;
  var MAX_UPLOAD = 100 * 1024 * 1024;
  // One shared identity; new courses keep revision and pending-edit metadata
  // in their own owner namespace. Do not change legacy C++ storage contracts.
  var progressSyncFields=["dirty","first","guestImport","synced","at"];
  function syncKey(owner){return "som-course-v1:"+courseId+":sync:"+owner;}
  function hydrateCourseAccount(identity) {
    if(!localCourse)return identity;
    var owner=ownerFor(identity);
    if(owner==="guest")return {};
    var result={user:identity.user};
    if(identity.cookie===true)result.cookie=true;
    if(identity.token)result.token=identity.token;
    var metadata=parseLocal(syncKey(owner),{});
    progressSyncFields.forEach(function(k){if(metadata&&Object.hasOwn(metadata,k))result[k]=metadata[k];});
    return result;
  }
  var acct=hydrateCourseAccount(parseLocal(AKEY,{})||{});
  var cloudBooks = {}, syncing = false, syncAccount = null, pushTimer = null, pushInFlight = null, pushAccount = null, dirtyVersion = 0, lastPull = 0, acctMsg = "", uploading = {};
  function signedIn() { return !!((webSessionReady||driveCourse?.offlineIdentity&&navigator.onLine===false)&&acct&&ownerFor(acct)!=="guest"); }
  function saveAcct(replaceIdentity) {
    try {
      // A stale sync from a different tab cannot replace a newer identity.
      if (!replaceIdentity && ownerFor(parseLocal(AKEY,{}))!==ownerFor(acct)) return;
      if(!localCourse){localStorage.setItem(AKEY,JSON.stringify(acct));return;}
      var owner=ownerFor(acct);
      if(owner!=="guest"){
        var metadata={};
        progressSyncFields.forEach(function(k){if(Object.hasOwn(acct,k))metadata[k]=acct[k];});
        localStorage.setItem(syncKey(owner),JSON.stringify(metadata));
      }
      if(!replaceIdentity)return;
      if(owner==="guest"){localStorage.setItem(AKEY,"{}");return;}
      var shared=parseLocal(AKEY,{})||{};
      var result=ownerFor(shared)===owner?Object.assign({},shared):{};
      result.user=acct.user;
      if(acct.token)result.token=acct.token;else delete result.token;
      if(acct.cookie===true)result.cookie=true;else delete result.cookie;
      localStorage.setItem(AKEY,JSON.stringify(result));
    } catch (e) {}
  }
  function courseAPI(path) {
    return localCourse&&/^\/(?:state|books)(?:[?\/]|$)/.test(path) ?
      "/courses/"+encodeURIComponent(courseId)+path : path;
  }
  function api(path, opts) {
    if(driveCourse&&/^\/(?:courses|state|books|quiz-packs)(?:[?\/]|$)/.test(path))return Promise.reject(Error("Private course data stays in Google Drive."));
    opts = opts || {};
    if(updateRequired()&&!["GET","HEAD"].includes(String(opts.method||"GET").toUpperCase()))return Promise.reject(Error("Update required before synchronizing new changes."));
    var h = opts.headers || {}, requestAccount=acct;
    if (canonicalWeb && !webSessionReady) return Promise.reject(new Error("Waiting for browser sign-in."));
    if (canonicalWeb && webSession.hasCookie(acct)) {
      opts.credentials = "include";
      h["X-Learn-Account"] = String(acct.user.id);
    } else if (acct.token) h.Authorization = "Bearer " + acct.token;
    opts.headers = h;
    return fetch(API + courseAPI(path), opts).then(function (r) {
      if(acct!==requestAccount) throw new Error("Account changed");
      if (r.status === 401 && signedIn() && acct===requestAccount) { dropAccount("You were signed out. Sign in again to keep syncing."); throw new Error("signed out"); }
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (b) { var e=new Error(b.error||("error "+r.status));e.status=r.status;throw e; });
      return r;
    });
  }
  // A durable annotation upload can outlive the editor, course, or process.
  // Recover only this signed-in account's pending rows; no PDF is opened and
  // every document uses its own course endpoint, not the current route.
  var inkResumeTimer=null, inkResumeJob=null, inkResumeAccount=null;
  function resumeInkPending(){
    if(updateRequired()||driveCourse)return;
    clearTimeout(inkResumeTimer);
    const session=acct,owner=ownerFor(session);
    if(previewMode||!signedIn()||navigator.onLine===false||owner==="guest")return;
    if(inkResumeJob&&inkResumeAccount===session)return;
    inkResumeTimer=setTimeout(()=>{
      const current=()=>acct===session&&signedIn()&&ownerFor(acct)===owner&&
        ownerFor(parseLocal(AKEY,{}))===owner;
      if(!current())return;
      if(inkResumeJob&&inkResumeAccount===session)return;
      inkResumeAccount=session;
      const job=import("./ink-layer.mjs?v=2").then(ink=>{
        if(!current())return;
        return ink.resumeAccountPending(owner,scope=>{
          if(scope[0]!==owner||!current())throw Error("Account changed.");
          const prefix="/courses/"+encodeURIComponent(scope[1]);
          return (path,opts)=>{
            if(!current())throw Error("Account changed.");
            // Explicit scoped route prevents courseAPI() prefixing a second
            // time; /courses/cpp is the legacy namespace alias.
            return api(prefix+path,opts);
          };
        });
      }).catch(()=>{}).finally(()=>{
        if(inkResumeJob===job){inkResumeJob=null;inkResumeAccount=null;}
      });
      inkResumeJob=job;
    },150);
  }
  function dropAccount(msg) {
    clearTimeout(inkResumeTimer);
    switchTabletScope({}); if (tabletMode) { window.tabletOffline.session({}).catch(function(){}); }
    clearTimeout(pushTimer); syncing=false; syncAccount=null; pushInFlight=null; pushAccount=null; dirtyVersion++;
    acct = {}; cloudBooks = {}; saveAcct(true); acctMsg = msg || ""; paintAcct();
    // Signing out removes the saved private course list (see private-course-client.mjs).
    try { localStorage.removeItem("learn-private-courses-v1"); } catch (e) {}
    if(!document.querySelector(".ink-reader"))render();
  }
  function bundle() { return { progress: state, books: bookMeta }; }
  function writeLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(BKEY, JSON.stringify(bookMeta)); } catch (e) {}
  }
  function cloudDirty() {
    if(updateRequired()){clearTimeout(pushTimer);if(signedIn()){acct.dirty=true;saveAcct();}return;}
    if(driveCourse){try{driveProgress?.capture(state);}catch(e){toast(e.message,6500);}clearTimeout(pushTimer);pushTimer=setTimeout(push,1000);return;}
    if (!signedIn()) {
      if (canonicalWeb && !webSessionReady && ownerFor(acct)!=="guest") { acct.dirty = true; saveAcct(); }
      return;
    }
    dirtyVersion++; acct.dirty = true; saveAcct();
    if(tabletMode) stageTabletProgress();
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, 2000);
  }
  var tabletProgressTail=Promise.resolve(),baseCache=null,baseScope=null;
  function baseKey(){return localCourse?"som-course-v1:"+courseId+":baseline:"+tabletScope:"cpp-progress-base-v2:"+tabletScope;}
  function snapshot(){return JSON.parse(JSON.stringify(bundle()));}
  function normalized(data){return {progress:fix((data&&data.progress)||{}),books:(data&&data.books)||{}};}
  function modernCheck(k){return /^concept-\d+-\d+$|^dv2-\d+-/.test(k);}
  function protectLegacyHead(raw,head,submitted,known){
    var checks=raw&&raw.progress&&raw.progress.checks||{};
    if(checks["course-schema-v2"])return false;
    var source=Object.assign({},known&&known.data&&known.data.progress&&known.data.progress.checks||{},submitted.progress.checks);
    var changed=false;
    Object.keys(source).forEach(function(k){
      if(modernCheck(k)&&!Object.prototype.hasOwnProperty.call(checks,k)){head.progress.checks[k]=source[k];changed=true;}
    });
    return changed;
  }
  function baseline(){
    if(baseScope===tabletScope)return baseCache;
    baseScope=tabletScope;
    var item=parseLocal(baseKey(),null);
    if(item&&Number.isSafeInteger(item.revision)&&item.revision>=0&&item.data)return baseCache=item;
    // Upgrade the Android baseline only if its old revision is still known.
    if(!localCourse&&tabletMode&&ownerFor(acct)===tabletScope&&Number.isSafeInteger(acct.synced)&&acct.synced>0&&!item){
      var legacy=parseLocal("cpp-tablet-base-v1:"+tabletScope,null);
      if(legacy&&legacy.progress)return baseCache={revision:acct.synced,data:normalized(legacy)};
    }
    return baseCache=null;
  }
  function rememberBase(revision,data){baseScope=tabletScope;baseCache={revision:revision,data:data};try{localStorage.setItem(baseKey(),JSON.stringify({revision:revision,data:data}));}catch(e){}}
  function stageTabletProgress(){
    if(driveCourse||!tabletMode||!signedIn()||acct.guestImport)return Promise.resolve();
    var session=acct,payload=snapshot(),known=baseline(),base=known?known.revision:(Number(acct.synced)||0);
    var task=tabletProgressTail.catch(function(){}).then(async function(){
      if(acct!==session)return;
      var owner=await tabletSession();
      if(acct!==session||owner==="guest")return;
      await window.tabletOffline.progress(owner,base,payload,known?known.data:undefined);
    });
    tabletProgressTail=task.catch(function(){});
    return task.catch(function(e){if(acct===session){acctMsg="Background queue: "+e.message;syncNote();}});
  }
  function progressSync(){
    if(updateRequired())return Promise.resolve();
    if(driveCourse){if(!signedIn()||driveSyncJob)return driveSyncJob||Promise.resolve();
      driveSyncJob=(async()=>{const {createPrivateProgress}=await import("/c++/private-course-progress.mjs");if(ownerFor(acct)!==privateOwner)return;driveProgress ||= createPrivateProgress({manifest:driveCourse.manifest,binding:driveCourse.binding,readCurrent:()=>state,apply:next=>{if(ownerFor(acct)!==privateOwner)return;state=fix(next);writeLocal();redraw();}});if(navigator.onLine===false){driveProgress.capture(state);acctMsg="Private progress saved on this device. Sync when online.";return;}await driveProgress.sync();acctMsg="Private progress synced to Drive.";} )().catch(e=>{if(e.status===404){toast("This private course was removed from Learn.");location.replace("/");return;}acctMsg="Private progress saved on this device. "+e.message;syncNote();}).finally(()=>driveSyncJob=null);return driveSyncJob;
    }
    if(!signedIn())return Promise.resolve();
    if(pushInFlight&&pushAccount===acct)return pushInFlight;
    clearTimeout(pushTimer);
    var session=acct,scope=tabletScope;
    syncing=true;syncAccount=session;pushAccount=session;lastPull=Date.now();syncNote();
    pushInFlight=(async function(){
      var owner=scope;
      if(tabletMode)owner=await tabletSession();
      if(acct!==session||owner!==scope)return;
      var lib=await import("./progress-sync.mjs?v=1");
      if(acct!==session)return;
      // Book-list failure must not prevent study-progress synchronization.
      api("/books").then(function(r){return r.json();}).then(function(b){
        if(acct!==session)return;cloudBooks={};(b.books||[]).forEach(function(x){cloudBooks[x.book]=x;});bookPlaceAll();
      }).catch(function(){});
      for(var attempt=0;attempt<4;attempt++){
        var remote=await(await api("/state",{cache:"no-store"})).json();
        if(acct!==session)return;
        if(localCourse&&remote.conditional!==true)throw new Error("Course sync is not ready.");
        if(!Number.isSafeInteger(remote.updated)||remote.updated<0)throw new Error("Invalid server revision");
        var head=normalized(remote.data),known=baseline(),submitted=snapshot();
        var protectedLegacy=!localCourse&&protectLegacyHead(remote.data,head,submitted,known);
        // Unknown pre-upgrade baseline: adopt clean remote, otherwise retain local
        // entries and merge additional remote entries without inventing deletions.
        var payload=!remote.data?submitted:session.guestImport?lib.mergeOfflineProgress(normalized(null),head,submitted):known?lib.mergeOfflineProgress(known.data,submitted,head):
          (session.dirty?lib.mergeOfflineProgress(normalized(null),submitted,head):head);
        payload=normalized(payload);
        var revision=remote.updated;
        if(!lib.equalProgress(payload,head)||!remote.data||protectedLegacy){
          try {
            var path="/state"+(remote.conditional===true?"?base="+encodeURIComponent(revision):"");
            var saved=await(await api(path,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({data:payload})})).json();
            if(!Number.isSafeInteger(saved.updated)||(remote.conditional===true?saved.updated<=revision:saved.updated<revision))throw new Error("Invalid saved revision");
            revision=saved.updated;
          } catch(e){if(e.status===409&&remote.conditional===true)continue;throw e;}
        }
        if(acct!==session)return;
        // Preserve edits made during PUT while retaining newly adopted remote fields.
        var applied=normalized(lib.mergeOfflineProgress(submitted,snapshot(),payload));
        state=applied.progress;bookMeta=applied.books;
        writeLocal();rememberBase(revision,payload);
        acct.synced=revision;acct.at=Date.now();acct.dirty=!lib.equalProgress(applied,payload);acct.first=false;acct.guestImport=false;
        saveAcct();acctMsg="";
        if(tabletMode){
          var ack=tabletProgressTail.catch(function(){}).then(function(){if(acct===session)return window.tabletOffline.progressAck(owner,revision,payload,submitted);});
          tabletProgressTail=ack.catch(function(){});
          await tabletProgressTail;
          if(acct!==session)return;
          if(acct.dirty)stageTabletProgress();
          window.tabletOffline.retry().catch(function(){});
        }
        if(acct.dirty){clearTimeout(pushTimer);pushTimer=setTimeout(pull,1000);}
        return;
      }
      throw new Error("Concurrent changes; retrying");
    })().catch(function(e){
      if(acct===session){acctMsg="Progress sync will retry: "+e.message;saveAcct();if(tabletMode&&acct.dirty)stageTabletProgress();}
    }).finally(function(){
      if(pushAccount===session){pushInFlight=null;pushAccount=null;}
      if(syncAccount===session){syncing=false;syncAccount=null;syncNote();redraw();}
    });
    return pushInFlight;
  }
  function push(){return progressSync();}
  function pull(){return progressSync();}
  // A redraw would close the lesson someone has just opened. It waits until
  // they close it; ticks and notes read the current state meanwhile.
  function keepViewer(){if(!document.body.classList.contains("viewing"))return false;redrawAfterViewer=true;return true;}
  function redraw() {
    if (keepViewer()) return;
    // An authorized PDF is still opening before the native reader exists.
    // Replacing its day pane during progress sync would cancel that open.
    if (document.querySelector(".ink-reader, .quiz-flow, .day.open [data-opening-course-pdf]") || (window.learnStudy && document.querySelector(".day.open"))) return;
    // Leave a page alone while someone is typing in it.
    var a = document.activeElement;
    if (a && (a.tagName === "TEXTAREA" || a.tagName === "INPUT")) return;
    render();
  }
  async function putBook(id, blob, base) {
    if(updateRequired())throw Error("Update required before syncing PDF copies.");
    var scope=tabletScope;
    var path = "/books/" + id + (base == null ? "" : "?base=" + base);
    var response = await api(path, { method: "PUT", headers: {
      "Content-Type": "application/pdf", "X-Book-Name": encodeURIComponent(blob.name || bookMeta[id].name)
    }, body: blob });
    var saved = await response.json();
    if(scope!==tabletScope)throw new Error("Account changed.");
    cloudBooks[id] = saved;
    return saved;
  }
  function uploadBook(id, blob) {
    var scope=tabletScope;
    if (!signedIn() || blob.size > MAX_UPLOAD) return Promise.resolve();
    if(tabletMode) return tabletSession().then(function(owner){return window.tabletOffline.info(owner,id)}).then(function(entry){
      if(!entry) throw new Error("PDF not stored on this tablet");
      if(entry.state==="pending") return window.tabletOffline.retry();
      if(entry.state==="conflict") throw new Error("Resolve the conflict from Books before uploading.");
      return window.tabletOffline.queue(entry,entry.base);
    }).then(bookPlaceAll).catch(function(e){toast("Couldn't queue PDF: "+e.message,5000)});
    uploading[id] = true; bookPlaceAll();
    return putBook(id, blob)
      .then(function (b) { if(scope!==tabletScope)throw new Error("Account changed.");return cacheBook(id, blob, b.updated); })
      .catch(function (e) { toast("Couldn't save " + bookInfo(id).title + " to your account: " + e.message, 6000); })
      .then(function () { delete uploading[id]; bookPlaceAll(); });
  }
  function uploadLocalBooks() {
    return idb("readonly", function (st) { return st.getAllKeys(); }).then(function (keys) {
      var todo = (keys || []).filter(function (id) { return bookMeta[id] && !cloudBooks[id]; });
      return todo.reduce(function (p, id) {
        return p.then(function () { return idb("readonly", function (st) { return st.get(id); }); })
          .then(function (blob) { return blob ? uploadBook(id, blob) : null; });
      }, Promise.resolve());
    }).catch(function () {});
  }
  function cloudGetBook(id) { return api("/books/" + id, { cache: "no-store" }).then(function (r) { return r.blob(); }); }
  function cloudDeleteBook(id) {
    return api("/books/" + id, { method: "DELETE" }).then(function () { delete cloudBooks[id]; })
      .catch(function (e) { toast("Couldn't remove it from your account: " + e.message, 6000); });
  }
  // Says on the Books page whether a PDF is in this browser, your account, or both.
  function bookPlace(id, span, row) {
    span.setAttribute("data-place", id);
    if(tabletMode) {
      tabletSession().then(function(owner){return window.tabletOffline.info(owner,id)}).then(function(entry){
        var signature=(entry?entry.generation+":"+entry.base+":"+entry.state+":"+Boolean(entry.syncing):"none")+":"+Boolean(cloudBooks[id]);
        if(span.dataset.signature===signature)return; span.dataset.signature=signature;
        var old=row&&row.querySelector(".tocloud"); if(old) old.remove();
        var actions=row&&row.querySelector(".offline-actions"); if(actions) actions.remove();
        if(!entry){span.textContent=cloudBooks[id]?" · In your account. Opens online the first time.":" · Not cached on this tablet.";return;}
        var states={clean:"Saved on this tablet · In your account",pending:entry.syncing?"Saved on this tablet · Uploading to your account…":"Saved on this tablet · Sync queued",conflict:"Saved locally · Account has a newer PDF",auth:"Saved locally · Sign in again to sync",local:"Saved on this tablet only"};
        span.textContent=" · "+(states[entry.state]||"Saved locally");
        if(!row||!signedIn()||entry.size>MAX_UPLOAD||entry.state==="clean") return;
        var section=el("div",{"class":"offline-actions row"});
        function button(label,fn){
          var b=el("button",{"class":"btn",type:"button"},label);
          b.onclick=async function(){ b.disabled=true; try{await fn();bookPlaceAll();}catch(e){toast(e.message,6000);}finally{b.disabled=false;} };
          section.appendChild(b);
        }
        if(entry.state==="conflict" || (entry.state==="local" && cloudBooks[id])) {
          button("Replace account PDF",async function(){
            if(!confirm("Replace the current account PDF with your local annotated copy? This overwrites the cloud version."))return;
            var remote=await remoteBook(id);
            await window.tabletOffline.queue(entry,remote?remote.updated:0);
          });
          button("Use account copy",async function(){
            if(!confirm("Discard the unsynced local PDF and retrieve the account copy? Download your edits first if you need them."))return;
            var remote=await remoteBook(id);if(!remote)throw new Error("No account PDF exists.");
            var fresh=await cloudGetBook(id);
            await window.tabletOffline.put(entry.owner,id,fresh,remote.name||entry.name,remote.updated,"replaceCloud",entry.generation);
          });
        } else if(entry.state==="pending" && !entry.syncing) button("Retry sync",function(){return window.tabletOffline.retry()});
        else if(entry.state==="local") button("Save to account",function(){return window.tabletOffline.queue(entry,entry.base)});
        else if(entry.state==="auth") button("Sign in again",function(){location.hash="#/settings";return pull()});
        if(section.childNodes.length)row.insertBefore(section,span);
      }).catch(function(e){span.textContent=" · "+e.message;});
      return;
    }
    var revision;
    idb("readonly", function (st) {
      revision = st.get("rev:" + id);
      return st.getKey(id);
    }).then(function (k) {
      var here = k !== undefined, there = !!cloudBooks[id] && revision.result !== "local", m = bookMeta[id];
      var txt;
      if (uploading[id]) txt = "Saving to your account...";
      else if (!signedIn()) txt = here ? "" : "Not in this browser yet. Add it again here.";
      else if (here && there) txt = "In this browser and your account";
      else if (there) txt = "In your account. It comes to this browser the first time you open it.";
      else if (here && m && m.size > MAX_UPLOAD) txt = "Over 100 MB, so it stays in this browser only";
      else if (here) txt = "In this browser only";
      else txt = "Not in this browser or your account. Add it again.";
      span.textContent = txt ? " · " + txt : "";
      var old = row && row.querySelector(".tocloud"); if (old) old.remove();
      if (row && signedIn() && here && !there && !uploading[id] && !(m && m.size > MAX_UPLOAD)) {
        var up = el("button", { "class": "btn tocloud" }, "Save to account");
        up.addEventListener("click", function () {
          if (cloudBooks[id] && !confirm("Replace the PDF in your account with this local copy?")) return;
          idb("readonly", function (st) { return st.get(id); }).then(function (blob) { if (blob) uploadBook(id, blob); });
        });
        row.insertBefore(up, span);
      }
    }).catch(function () {});
  }
  function bookPlaceAll() {
    [].forEach.call(document.querySelectorAll("[data-place]"), function (s) { bookPlace(s.getAttribute("data-place"), s, s.parentNode); });
  }
  var toastEl = null, toastT = null;
  function toast(msg, ms) {
    if (!toastEl) { toastEl = el("div", { "class": "toast", role: "status", "aria-live": "polite" }); document.body.appendChild(toastEl); }
    clearTimeout(toastT);
    toastEl.textContent = msg; toastEl.classList.toggle("show", !!msg);
    if (msg && ms) toastT = setTimeout(function () { toast(""); }, ms);
  }
  function syncNote(){
    var n=document.getElementById("syncnote");
    if(!n)return;
    if(driveCourse){n.textContent=acctMsg||"Private progress syncs to your Google Drive. Connect Drive to synchronize.";return;}
    var session=acct;
    function show(info){
      if(acct!==session||!n.isConnected)return;
      var when=Math.max(acct.at||0,(info&&info.lastSync)||0);
      var status=syncing?"Syncing":acct.dirty?"Changes waiting":acct.at?"Up to date":"Not yet synced";
      if(info&&["pending","syncing","conflict","foreground","auth"].includes(info.state)){
        status={pending:"Background changes queued",syncing:"Background sync in progress",conflict:"Progress conflict; open and Sync now",foreground:"Waiting for foreground sync",auth:"Sign in again to sync"}[info.state];
      }
      n.textContent="Study progress: "+status+(when?" · Last sync "+new Date(when).toLocaleString():" · Not yet synced");
    }
    show(null);
    if(tabletMode&&signedIn()&&window.tabletOffline.progressInfo)window.tabletOffline.progressInfo(tabletScope).then(show).catch(function(){});
  }
  // One Google sign-in covers Learn and its notebooks (limited Drive access).
  function loginHref() {
    const target=location.origin+location.pathname+(tabletMode?location.search:"");
    return API+"/login?return="+encodeURIComponent(target);
  }
  // Come back to the same day, and the open notebook, after signing in.
  const AFTER_LOGIN="learn-after-login";
  function rememberPlace(){try{sessionStorage.setItem(AFTER_LOGIN,JSON.stringify({path:location.pathname+location.search,hash:location.hash,at:Date.now()}));}catch{}}
  function takePlace(){try{const v=JSON.parse(sessionStorage.getItem(AFTER_LOGIN)||"null");sessionStorage.removeItem(AFTER_LOGIN);return v&&Date.now()-v.at<15*60000&&typeof v.hash==="string"&&/^#\/[\w\/?=&.,:%-]*$/.test(v.hash)?v:null;}catch{return null;}}
  document.addEventListener("click",e=>{const a=e.target.closest?.("a[href]");if(a&&a.href.startsWith(API+"/login?")&&!sessionStorage.getItem(AFTER_LOGIN))rememberPlace();},true);
  // The header button: Sign in when signed out, your account name and picture when signed in.
  function paintAcct() {
    var b = document.getElementById("acct-btn");
    if (!b) return;
    b.innerHTML = "";
    if (signedIn()) {
      var u = acct.user || {};
      if (u.avatar && /^https:\/\//.test(u.avatar)) b.appendChild(el("img", { src: u.avatar, alt: "", width: "22", height: "22" }));
      b.appendChild(el("span", null, esc(u.login || "Account")));
      b.setAttribute("href", "#/settings");
      b.removeAttribute("aria-label");
      b.setAttribute("title", "Signed in. Open your progress and account.");
      b.classList.add("in");
    } else {
      b.appendChild(el("span", null, "Sign in"));
      b.setAttribute("href", (window.__somIOSNative===true||storeAuthConfig.appleWebEnabled)?"#/settings":loginHref());
      b.setAttribute("aria-label",signInLabel());
      b.setAttribute("title", signInLabel()+" to keep your progress, books and notebooks in your account");
      b.classList.remove("in");
    }
  }
  function providerSignInButton(provider,href){
    const name=provider==="apple"?"Apple":"Google",ios=provider==="google"&&window.__somIOSNative===true,base=provider==="apple"?"apple-signin":ios?"google-signin-ios":"google-signin";
    const b=el(href?"a":"button",{"class":"btn provider-signin","aria-label":"Sign in with "+name,...(href?{href}:{type:"button"})});
    const picture=document.createElement("picture"),source=document.createElement("source"),img=document.createElement("img");
    source.media="(prefers-color-scheme: dark)";source.srcset="/c++/vendor/"+base+(provider==="apple"?"-white":"-dark")+".png";
    img.src="/c++/vendor/"+base+".png";img.alt="Sign in with "+name;img.width=ios?188:198;img.height=44;picture.append(source,img);b.append(picture);return b;
  }
  // Create a course (import an AI-designed course ZIP into the learner's own
  // Drive) sits with the account. Hidden where the importer is unavailable.
  function createCourseCard() {
    var c = el("section", { "class": "card create-course", "aria-label": "Create a course" },
      '<div class="sec-h"><h3>Create a course</h3><small>Import an AI-designed course ZIP into your own Drive.</small></div>');
    if (previewMode) { c.hidden = true; return c; }
    if (!document.querySelector('link[href="/c++/private-course.css"]')) document.head.appendChild(el("link", { rel: "stylesheet", href: "/c++/private-course.css" }));
    import("/c++/private-course-ui.mjs").then(function (m) { if (c.isConnected) m.mountCourseTools(c); })
      .catch(function () { c.hidden = true; });
    return c;
  }
  function accountCard() {
    var c = el("section", { "class": "card account" });
    if (previewMode) {
      c.textContent = "Preview only. Sign-in and cloud sync are off.";
      return c;
    }
    if (!signedIn()) {
      c.innerHTML = '<div class="sec-h"><h3>Your account</h3><small>'+signInLabel()+' to sync checkmarks, notes, start dates and private book PDFs across devices.'+(authProvider==="google"&&!legacyAndroidClient()?" The same sign-in opens your notebooks.":"")+'</small></div>';
      var row = el("div", { "class": "row" });
      // The header's Sign in is the one Google button; the card needs its own
      // only where the header leads here to choose between providers.
      var google=authProvider==="google"&&!legacyAndroidClient(),choice=window.__somIOSNative===true||storeAuthConfig.appleWebEnabled;
      if(!google||choice)row.appendChild(google?providerSignInButton("google",loginHref()):el("a", { "class": "btn primary gh", href: loginHref() }, signInLabel()));
      if(storeAuthConfig.appleEnabled&&window.__somIOSNative===true&&window.__somIOSAppleAuth){
        const apple=providerSignInButton("apple");apple.onclick=()=>window.__somIOSAppleAuth.signIn().catch(e=>toast(e.message,5000));row.appendChild(apple);
      }else if(storeAuthConfig.appleWebEnabled&&!legacyAndroidClient()){
        const apple=providerSignInButton("apple");
        apple.onclick=()=>{if(tabletMode)return window.Capacitor.Plugins.Tablet.login({course:courseId,google:true,apple:true,requestDrive:false}).catch(e=>toast(e.message,5000));location.href=API+"/apple-login?return="+encodeURIComponent(location.origin+"/c++/");};row.appendChild(apple);
      }
      if (acctMsg) row.appendChild(el("span", { "class": "muted" }, esc(acctMsg)));
      c.appendChild(row);
      appendMembership(c);
      return c;
    }
    var u = acct.user || {};
    c.appendChild(el("div", { "class": "sec-h" }, "<h3>Your account</h3><small>Ticks, notes, dates and book pages sync across your browsers.</small>"));
    var who = el("div", { "class": "row who" });
    if (u.avatar && /^https:\/\//.test(u.avatar)) who.appendChild(el("img", { src: u.avatar, alt: "", width: "32", height: "32", "class": "avatar" }));
    who.appendChild(el("span", null, "Signed in as <b>" + esc(u.login || "") + "</b>"));
    who.appendChild(el("span", { id: "syncnote", "class": "muted" }));
    c.appendChild(who);
    var row2 = el("div", { "class": "row" });
    var sync = el("button", { "class": "btn" }, "Sync now");
    sync.addEventListener("click", async function () { if(driveCourse){try{const m=await import("/c++/private-course-store.mjs");await m.connectCourseDrive();await pull();syncNote();}catch(e){toast(e.message,6500);}return;}acctMsg = ""; pull(); resumeInkPending(); if(tabletMode) window.tabletOffline.retry().catch(function(){}); });
    var out = el("button", { "class": "btn" }, "Sign out");
    out.addEventListener("click", function () {
      var tok = acct.token,session=acct;
      (acct.dirty ? push() : Promise.resolve()).then(function () {
        if (canonicalWeb && webSession.hasCookie(session)) return webSession.signOut(session.user.id);
        return fetch(API + "/logout", { method: "POST", headers: { Authorization: "Bearer " + tok } }).catch(function () {});
      }).then(function () { if(acct===session){dropAccount("Signed out. Your progress stays in this browser."); render();} })
        .catch(function (e) { if(acct===session) toast("Couldn't sign out: " + e.message, 5000); });
    });
    row2.appendChild(sync); row2.appendChild(out);
    if(storeAuthConfig.appleEnabled&&window.__somIOSNative===true&&window.__somIOSAppleAuth&&!u.appleLinked){
      const link=el("button",{"class":"btn",type:"button"},"Link Apple sign-in");
      link.onclick=()=>{if(confirm("Link your verified Apple identity to this account? No other account will be merged."))window.__somIOSAppleAuth.signIn({link:true}).catch(e=>toast(e.message,5000));};row2.appendChild(link);
    }
    if(storeAuthConfig.appleWebEnabled&&window.__somIOSNative!==true&&!u.appleLinked){
      const link=el("button",{"class":"btn",type:"button"},"Link Apple sign-in");
      link.onclick=async()=>{if(!confirm("Link Apple identity to this same Society of Mind account?"))return;try{
        const value=await(await api("/account/link/apple",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirm:"LINK APPLE"})})).json();
        if(tabletMode)await window.Capacitor.Plugins.Tablet.login({course:courseId,google:true,apple:true,requestDrive:false,linkProof:value.code});
        else location.href=API+"/apple-login?return="+encodeURIComponent(location.origin+"/c++/")+"&link="+encodeURIComponent(value.code);
      }catch(e){toast(e.message,5000)}};row2.appendChild(link);
    }
    if(authProvider==="google"&&!u.googleSub&&u.appleLinked){
      const link=el("button",{"class":"btn",type:"button"},"Link Google sign-in");
      link.onclick=async()=>{if(!confirm("Link Google identity to this same Society of Mind account?"))return;try{
        const proof=await (await api("/account/link/google",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirm:"LINK GOOGLE"})})).json();
        if(window.__somIOSAppleAuth)return window.__somIOSAppleAuth.linkGoogle({proof:proof.code});
        if(tabletMode)return window.Capacitor.Plugins.Tablet.login({course:courseId,google:true,requestDrive:true,linkProof:proof.code});
        location.href=loginHref()+"&link="+encodeURIComponent(proof.code);
      }catch(e){toast(e.message,5000)}};row2.appendChild(link);
    }
    if(authProvider==="google"&&!u.googleSub&&!u.appleLinked)row2.insertBefore(el("a",{"class":"btn primary",href:loginHref()},"Sign in"),row2.firstChild);
    if(storeAuthConfig.accountDeletion){
      const details=el("details",{"class":"account-delete"});details.appendChild(el("summary",null,"Delete account"));
      details.appendChild(el("p",{"class":"muted"},"Permanently delete the shared Society of Mind account and Learn-hosted synced progress, quizzes, annotations and PDF copies. Your own Drive, OneDrive and iCloud files, and device-local exports, stay yours. Export first. Store subscriptions must be cancelled in your store settings."));
      const label=el("label",{for:"account-delete-confirm"},"Type DELETE MY ACCOUNT");const input=el("input",{id:"account-delete-confirm",type:"text",autocomplete:"off"});label.appendChild(input);details.appendChild(label);
      const del=el("button",{"class":"btn",type:"button"},"Request permanent deletion");del.disabled=true;input.oninput=()=>del.disabled=input.value!=="DELETE MY ACCOUNT";
      const status=el("p",{role:"status"});del.onclick=async()=>{if(input.value!=="DELETE MY ACCOUNT")return;del.disabled=true;try{
        const result=await(await api("/account/delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirm:input.value})})).json();
        if(window.__somIOSNativeLogout)await window.__somIOSNativeLogout().catch(()=>{});
        dropAccount("Deletion requested. Keep this private receipt: "+result.ticket+" · Check status on the public deletion page.");
      }catch(e){status.textContent=e.message;del.disabled=false;}};
      details.appendChild(del);details.appendChild(status);details.appendChild(el("a",{href:"https://learn.societyofmind.co/account/delete/",target:"_blank",rel:"noopener noreferrer"},"Public deletion and receipt page"));c.appendChild(details);
    }
    if (acctMsg) row2.appendChild(el("span", { "class": "muted" }, esc(acctMsg)));
    c.appendChild(row2);
    appendMembership(c);
    setTimeout(syncNote, 0);
    return c;
  }
  function cloudStart() {
    loadAuthProvider();
    if(tabletMode) setInterval(function(){ if(document.visibilityState==="visible"){if(location.hash==="#/books")bookPlaceAll();if(location.hash==="#/settings")syncNote();} },4000);
    var h = location.hash, m = h.match(/^#login=([A-Za-z0-9_-]+)$/), appleLogin=h.match(/^#apple-login=([A-Za-z0-9_-]{32})$/), e = h.match(/^#login-error=(\w+)$/), nativeGoogle=tabletMode&&h==="#native-google-login";
    const place=(m||appleLogin||e||nativeGoogle)?takePlace():null;
    if (m || appleLogin || e || nativeGoogle) history.replaceState(null, "", location.pathname + location.search + (place&&!e?place.hash:"#/settings"));
    if (e) acctMsg = { cancelled: "Sign-in was cancelled.", expired: "That sign-in took too long. Try again.", google: "Google sign-in could not be completed. Try again; if it repeats, the problem is on our side." }[e[1]] || "Sign-in didn't finish. Try again.";
    function legacyStart() {
    if (m || nativeGoogle) {
      const before=acct;
      const consume=nativeGoogle
        ? Promise.resolve().then(()=>{if(typeof window.learnNativeSession?.consumeGoogle!=="function")throw Error("Native sign-in is unavailable. Try again.");return window.learnNativeSession.consumeGoogle();})
        : fetch(API + "/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: m[1] }) }).then(function (r) { return r.json().then(function (b) { if (!r.ok) throw new Error(b.error || "sign-in failed"); return b; }); });
      return consume.then(async function (b) {
          if(acct!==before)return;
          if(ownerFor(b)==="guest"||typeof b.token!=="string"||!b.token||nativeGoogle&&!["google","apple"].includes(b.user?.provider))throw Error("Account sign-in was not completed.");
          var guest=tabletScope==="guest"?snapshot().progress:null;
          switchTabletScope(b);
          var known=baseline(),imported=false;
          if(guest&&(Object.keys(guest.checks).filter(function(k){return k!=="course-schema-v2";}).length||Object.keys(guest.notes).length||guest.start||guest.off.length)&&!Object.keys(state.checks).filter(function(k){return k!=="course-schema-v2";}).length&&!Object.keys(state.notes).length&&!state.start&&!state.off.length&&confirm("Copy guest study progress into this account? Existing account values keep precedence. The guest copy stays here.")){state=fix(guest);writeLocal();imported=true;}
          acct = { token: b.token, user: b.user, dirty: imported||!!known||Object.keys(state.checks).filter(function(k){return k!=="course-schema-v2";}).length>0||Object.keys(state.notes).length>0||!!state.start||state.off.length>0, first: true, guestImport: imported, synced: known?known.revision:0 }; saveAcct(true); const accepted=acct; showAuthProvider(b.authProvider||b.user?.provider); await adoptDriveGrant(b); if(acct!==accepted)return; acctMsg = ""; paintAcct();
          if (tabletMode) tabletSession().catch(function(e){ toast("Offline sync setup: "+e.message,4500); });
          render(); resumeInkPending(); return pull();
        })
        .catch(function (err) { acctMsg = err.message; render(); });
    } else if (signedIn()) {
      resumeInkPending();
      if(tabletMode) tabletSession().then(pull).catch(function(e){toast(e.message,4500);}); else pull();
    } else if(tabletMode) tabletSession().catch(function(){});
    }
    async function finalizeBrowser(result, before) {
      if (acct !== before) return;
      webSessionReady = true;
      if (!result.user) {
        if (ownerFor(before) !== "guest") dropAccount("Sign in again to keep syncing. Your local progress is unchanged.");
        return;
      }
      const fresh = hydrateCourseAccount(webSession.account(result, before));
      const guest = tabletScope === "guest" ? snapshot().progress : null;
      switchTabletScope(fresh);
      const known = baseline();
      if (guest && (Object.keys(guest.checks).some(k=>k!=="course-schema-v2") || Object.keys(guest.notes).length || guest.start || guest.off.length)
          && !Object.keys(state.checks).some(k=>k!=="course-schema-v2") && !Object.keys(state.notes).length && !state.start && !state.off.length
          && confirm("Copy guest study progress into this account? Existing account values keep precedence. The guest copy stays here.")) {
        state = fix(guest); writeLocal(); fresh.dirty = true; fresh.guestImport = true;
      }
      if (!Object.hasOwn(fresh,"synced")) fresh.synced = known ? known.revision : 0;
      if (m || !Object.hasOwn(fresh,"first")) fresh.first = true;
      acct = fresh; saveAcct(true); showAuthProvider(result.authProvider||fresh.user?.provider); await adoptDriveGrant(result); if(acct!==fresh)return; acctMsg = ""; paintAcct(); if(ownerFor(before)!==ownerFor(fresh)||!keepViewer())render();
      resumeInkPending(); return pull();
    }
    function startBrowser() {
      if (webSessionReady) return;
      const before = acct;
      return webSession.probe().then(async function (result) {
        showAuthProvider(result.authProvider);
        if (result.enabled === false) {
          // A previously migrated browser cannot obtain new bearer credentials after rollback.
          if (webSession.hasCookie(before)) {
            acctMsg = "Browser sign-in is temporarily unavailable. Your local progress stays here.";
            if (!document.querySelector(".ink-reader")) render();
            return;
          }
          webSessionReady = true; return legacyStart();
        }
        if (m) result = await webSession.signIn(m[1]);
        else if(appleLogin){const response=await fetch(API+"/apple-web-session",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:appleLogin[1]})});result=await response.json();if(!response.ok)throw Error(result.error||"Apple sign-in failed.");}
        else if (!result.user && before.token) {
          try { result = await webSession.signIn(null, before.token); }
          catch (error) { if (error.status !== 401) throw error; }
        }
        return finalizeBrowser(result, before);
      }).catch(function (error) {
        acctMsg = error.message;
        // Failed delivery isn't proof that a local account changed. Keep its namespace.
        if (m && error.status) history.replaceState(null, "", location.pathname + location.search + "#/settings");
        if (!document.querySelector(".ink-reader") && !keepViewer()) render();
      });
    }
    if (previewMode) return;
    if (canonicalWeb && webSession) firstSession=startBrowser(); else if (!canonicalWeb) legacyStart();
    window.addEventListener("online",function(){ if(canonicalWeb&&webSession&&!webSessionReady) startBrowser(); else if(signedIn()){pull();resumeInkPending();} if(tabletMode) window.tabletOffline.retry().catch(function(){}); });
    window.addEventListener("focus",resumeInkPending);
    document.addEventListener("visibilitychange", function () {
      if(document.visibilityState==="visible"&&signedIn()){
        resumeInkPending();
        if(Date.now()-lastPull>30000)pull();
      }
    });
  }

  // Keep keyboard navigation inside the viewer only while it covers the whole screen.
  function syncViewerFocus() {
    // The open lesson covers the page; on wide screens its checklist can sit beside it.
    var viewing = document.body.classList.contains("viewing"), narrow = window.matchMedia("(max-width: 900px)").matches;
    document.querySelectorAll(".top, .day-hero, .checklist, .foot").forEach(function (part) {
      part.inert = viewing && (narrow || !part.classList.contains("checklist"));
    });
  }

  // ---------- router ----------
  function setTopH() {
    var h = document.querySelector(".top");
    if (h) document.documentElement.style.setProperty("--top-h", h.offsetHeight + "px");
  }
  // Remember the overview while navigating within this tab, including browser Back.
  var planPosition = null, pageTitle = document.title;
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  function renderCompatibilityRecovery(v) {
    v.replaceChildren();
    v.dataset.route="recovery";
    var title=el("h1",null,"Recovery · existing work");
    var description=el("p",{"class":"muted"},"Update Learn before starting lessons, taking quizzes or editing. Your existing progress and annotations remain available to export.");
    var exportProgress=el("button",{"class":"btn primary",type:"button","data-release-recovery":""},"Export progress");
    exportProgress.onclick=async()=>{try{const blob=new Blob([JSON.stringify(state,null,1)],{type:"application/json"});if(window.tabletDownload){await window.tabletDownload(blob,true);return;}const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=courseId+"-progress.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);}catch(e){toast(e.message);}};
    v.append(title,description,exportProgress);
    const docs=PLAN.booklist.filter(b=>hostedPrivate(b.id)||bookMeta[b.id]||cloudBooks[b.id]);
    if(docs.length)v.append(el("h2",null,"Existing PDF copies"));
    for(const doc of docs){const row=el("section",{"class":"card book"}),button=inkButton(doc.id,1);button.textContent="Read or export PDF";button.setAttribute("data-release-recovery","");row.append(el("h3",null,esc(doc.title)),button);v.append(row);}
    const tabs=document.getElementById("tabs");tabs?.replaceChildren();overall();paintAcct();setTopH();
  }
  function render() {
    redrawAfterViewer=false;
    releaseQuizView();
    if (privateOwner && ownerFor(acct) !== privateOwner) {
      document.getElementById("view").replaceChildren();
      location.replace("/");
      return;
    }
    var route = location.hash || "#/";
    var v = document.getElementById("view");
    if(updateRequired()&&!document.querySelector(".ink-reader, .quiz-flow")){renderCompatibilityRecovery(v);return;}
    if (v.querySelector(".phase")) {
      planPosition = {
        y: window.scrollY,
        guide: v.querySelector(".guide").open,
        expanded: Array.from(v.querySelectorAll(".lesson"), function (item) { return item.open; })
      };
    }
    document.title = pageTitle;
    // Keep a book or date editor in view after a local update.
    var samePage = v.dataset.route === route && (route === "#/books" || route === "#/settings");
    var previousY = samePage ? window.scrollY : 0;
    v.dataset.route = route;
    v.innerHTML = "";
    document.body.classList.remove("wide", "viewing", "plan-page", "day-page", "tools-page", "bank-page", "books-page", "settings-page");
    var m = route.match(/^#\/day\/(w?\d+)(\/quiz)?$/);
    if (m && /^w/.test(m[1]) && byKey(m[1])) { location.replace(dayHref(byKey(m[1]))); return; }
    if (m) dayView(v, m[1], !!m[2]);
    else if (route === "#/bank") bank(v);
    else if (route === "#/books") books(v);
    else if (route === "#/settings") settings(v);
    else { route = "#/"; overview(v); }
    document.querySelector(".home-link b").textContent = document.body.classList.contains("plan-page") ? "Society of Mind" : "Courses";
    nav(route); overall(); paintAcct(); setTopH(); syncViewerFocus();
    if (route === "#/" && planPosition) {
      v.querySelector(".guide").open = planPosition.guide;
      v.querySelectorAll(".lesson").forEach(function (item, i) { item.open = planPosition.expanded[i]; });
      window.scrollTo(0, planPosition.y);
    } else {
      window.scrollTo(0, previousY);
      if(m?.[2]&&window.innerWidth>900)requestAnimationFrame(function(){
        v.querySelector(".day.open")?.scrollIntoView({block:"start"});
      });
    }
  }
  window.addEventListener("hashchange", render);
  if(driveCourse){const seal=()=>{try{driveProgress?.capture(state);driveProgress?.flush();}catch(e){/* local checklist and mutable journal remain durable */}};window.addEventListener("pagehide",seal);document.addEventListener("visibilitychange",()=>{if(document.hidden)seal();});}
  window.addEventListener("storage", function(event){
    if(event.key!==AKEY || ownerFor(parseLocal(AKEY,{}))===tabletScope)return;
    if(driveCourse&&driveProgress)try{driveProgress.flush();}catch(e){}
    releaseQuizView();if(quizUI)quizUI.dispose();
    document.getElementById("view").replaceChildren();
    if(privateOwner)location.replace("/");
    else {
      if(/\/quiz$/.test(location.hash))history.replaceState(null,"",location.hash.replace(/\/quiz$/,""));
      location.reload();
    }
  });
  window.addEventListener("resize", function () { setTopH(); updateSplit(); syncViewerFocus(); });
  window.learnReleaseWorkDrained=()=>!pushInFlight&&!driveSyncJob&&!inkResumeJob&&!syncing;
  window.addEventListener("learn-release-required",()=>{clearTimeout(pushTimer);clearTimeout(inkResumeTimer);if(!document.querySelector(".ink-reader,.quiz-flow")&&!document.activeElement?.matches("textarea,input[type=text],input[type=number],input[type=date]"))render();});
  window.addEventListener("learn-recovery-ready",()=>{if(updateRequired()&&!document.querySelector(".ink-reader,.quiz-flow"))render();});
  cloudStart();
  if(!previewMode)Promise.resolve(firstSession).catch(()=>{}).then(()=>membershipModule()).then(m=>m.startLearnMembership()).catch(()=>{});
  render();

  // ---------- pomodoro: a silent timer in the header ----------
  (function pomodoro() {
    var box = document.getElementById("pomo");
    if (!box) return;
    var PK = "cpp-refresh-pomo-v1";
    var p = (function () { try { return JSON.parse(localStorage.getItem(PK)) || {}; } catch (e) { return {}; } })();
    if (!(p.min >= 1 && p.min <= 120)) p.min = 25;
    // p.end: when a running timer ends (ms). p.left: ms left on a paused timer.
    function savep() { try { localStorage.setItem(PK, JSON.stringify(p)); } catch (e) {} }
    var minus = el("button", { "class": "pm-adj", type: "button", "aria-label": "Five minutes less", title: "Five minutes less (Shift: one)" }, "−");
    var time = el("span", { "class": "pm-time", role: "timer", "aria-live": "off" });
    var plus = el("button", { "class": "pm-adj", type: "button", "aria-label": "Five minutes more", title: "Five minutes more (Shift: one)" }, "+");
    var go = el("button", { "class": "pm-go", type: "button" });
    var stop = el("button", { "class": "pm-stop", type: "button", "aria-label": "Stop and reset", title: "Stop and reset" }, "■");
    [minus, time, plus, go, stop].forEach(function (x) { box.appendChild(x); });
    var tick = null;
    function left() {
      if (p.end) return Math.max(0, p.end - Date.now());
      if (p.left != null) return p.left;
      return p.min * 60000;
    }
    function fmt(ms) { var t = Math.ceil(ms / 1000), m = Math.floor(t / 60), sec = t % 60; return (m < 10 ? "0" : "") + m + ":" + (sec < 10 ? "0" : "") + sec; }
    function paint() {
      var ms = left();
      if (p.end && ms <= 0) { p.end = null; p.left = 0; savep(); }   // ends silently at 00:00
      var running = !!p.end, paused = !running && p.left != null;
      time.textContent = fmt(left());
      go.textContent = running ? "Pause" : (paused && p.left > 0 ? "Resume" : "Start");
      go.setAttribute("aria-label", go.textContent + " the timer");
      minus.disabled = plus.disabled = running || paused;
      stop.disabled = !running && !paused;
      box.classList.toggle("on", running);
      if (running && !tick) tick = setInterval(paint, 500);
      if (!running && tick) { clearInterval(tick); tick = null; }
    }
    function adj(d) { p.min = Math.max(1, Math.min(120, p.min + d)); savep(); paint(); }
    minus.addEventListener("click", function (e) { adj(e.shiftKey ? -1 : (p.min > 5 ? -5 : -1)); });
    plus.addEventListener("click", function (e) { adj(e.shiftKey ? 1 : (p.min < 5 ? 1 : 5)); });
    go.addEventListener("click", function () {
      if (p.end) { p.left = Math.max(0, p.end - Date.now()); p.end = null; }
      else { var ms = (p.left != null && p.left > 0) ? p.left : p.min * 60000; p.end = Date.now() + ms; p.left = null; }
      savep(); paint();
    });
    stop.addEventListener("click", function () { p.end = null; p.left = null; savep(); paint(); });
    window.addEventListener("storage", function (e) { if (e.key === PK) { try { p = JSON.parse(e.newValue) || p; } catch (x) {} paint(); } });
    paint();
  })();
})();
