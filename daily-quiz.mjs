// Shared Learn quiz renderer. All course-specific content comes from a versioned
// question pack; attempts are stored independently of learning checklists.
import { prepareQuizPack, scoreQuiz, aggregateQuiz, gradeQuizAttempt, canonicalQuizJSON, validateQuizDay, validateAttemptIdentity, normalizeQuizAnswers } from "./quiz.mjs";

const DB_NAME = "som-daily-quiz-v1";
const clone = value => JSON.parse(JSON.stringify(value));
const answered = value => value != null && String(value).trim() !== "";
const percent = value => Number.isFinite(value) ? Math.round(value) + "%" : "—";
const formatTime = seconds => {
  const n = Math.max(0, Math.ceil(seconds));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
};
function make(tag, value, cls, attrs = {}) {
  const n = document.createElement(tag);
  if (value != null) n.textContent = value;
  if (cls) n.className = cls;
  for (const [name, val] of Object.entries(attrs)) n.setAttribute(name, val);
  return n;
}
function button(label, fn, cls = "btn") {
  const b = make("button", label, cls, { type: "button" });
  b.addEventListener("click", fn);
  return b;
}
function link(label, href, cls = "") {
  return make("a", label, cls, { href });
}
let dbPromise;
function database() {
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore("records", { keyPath: "key" });
      store.createIndex("scope", "scope");
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error || Error("Quiz storage unavailable."));
    req.onblocked = () => reject(Error("Quiz storage is blocked."));
  }).catch(error => { dbPromise = null; throw error; });
  return dbPromise;
}
async function readRows(scope) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db.transaction("records", "readonly").objectStore("records").index("scope").getAll(scope);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function writeRows(rows, deletions = []) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("records", "readwrite");
    const store = tx.objectStore("records");
    for (const row of rows) {
      if (row.kind !== "draft") store.put(row);
      else {
        const existing=store.get([...row.scope,"attempt",row.id]);
        existing.onsuccess=()=>{if(!existing.result)store.put(row);}
      }
    }
    for (const key of deletions) store.delete(key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || Error("Quiz storage write was interrupted."));
  });
}
// If the same unfinished attempt is open in two tabs, the first
// durable submission wins. A late draft write cannot resurrect it.
// A user who removes the downloaded pack must not have it silently
// recreated by refresh, another tab, or a later page's network request.
// The policy and current pack are updated in a single IDB transaction.
async function cachePack(record) {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("records","readwrite"),store=tx.objectStore("records");
    let saved=false;
    const req=store.get([...record.scope,"policy","pack"]);
    req.onsuccess=()=>{if(req.result?.value!==false){store.put(record);saved=true;}};
    tx.oncomplete=()=>resolve(saved);
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error||Error("Quiz pack storage interrupted."));
  });
}
function applyDraftEdit(draft,edit) {
  if(Object.hasOwn(edit,"index"))draft.index=edit.index;
  if(Object.hasOwn(edit,"question")){
    if(answered(edit.answer))draft.answers[edit.question]=edit.answer;
    else delete draft.answers[edit.question];
  }
}
// Every answer change is a read-modify-write of just that question, never an
// entire stale snapshot. IndexedDB serializes transactions across tabs; for
// edits to the same answer the last durable transaction wins.
// Claim a same-day active draft atomically even if a second tab starts
// before it has received the first tab's draft-created notification.
async function claimDraft(record) {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("records","readwrite"),store=tx.objectStore("records");
    let value=record.value,error=null;
    const req=store.getAll(IDBKeyRange.bound([...record.scope,"draft",""],[...record.scope,"draft","\uffff"]));
    req.onsuccess=()=>{
      try{
        const existing=(req.result||[]).map(row=>row.value).filter(d=>validDraft(d)&&
          (value.dayPack.dayId?d.dayPack.dayId===value.dayPack.dayId:d.day===value.day))
          .sort((a,b)=>b.startedAt-a.startedAt)[0];
        if(existing)value=existing;
        else store.put(record);
      }catch(e){error=e;tx.abort();}
    };
    tx.oncomplete=()=>resolve(value);
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(error||tx.error||Error("Quiz draft claim was interrupted."));
  });
}
async function patchDraft(record,edit) {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("records","readwrite"),store=tx.objectStore("records");
    let applied=null,submitted=null,error=null;
    const req=store.get([...record.scope,"attempt",record.id]);
    req.onsuccess=()=>{
      if(req.result){submitted=req.result.value;return;}
      const read=store.get(record.key);
      read.onsuccess=()=>{
        try{
          applied=read.result?.value||clone(record.value);
          if(applied.revision!==record.value.revision||applied.startedAt!==record.value.startedAt)throw Error("Draft identity changed.");
          applyDraftEdit(applied,edit);
          store.put({...record,value:applied});
        }catch(e){error=e;tx.abort();}
      };
    };
    tx.oncomplete=()=>resolve({draft:applied,submitted});
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(error||tx.error||Error("Quiz draft write was interrupted."));
  });
}
async function readDraftState(scope,id) {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("records","readonly"),store=tx.objectStore("records");
    const d=store.get([...scope,"draft",id]),a=store.get([...scope,"attempt",id]);
    tx.oncomplete=()=>resolve({draft:d.result?.value,submitted:a.result?.value});
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error||Error("Quiz draft read was interrupted."));
  });
}
async function commitResult(record,draft,unsavedEdits,when) {
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("records","readwrite"),store=tx.objectStore("records");
    let chosen=record,existed=false,error=null;
    const req=store.get(record.key);
    req.onsuccess=()=>{
      if(req.result){chosen=req.result;existed=true;store.delete([...record.scope,"draft",record.id]);return;}
      const read=store.get([...record.scope,"draft",record.id]);
      read.onsuccess=()=>{
        try{
          // Grade the authoritative merged draft inside the same transaction
          // that records the immutable attempt. No tab can slip a patch
          // between that read and the first successful submission.
          const merged=read.result?.value||clone(draft);
          if(merged.revision!==draft.revision||merged.startedAt!==draft.startedAt)throw Error("Draft identity changed.");
          for(const edit of unsavedEdits())applyDraftEdit(merged,edit);
          const deadline=merged.startedAt+merged.dayPack.durationSeconds*1000;
          const attempt=gradeQuizAttempt(merged.dayPack,{id:merged.id,day:merged.day,revision:merged.revision,
            startedAt:merged.startedAt,submittedAt:Math.max(merged.startedAt,Math.min(when,deadline)),answers:merged.answers});
          chosen={...record,value:{...record.value,attempt}};
          store.put(chosen);
          store.delete([...record.scope,"draft",record.id]);
        }catch(e){error=e;tx.abort();}
      };
    };
    tx.oncomplete=()=>resolve({value:chosen.value,existed});
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(error||tx.error||Error("Quiz submit was interrupted."));
  });
}
function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const nums = new Uint8Array(16);
  crypto.getRandomValues(nums); nums[6] = (nums[6] & 15) | 64; nums[8] = (nums[8] & 63) | 128;
  const str = Array.from(nums, n => n.toString(16).padStart(2, "0")).join("");
  return [str.slice(0,8), str.slice(8,12), str.slice(12,16), str.slice(16,20), str.slice(20)].join("-");
}
const recent = (a, b) => b.submittedAt - a.submittedAt || b.startedAt-a.startedAt || String(b.id).localeCompare(String(a.id));
function orderedOptions(q, attemptId) {
  let seed=2166136261;
  for(const ch of attemptId+":"+q.id) seed=Math.imul(seed^ch.charCodeAt(0),16777619)>>>0;
  const choices=q.options.slice();
  for(let i=choices.length-1;i>0;i--){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const k=Math.floor((seed/4294967296)*(i+1));[choices[i],choices[k]]=[choices[k],choices[i]];
  }
  return choices;
}
function matchesDay(day,item) {
  return !!day&&(item.dayId?item.dayId===day.n:item.day===day.num);
}
function validAttempt(attempt) {
  try {
    validateAttemptIdentity({id:attempt.id,day:attempt.day,revision:attempt.revision,startedAt:attempt.startedAt,submittedAt:attempt.submittedAt,answers:attempt.answers});
    return Number.isInteger(attempt.total)&&attempt.total>=1&&attempt.total<=25&&Number.isInteger(attempt.correct)&&
      attempt.correct>=0&&attempt.correct<=attempt.total&&Number.isFinite(attempt.score)&&
      Math.abs(attempt.score-100*attempt.correct/attempt.total)<1e-6&&Number.isFinite(attempt.timeTakenSeconds)&&
      attempt.timeTakenSeconds>=0&&attempt.timeTakenSeconds<=3600;
  } catch {return false;}
}
function validDraft(draft) {
  try {
    validateQuizDay(draft.dayPack);
    if(draft.day!==draft.dayPack.day||draft.revision!==draft.dayPack.revision||!Number.isInteger(draft.index)||
      draft.index<0||draft.index>=draft.dayPack.questions.length)return false;
    validateAttemptIdentity({id:draft.id,day:draft.day,revision:draft.revision,startedAt:draft.startedAt,submittedAt:draft.startedAt,answers:draft.answers});
    normalizeQuizAnswers(draft.dayPack,draft.answers);
    return true;
  }catch{return false;}
}


function offlineSummary(planDays, attempts) {
  let correct=0,total=0,firstCorrect=0,firstTotal=0,attemptedDays=0;
  const days=planDays.map(d=>{
    const ordered=attempts.filter(a=>matchesDay(d,a)).sort(recent).reverse();
    const first=ordered[0],latest=ordered.at(-1),best=ordered.reduce((a,b)=>!a||b.score>a.score?b:a,null);
    if(latest){attemptedDays++;correct+=latest.correct;total+=latest.total;firstCorrect+=first.correct;firstTotal+=first.total;}
    return {day:d.num,first,latest,best,attempts:ordered};
  });
  return {correct,total,firstCorrect,firstTotal,attemptedDays,score:total?100*correct/total:null,
    firstScore:firstTotal?100*firstCorrect/firstTotal:null,days,concepts:[],archivedAttempts:attempts.filter(a=>!planDays.some(d=>matchesDay(d,a)))};
}

// The host supplies account-aware request functions, and a current() guard for
// every asynchronous operation. Guest data never moves into another namespace.
export function createQuizUI({ courseId, days, owner, current, signedIn, privateCourse = false, getPack, getAttempts, sendAttempt, getRevision, getConcepts }) {
  const scope = [owner, courseId];
  const expectedDays=days.map(({num,n})=>({num,n}));
  const byNum=num=>days.find(day=>day.num===num);
  const packDay = day => denied || !accessReady ? null : pack?.days.find(item => item.day === day);
  let pack = null, alive = true, storageError = "", loadError = "", syncError = "";
  let loaded, fetching, syncing, requested = false, denied = false, queue = Promise.resolve();
  let lastFetch=0,lastSync=0, concepts=null, conceptPromise=null, conflictNotice="",accessReady=!privateCourse||navigator.onLine===false,packSaved=false;
  const attempts = new Map(), drafts = new Map(), listeners = new Set(), completing = new Set(), finishing=new Map(), pendingDraftEdits=new Map();
  function usable() { return alive && current(); }
  function emit() {
    if (!usable()) return;
    for (const fn of listeners) if (fn() === false) listeners.delete(fn);
  }
  function state() {
    return { pack, attempts: Array.from(attempts.values(), v => v.attempt), storageError,
      loadError, syncError, pending: Array.from(attempts.values()).filter(v => v.pending).length };
  }
  function row(kind, id, value) { return { key: [...scope, kind, id], scope, kind, id, value }; }
  function store(rows, deletes = []) {
    // Serialize local writes within this page. A submission and draft removal
    // use one durable transaction, so reloads cannot create duplicate attempts.
    const pending = queue.catch(() => {}).then(() => writeRows(rows, deletes));
    queue = pending;
    return pending.catch(() => { storageError = "Device storage could not save this quiz. Keep the page open and reconnect to sync."; emit(); return false; });
  }
  function hydrate() {
    if (loaded) return loaded;
    loaded = readRows(scope).then(async rows => {
      if (!usable()) return;
      for (const r of rows) {
        if (r.kind === "pack") {
          try { pack = await prepareQuizPack(r.value, { courseId, expectedDays });packSaved=true; } catch { /* Regain it online. */ }
        } else if (r.kind === "attempt" && r.value?.attempt?.id === r.id && validAttempt(r.value.attempt)) {
          attempts.set(r.id, r.value);
          if(r.value.conflict)conflictNotice="A different result was already submitted for this attempt. Your local submission is preserved; the account result is shown.";
        }
        else if (r.kind==="draft"&&r.value?.id===r.id) {
          if(validDraft(r.value)) drafts.set(r.id,r.value);
          else storageError="An unreadable saved quiz draft was kept on this device. You can start a new attempt.";
        }
      }
      for (const id of attempts.keys()) drafts.delete(id);
    }).catch(() => { storageError = "Device storage is unavailable. Quiz attempts may not survive a restart."; })
      .then(async () => { if (usable()) { await expire(); emit(); } });
    return loaded;
  }
  const latest = day => Array.from(attempts.values()).map(v => v.attempt).filter(a=>matchesDay(byNum(day),a)).sort(recent)[0];
  const active = day => Array.from(drafts.values()).filter(a => matchesDay(byNum(day),{day:a.day,dayId:a.dayPack?.dayId}) && !completing.has(a.id)).sort((a,b) => b.startedAt-a.startedAt)[0];
  async function refreshPack() {
    await hydrate();
    if (!usable()) return;
    if (fetching) return fetching;
    if (Date.now()-lastFetch<60000 && pack && !denied && !loadError) return;
    lastFetch=Date.now(); requested = true;
    fetching = (async () => {
      const received = await getPack();
      if (!usable()) return;
      if (!received.days.every(d => typeof d.revision === "string" && /^[a-f0-9]{64}$/.test(d.revision))) throw Error("Missing quiz revision.");
      const verified=await prepareQuizPack(received,{courseId,expectedDays});
      if(!usable())return;
      pack = verified; denied = false; accessReady = true; loadError = "";
      // writeRows resolves undefined on success; store returns false if the
      // IndexedDB transaction failed. A memory-only pack is not an offline save.
      const pending=queue.catch(()=>{}).then(()=>cachePack(row("pack","current",verified)));
      queue=pending;
      try{ packSaved=await pending; }catch{packSaved=false;storageError="This device could not save the quiz pack for offline use.";}
    })().catch(error => {
      if (privateCourse && [401,403,404].includes(error.status)) { denied=true; accessReady=false; pack=null; }
      else accessReady=true; // network error does not revoke previously saved scope
      if (usable()) loadError = denied ? "This course quiz is not available to this account." : "Couldn't load the current question pack. Reconnect and try again.";
    }).finally(() => { fetching = null; emit(); });
    return fetching;
  }
  function mergeServer(attempt) {
    if (!validAttempt(attempt)) return null;
    const previous=attempts.get(attempt.id);
    const differing=previous?.pending && (previous.attempt.submittedAt!==attempt.submittedAt ||
      canonicalQuizJSON(previous.attempt.answers)!==canonicalQuizJSON(attempt.answers));
    const value = { attempt, pending: false, dayPack: previous?.dayPack,
      ...(differing?{conflict:previous.attempt}:previous?.conflict?{conflict:previous.conflict}:{}) };
    if(differing) conflictNotice="A different result was already submitted for this attempt. Your local submission is preserved; the account result is shown.";
    attempts.set(attempt.id, value); drafts.delete(attempt.id);
    return row("attempt", attempt.id, value);
  }
  async function sync() {
    await hydrate();
    if (!usable() || !signedIn() || denied || navigator.onLine === false) return;
    if (syncing) return syncing;
    if(Date.now()-lastSync<30000 && !Array.from(attempts.values()).some(v=>v.pending))return;
    lastSync=Date.now();
    syncing = (async () => {
      let trouble = false,problem="";
      // Capture only the pending ids; a result submitted during this pass will
      // be picked up by the next pass.
      for (const v of Array.from(attempts.values()).filter(item => item.pending)) {
        if (!usable() || !signedIn()) return;
        const a = v.attempt;
        const body = { id:a.id, day:a.day, revision:a.revision, startedAt:a.startedAt,
          submittedAt:a.submittedAt, answers:a.answers };
        try {
          const received = await sendAttempt(body);
          if (!usable()) return;
          const record = received?.attempt;
          if (!record || record.id !== a.id || record.day !== a.day || record.revision !== a.revision || (a.dayId && record.dayId!==a.dayId)) throw Error("Invalid submission acknowledgment.");
          const saved = mergeServer(record);
          if (!saved) throw Error("Invalid submission result.");
          await store([saved], [[...scope, "draft", a.id]]);
        } catch(error) { trouble = true;
          if(error.status===409&&/revision/i.test(error.message))problem="An earlier question revision is unavailable for sync. Your score remains saved on this device.";
          else if(error.status===429)problem="Too many recent quiz submissions to sync at once. Saved results will retry later.";
        }
      }
      let after = null, seen = new Set();
      // A bounded response per request, but preserve all prior retakes.
      do {
        if (!usable() || !signedIn()) return;
        const page = await getAttempts(after);
        if (!usable()) return;
        const writes = [], deletes = [];
        if (!Array.isArray(page?.attempts)) throw Error("Invalid quiz history.");
        for (const a of page.attempts) {
          const saved = mergeServer(a);
          if (saved) { writes.push(saved); deletes.push([...scope, "draft", a.id]); }
        }
        if (writes.length) await store(writes, deletes);
        after = page.nextCursor || null;
        if (after) {
          if (seen.has(after) || seen.size >= 500) throw Error("Invalid history cursor.");
          seen.add(after);
        }
      } while (after);
      syncError = trouble ? problem||"Some results have not synced yet. Retry when connected." : "";
    })().catch(error => { if (privateCourse&&[401,403,404].includes(error.status)){denied=true;accessReady=false;pack=null;loadError="This course quiz is not available to this account.";} if (usable()) syncError = "Quiz history is offline. Saved results will sync when connected."; })
      .finally(() => { syncing = null; emit(); });
    return syncing;
  }
  function connect(refresh = false) {
    // The public dashboard and visible daily card can share one refresh.
    hydrate().then(() => {
      if (!usable()) return;
      const first = refresh || !requested;
      if (first) void refreshPack().then(()=>{if (signedIn()&&!denied) void sync();});
    });
  }
  function adoptDraft(durable) {
    if(!durable||attempts.has(durable.id)||completing.has(durable.id)||!validDraft(durable))return;
    const pending=pendingDraftEdits.get(durable.id)||[];
    const merged=clone(durable);
    for(const edit of pending)applyDraftEdit(merged,edit);
    const local=drafts.get(durable.id);
    if(local&&local.revision===merged.revision&&local.startedAt===merged.startedAt){
      // Retain this tab's question/cursor; only merge answers. The stored
      // index remains the last navigation choice for a future resume.
      local.answers=merged.answers;
    }else if(!local)drafts.set(durable.id,merged);
  }
  function adoptSubmission(id,value) {
    if(!value?.attempt||!validAttempt(value.attempt)||value.attempt.id!==id)return;
    if(drafts.has(id))conflictNotice="This attempt was submitted in another tab.";
    attempts.set(id,value);drafts.delete(id);pendingDraftEdits.delete(id);
  }
  function saveDraft(draft,edit) {
    if (!usable() || !drafts.has(draft.id) || completing.has(draft.id)) return;
    const pending=pendingDraftEdits.get(draft.id)||[];
    pending.push(edit);pendingDraftEdits.set(draft.id,pending);
    // Capture the current draft only as an initial-storage fallback. Existing
    // durable data is always patched one field at a time by patchDraft().
    const record=row("draft",draft.id,clone(draft));
    const write=queue.catch(()=>{}).then(()=>patchDraft(record,edit));
    queue=write;void write.then(value=>{
      const list=pendingDraftEdits.get(draft.id);
      if(list){
        const at=list.indexOf(edit);
        if(at>=0)for(let i=at;i>=0;i--){
          const old=list[i];
          // A successful newer edit supersedes any failed earlier edit of
          // that same field, but does not discard failed edits of other fields.
          if(old===edit||(Object.hasOwn(edit,"index")?Object.hasOwn(old,"index"):old.question===edit.question))list.splice(i,1);
        }
        if(!list.length)pendingDraftEdits.delete(draft.id);
      }
      if(!usable())return;
      if(value.submitted)adoptSubmission(draft.id,value.submitted);
      else if(value.draft)adoptDraft(value.draft);
      if(value.draft)broadcast?.postMessage({scope,id:draft.id,kind:"draft"});
      emit();
    },()=>{if(usable()){storageError="Device storage could not save this quiz. Keep the page open and reconnect to sync.";emit();}});
  }
  function finish(draft,when=Date.now()){
    if(finishing.has(draft.id))return finishing.get(draft.id);
    const job=finishOnce(draft,when).finally(()=>finishing.delete(draft.id));
    finishing.set(draft.id,job);return job;
  }
  async function finishOnce(draft, when) {
    if (!usable() || completing.has(draft.id) || attempts.has(draft.id)) return;
    const data = draft.dayPack;
    if (!data || data.revision !== draft.revision) return;
    completing.add(draft.id);
    // Clip to the original deadline even if the browser was closed or the
    // device slept for hours. The result is not awarded extra time on reopen.
    const deadline = draft.startedAt + data.durationSeconds*1000;
    const submittedAt = Math.max(draft.startedAt, Math.min(when, deadline));
    const attempt = gradeQuizAttempt(data, { id: draft.id, day: draft.day, revision: draft.revision,
      startedAt: draft.startedAt, submittedAt, answers: clone(draft.answers) });
    const proposed={ attempt, pending: owner !== "guest", dayPack: data };
    emit(); // freeze input until the immutable submission is recorded
    let result;
    const save=queue.catch(()=>{}).then(()=>commitResult(row("attempt",attempt.id,proposed),draft,()=>pendingDraftEdits.get(draft.id)||[],when));
    queue=save;
    try {result=await save;}
    catch {storageError="Device storage could not save the submitted quiz. Keep this page open and reconnect to sync.";result={value:proposed};}
    if(!usable())return;
    if(result.existed)conflictNotice="This attempt was already submitted in another tab. The first recorded result was kept.";
    attempts.set(attempt.id,result.value);drafts.delete(draft.id);pendingDraftEdits.delete(draft.id);completing.delete(draft.id);
    if(!storageError)broadcast?.postMessage({scope,id:attempt.id});
    emit();
    if (usable() && signedIn() && !denied) { if (syncing) void syncing.then(()=>sync()); else void sync(); }
  }
  function expire() {
    const pending=[];
    if (!usable()) return Promise.resolve();
    for (const d of drafts.values()) {
      const duration = d.dayPack?.durationSeconds;
      if (Number.isFinite(duration) && Date.now() >= d.startedAt+duration*1000) pending.push(finish(d, d.startedAt+duration*1000));
    }
    return Promise.allSettled(pending);
  }
  let broadcast;
  try{
    broadcast=new BroadcastChannel("som-daily-quiz-records-v1");
    broadcast.onmessage=async event=>{
      if(!usable()||JSON.stringify(event.data?.scope)!==JSON.stringify(scope)||typeof event.data?.id!=="string")return;
      try {
        if(event.data.id==="pack-policy"){
          const rows=await readRows(scope);if(!usable())return;
          packSaved=rows.some(r=>r.kind==="pack");emit();return;
        }
        const value=await readDraftState(scope,event.data.id);
        if(!usable())return;
        if(value.submitted)adoptSubmission(event.data.id,value.submitted);
        else if(value.draft)adoptDraft(value.draft);
        emit();
      }catch{}
    };
  }catch{}
  const timer = setInterval(expire, 1000);
  function wake() { if (usable()&&document.visibilityState!=="hidden") { expire(); if (navigator.onLine!==false) { void refreshPack().then(()=>{if (signedIn()&&!denied) void sync();}); } } }
  window.addEventListener("online", wake);
  window.addEventListener("focus", wake);
  document.addEventListener("visibilitychange", wake);
  function dispose() {
    alive = false; clearInterval(timer); listeners.clear();broadcast?.close();
    window.removeEventListener("online", wake); window.removeEventListener("focus", wake);
    document.removeEventListener("visibilitychange", wake);
  }
  async function start(day) {
    await hydrate();
    if (!usable()) return null;
    const previous = active(day);
    if (previous) return previous;
    if (!packDay(day)) await refreshPack();
    if (!usable() || denied) return null;
    const data = packDay(day);
    if (!data) return null;
    let draft = { id: newId(), day, revision: data.revision, startedAt: Date.now(), answers: {}, index: 0, dayPack: data };
    const claim=queue.catch(()=>{}).then(()=>claimDraft(row("draft",draft.id,clone(draft))));
    queue=claim;
    try{draft=await claim;broadcast?.postMessage({scope,id:draft.id,kind:"draft"});}
    catch{storageError="Device storage could not save this quiz. Keep the page open and reconnect to sync.";}
    if(!usable())return null;
    const already=drafts.get(draft.id);
    if(already){adoptDraft(draft);draft=already;}else drafts.set(draft.id,draft);
    emit();
    return draft;
  }
  function subscribe(fn) {
    listeners.add(fn);
    if (fn() === false) listeners.delete(fn);
    return () => listeners.delete(fn);
  }
  function addStatus(node, text = "") {
    node.textContent = [text, storageError, owner === "guest" ? "Saved on this device. Sign in for future cross-device results."
      : state().pending ? state().pending+" result"+(state().pending===1?"":"s")+" waiting to sync." : "", syncError, conflictNotice].filter(Boolean).join(" ");
  }
  function card(day, host, open) {
    const description = make("p", "Timed self-assessment", "muted");
    const action = button("Open quiz", open, "btn primary");
    const status = make("div", "", "quiz-card-status", { role: "status" });
    host.append(description, action, status);
    subscribe(() => {
      if (!host.isConnected) return false;
      if(!accessReady&&!denied){description.textContent="Timed self-assessment";action.textContent="Open quiz";status.textContent="Checking course access…";return true;}
      const data = packDay(day), draft=!denied&&active(day), result=!denied&&latest(day);
      description.textContent = data ? data.questions.length + " questions · " +
        Math.ceil(data.durationSeconds/60) + " min · " + data.questions.length + " marks" : "Timed self-assessment";
      action.textContent = draft ? "Resume quiz" : result ? "View results" : "Start quiz";
      status.textContent = denied ? "Quiz unavailable" : draft ? "In progress" : result ? "Latest score: " + result.correct + "/" + result.total + " · " + percent(result.score)
        : "Not attempted";
      if (result && attempts.get(result.id)?.pending) status.textContent += " · Saved locally";
    });
    // Fetch without delaying the rest of the day view. The quiz can fail
    // independently of Watch, Read and Books.
    connect(false);
  }
  function dashboard(host, openHref) {
    // Registry IDs link only to known Concept Mind entries.
    if (!conceptPromise && getConcepts) conceptPromise=Promise.resolve(getConcepts()).then(items=>{
      if(usable()&&Array.isArray(items)){concepts=new Map(items.map(row=>[row[0],row[1]]));emit();}
    }).catch(()=>{});
    const panel = make("div", null, "quiz-dashboard");
    host.append(panel);
    subscribe(() => {
      if (!host.isConnected) return false;
      if(!accessReady&&!denied){panel.replaceChildren(make("p","Checking course quiz access…","quiz-status",{role:"status"}));return true;}
      if (denied) {panel.replaceChildren(make("p",loadError,"quiz-status", {role:"status"})); return true;}
      const s = pack ? aggregateQuiz(pack.days,state().attempts) : offlineSummary(days,state().attempts);
      const stats = make("section", null, "quiz-stats");
      function stat(value, label, detail) {
        const item = make("div", null, "card quiz-stat"); item.append(make("strong", value), make("span", label), make("small", detail, "muted")); stats.append(item);
      }
      stat(percent(s.score), "Latest accuracy", s.total ? s.correct + "/" + s.total + " correct answers" : "Across completed quizzes");
      stat(s.attemptedDays + " / " + days.length, "Quiz coverage", "Days attempted");
      stat(percent(s.firstScore), "First-attempt accuracy", "For comparison with latest results");
      const status = make("p", null, "quiz-status muted", {role:"status"});
      addStatus(status, loadError);
      const list = make("section", null, "card quiz-summary");
      list.append(make("h2", "Daily performance"));
      for (const d of days) {
        const r = s.days.find(r => r.day === d.num) || {};
        const item = make("article", null, "quiz-summary-row");
        const title = make("div", null, "quiz-summary-heading");
        title.append(make("strong", d.label), make("span", d.theme));
        const result = latest(d.num), draft = active(d.num);
        const details = make("div", null, "quiz-summary-score");
        details.append(make("strong", result ? result.correct + "/" + result.total : "—"));
        if (result) {
          const bar = make("span", null, "quiz-score-track", { role:"meter", "aria-label": d.label+" accuracy", "aria-valuemin":"0", "aria-valuemax":"100", "aria-valuenow": Math.max(0,Math.min(100, result.score)) });
          const fill = make("i"); fill.style.width = Math.max(0,Math.min(100,result.score)) + "%"; bar.append(fill);
          details.append(bar, make("small", "First: "+percent(r.first?.score)+" · Best: "+percent(r.best?.score), "muted"));
        } else details.append(make("small", draft ? "In progress" : "Not attempted", "muted"));
        item.append(title, details, link(draft ? "Resume" : result ? "Review / retake" : "Start quiz", openHref(d), "btn"));
        list.append(item);
      }
      panel.replaceChildren(stats, status, list);
      if (s.concepts?.length) {
        const incorrect = s.concepts.filter(c=>c.incorrect>0).sort((a,b)=>b.incorrect-a.incorrect).slice(0,12);
        if (incorrect.length) {
          const box = make("section", null, "card");
          box.append(make("h2", "Concepts to revisit"), make("p", "Based on your latest answers.", "muted"));
          const chips = make("div", null, "quiz-revisit");
          incorrect.forEach(c => {
            const title=(concepts?.get(c.id)||c.id.replace(/[-_]/g," "))+" · "+c.incorrect+"/"+c.total+" missed";
            if(concepts?.has(c.id)){
              const a=link(title,"https://learn.societyofmind.co/concepts/"+encodeURIComponent(c.id)+"/");
              a.target="_blank";a.rel="noopener noreferrer";chips.append(a);
            } else chips.append(make("span",title));
          });
          box.append(chips); panel.append(box);
        }
      }
      if(s.archivedAttempts?.length){
        const archive=make("details",null,"card");
        archive.append(make("summary","Earlier course results ("+s.archivedAttempts.length+")"),
          make("p","These quizzes belong to a day that is no longer in this course. Scores are preserved but excluded from current coverage.","muted"));
        for(const a of s.archivedAttempts)archive.append(make("p","Former day "+a.day+" · "+new Date(a.submittedAt).toLocaleDateString()+" · "+a.correct+"/"+a.total+" ("+percent(a.score)+")"));
        panel.append(archive);
      }
      // Preserve the scroll position and access to the dashboard while updates arrive.
    });
    connect(true);
  }

  async function exactDay(record) {
    const value = attempts.get(record.id);
    if (value?.dayPack?.revision === record.revision) return value.dayPack;
    const candidate = packDay(record.day);
    if (candidate?.revision === record.revision) return candidate;
    if (signedIn() && navigator.onLine !== false) {
      try {
        const old = await getRevision(record.day, record.revision);
        if (!usable()) return null;
        const verified=await prepareQuizPack(old,{courseId,expectedDays:[record.day]});
        const saved=verified.days.find(d=>d.revision===record.revision&&d.day===record.day);
        if (saved) {
          const data = attempts.get(record.id);
          if (data) { data.dayPack = saved; await store([row("attempt", record.id, data)]); }
          return saved;
        }
      } catch {}
    }
    return null;
  }
  function open(day, body, footer, {reviewMaterials,sourceControl}={}) {
    let stopped = false, uiTimer = null, unsubscribe = null, draft = null, result = null, resultDay = null, resultIndex = 0, viewToken = 0, refreshQuestionAnswers=null, checkingSubmit=false;
    const view = make("div", null, "quiz-flow");
    body.replaceChildren(view); footer.replaceChildren();
    const close = () => {
      stopped = true; viewToken++; clearInterval(uiTimer); unsubscribe?.();
    };
    const onScreen = () => !stopped && usable() && view.isConnected;
    function status(text, retry) {
      clearInterval(uiTimer);
      view.replaceChildren(make("p", text, "quiz-status", {role:"status"}));
      if (retry) view.append(button("Retry", retry, "btn primary"));
      footer.replaceChildren();
    }
    function navigation(data, index, answers, jump, review) {
      const nav = make("div", null, "quiz-nav", { role:"group", "aria-label":"Question navigator" });
      data.questions.forEach((q, i) => {
        const isAnswered = answered(answers?.[q.id]);
        const label = "Question "+(i+1)+(isAnswered?", answered":", unanswered");
        const b = button(String(i+1), () => jump(i), "quiz-dot"+(isAnswered?" answered":""));
        b.setAttribute("aria-label", label);
        if (i===index) b.setAttribute("aria-current","step");
        if (review) {
          const grade = scoreQuiz(data, answers).results[i];
          b.classList.add(grade.correct ? "correct" : grade.answered ? "incorrect" : "unanswered");
        }
        nav.append(b);
      });
      return nav;
    }
    function count(d) { return d.dayPack.questions.filter(q=>answered(d.answers[q.id])).length; }
    function go(index) {
      if (!onScreen() || !draft || !drafts.has(draft.id)) return;
      draft.index = Math.max(0,Math.min(draft.dayPack.questions.length-1,index));
      saveDraft(draft,{index:draft.index}); question(true);
    }
    async function submit() {
      if (!draft || !drafts.has(draft.id) || checkingSubmit) return;
      if (Date.now() >= draft.startedAt + draft.dayPack.durationSeconds*1000) { void finish(draft); return; }
      const target=draft;
      checkingSubmit=true;
      try {
        // Check the actual durable answer count before warning, including
        // changes made in another tab whose broadcast may be delayed.
        await queue.catch(()=>{});
        const latest=await readDraftState(scope,target.id);
        if(!onScreen()||draft!==target)return;
        if(latest.submitted){adoptSubmission(target.id,latest.submitted);emit();return;}
        adoptDraft(latest.draft);refreshQuestionAnswers?.();
      }catch{/* The local copy remains usable if device storage is unavailable. */}
      finally{checkingSubmit=false;}
      if(!onScreen()||draft!==target||!drafts.has(target.id))return;
      if(Date.now()>=target.startedAt+target.dayPack.durationSeconds*1000){void finish(target);return;}
      const blank = draft.dayPack.questions.length-count(draft);
      if (!blank) { void finish(draft); return; }
      if (view.querySelector(".quiz-confirm")) return;
      const warning = make("div", null, "quiz-confirm", {role:"alert"});
      warning.append(make("strong", blank+" unanswered question"+(blank===1?"":"s")+". Submit anyway?"));
      const controls = make("div", null, "quiz-controls");
      controls.append(button("Keep working", () => warning.remove()), button("Submit now", () => { warning.remove(); void finish(draft); }, "btn primary"));
      warning.append(controls); view.append(warning);
      warning.querySelector("button")?.focus();
    }
    function question(focus=false) {
      if (!onScreen() || !draft || !drafts.has(draft.id)) return;
      clearInterval(uiTimer);
      const data = draft.dayPack, i=draft.index, q=data.questions[i];
      const top = make("div", null, "quiz-flow-top"), remaining = make("strong", "", "quiz-timer", {role:"timer","aria-label":"Time remaining"});
      const timeBox=make("span",null,"quiz-time-box");timeBox.append(make("small","Time left","muted"),remaining);
      const meta = make("span", "", "muted", {role:"status"});
      top.append(meta, timeBox);
      const nav = navigation(data, i, draft.answers, go, false);
      const questionPanel = make("section", null, "quiz-question");
      const heading = make("h2", "Question "+(i+1)+" of "+data.questions.length, "quiz-question-number", {tabindex:"-1"});
      questionPanel.append(heading, make("p", q.prompt, "quiz-prompt"));
      function updateAnswer(value) {
        if (!drafts.has(draft.id) || completing.has(draft.id) || Date.now()>=draft.startedAt+data.durationSeconds*1000) { expire(); return; }
        if (answered(value)) draft.answers[q.id]=value;
        else delete draft.answers[q.id];
        saveDraft(draft,{question:q.id,answer:value});
        refreshQuestionAnswers?.();
      }
      if (q.type==="mcq") {
        const choices = make("div", null, "quiz-options", {role:"radiogroup","aria-label":"Choose one answer"});
        orderedOptions(q,draft.id).forEach(opt => {
          const radio = make("input", null, "", { type:"radio", name:"quiz-option", value: opt.id });
          radio.checked = draft.answers[q.id]===opt.id;
          radio.addEventListener("change", () => { if (radio.checked) updateAnswer(opt.id); });
          const label=make("label",null,"quiz-option");
          label.append(radio, make("span",opt.text)); choices.append(label);
        });
        questionPanel.append(choices);
      } else {
        const label = make("label", "Your answer"+(q.units?" ("+q.units+")":""), "quiz-numeric");
        const field = make("input", null, "", { type:"text", inputmode:"text", autocomplete:"off", spellcheck:"false", maxlength:"80" });
        field.value = draft.answers[q.id] ?? "";
        field.addEventListener("input",()=>{field.value=field.value.replace(/−/g,"-").replace(/[\x00-\x1f\x7f]/g,"").slice(0,80);updateAnswer(field.value);});
        label.append(field); questionPanel.append(label, make("small","Enter a number, including negative numbers or scientific notation."+
          (q.tolerance>0?" Accepted tolerance: ±"+q.tolerance+(q.units?" "+q.units:"")+".":""), "muted"));
      }
      const saveInfo=make("p", null, "quiz-status muted"); addStatus(saveInfo);
      const clear=button("Clear answer", () => { updateAnswer(""); question(true); });
      questionPanel.append(clear);
      view.replaceChildren(top, nav, questionPanel, saveInfo);
      const prev = button("← Previous",()=>go(i-1)); prev.disabled=i===0;
      const next = button("Next →",()=>go(i+1)); next.disabled=i===data.questions.length-1;
      footer.replaceChildren(prev, next, button("Submit quiz", submit, "btn primary"));
      function updateTimer() {
        if (!onScreen() || !drafts.has(draft.id)) { clearInterval(uiTimer); return; }
        const seconds=(draft.startedAt+data.durationSeconds*1000-Date.now())/1000;
        remaining.textContent = formatTime(seconds);
        remaining.classList.toggle("urgent", seconds <= 60);
        if(seconds<=0) { clearInterval(uiTimer); void finish(draft); }
      }
      refreshQuestionAnswers=()=>{
        if(!draft||!questionPanel.isConnected||draft.index!==i)return;
        meta.textContent=count(draft)+"/"+data.questions.length+" answered";
        data.questions.forEach((item,index)=>{
          const yes=answered(draft.answers[item.id]),dot=nav.children[index];
          dot?.classList.toggle("answered",yes);dot?.setAttribute("aria-label","Question "+(index+1)+(yes?", answered":", unanswered"));
        });
        questionPanel.querySelectorAll('input[type="radio"]').forEach(n=>{n.checked=draft.answers[q.id]===n.value;});
        const field=questionPanel.querySelector(".quiz-numeric input");
        if(field&&field.value!==String(draft.answers[q.id]??""))field.value=String(draft.answers[q.id]??"");
        const warning=view.querySelector(".quiz-confirm strong"),blank=data.questions.length-count(draft);
        if(warning)warning.textContent=blank?blank+" unanswered question"+(blank===1?"":"s")+". Submit anyway?":"All questions answered. Submit now?";
      };
      refreshQuestionAnswers();
      uiTimer=setInterval(updateTimer, 250); updateTimer();
      if (focus) { body.scrollTop=0; heading.focus({preventScroll:true}); }
    }
    async function review(record) {
      if (!onScreen() || !record) return;
      clearInterval(uiTimer); draft=null;
      result=record; resultIndex=0; resultDay=null;
      const token=++viewToken;
      resultScreen();
      const exact = await exactDay(record);
      if (!onScreen()||token!==viewToken) return;
      resultDay=exact; resultScreen();
    }
    function resultScreen() {
      if (!onScreen() || !result) return;
      const score=make("section",null,"quiz-result");
      score.append(make("p","Quiz result","quiz-kicker"),make("strong",result.correct+"/"+result.total,"quiz-result-score"),
        make("p", percent(result.score)+" · "+formatTime(result.timeTakenSeconds)+" taken","quiz-result-meta"));
      const records=Array.from(attempts.values()).map(v=>v.attempt).filter(a=>matchesDay(byNum(day),a)).sort(recent);
      if (records.length>1) {
        const label=make("label","Review attempt","quiz-attempt-select");
        const select=make("select");
        for (const r of records) {
          const option=make("option",new Date(r.submittedAt).toLocaleString()+" · "+r.correct+"/"+r.total,"",{value:r.id});
          select.append(option);
        }
        select.value=result.id;
        select.addEventListener("change",()=>void review(records.find(a=>a.id===select.value)));
        label.append(select); score.append(label);
      }
      const note=make("p",null,"quiz-status muted",{role:"status"}); addStatus(note);
      view.replaceChildren(score,note);
      if(reviewMaterials)view.append(button("Review today's materials",reviewMaterials));
      const retake=button("Retake quiz",async()=>{
        retake.disabled=true;
        const d=await start(day);
        if (!onScreen()) return;
        if (!d) { status(loadError || "Questions unavailable.", load); return; }
        draft=d; result=null; question(true);
      },"btn primary");
      const prev=button("← Previous",()=>showResultQuestion(resultIndex-1)), next=button("Next →",()=>showResultQuestion(resultIndex+1));
      footer.replaceChildren(prev,next,retake);
      function showResultQuestion(i) {
        resultIndex=i; resultScreen(); body.scrollTop=0;
        view.querySelector(".quiz-question-number")?.focus({preventScroll:true});
      }
      if (!resultDay) {
        view.append(make("p","The exact question pack for this attempt will appear when available. Your score is preserved.","muted"));
        prev.disabled=next.disabled=true; return;
      }
      const grades=scoreQuiz(resultDay,result.answers).results, grade=grades[resultIndex], q=resultDay.questions[resultIndex];
      const nAnswered=grades.filter(x=>x.answered).length;
      const totals=make("p",result.correct+" correct · "+(nAnswered-result.correct)+" incorrect · "+(result.total-nAnswered)+" unanswered","muted");
      score.append(totals);
      view.append(navigation(resultDay,resultIndex,result.answers,showResultQuestion,true));
      const questionPanel=make("section",null,"quiz-question quiz-review-question");
      questionPanel.append(make("h2","Question "+(resultIndex+1)+" of "+result.total,"quiz-question-number",{tabindex:"-1"}),
        make("p",q.prompt,"quiz-prompt"),
        make("span",grade.correct?"Correct":grade.answered?"Incorrect":"Unanswered","quiz-grade "+(grade.correct?"correct":"incorrect")));
      const display=value => q.type==="mcq" ? q.options.find(o=>o.id===value)?.text : (value==null?"":String(value)+(q.units?" "+q.units:""));
      const correct=q.type==="mcq"?q.correctOption:q.answer;
      questionPanel.append(make("div","Your answer: "+(grade.answered?display(result.answers[q.id])||String(result.answers[q.id]):"—"),"quiz-answer"),
        make("div","Correct answer: "+display(correct),"quiz-answer correct"));
      if(q.type==="mcq"){
        const choices=make("ul",null,"quiz-review-options");
        for(const option of orderedOptions(q,result.id)){
          const tags=[option.id===q.correctOption?"Correct answer":"",option.id===result.answers[q.id]?"Your selection":""].filter(Boolean);
          const item=make("li",option.text,option.id===q.correctOption?"correct":"");
          if(tags.length)item.append(make("small",tags.join(" · "),"muted"));
          choices.append(item);
        }
        questionPanel.append(choices);
      }else if(q.tolerance>0) questionPanel.append(make("small","Accepted tolerance: ±"+q.tolerance+(q.units?" "+q.units:""),"muted"));
      questionPanel.append(make("h3","Explanation"),make("p",q.explanation,"quiz-explanation"));
      const source=sourceControl?.(q.source) || link("Review material: "+q.source.label,new URL(q.source.url,"https://learn.societyofmind.co").href,"quiz-source");
      if(source.tagName==="A"){source.target="_blank";source.rel="noopener noreferrer";}
      questionPanel.append(source);
      view.append(questionPanel);
      prev.disabled=resultIndex===0; next.disabled=resultIndex===result.total-1;
    }
    async function load() {
      const token=++viewToken;
      status("Loading quiz…");
      await hydrate();await expire();
      if (!onScreen()||token!==viewToken) return;
      if (privateCourse && navigator.onLine!==false) {
        await refreshPack();
        if (!onScreen()||token!==viewToken) return;
        if (denied) {status(loadError,load);return;}
      }
      // Review a durable local result or resume an attempt without a network
      // dependency. Fetching is only mandatory if no compatible pack is cached.
      draft=active(day);
      if (draft) { result=null; question(true); return; }
      let last=latest(day);
      if (!last && signedIn() && navigator.onLine!==false) {
        await sync();
        if (!onScreen()||token!==viewToken) return;
        last=latest(day);
      }
      if (last) { await review(last); return; }
      draft=await start(day);
      if (!onScreen()||token!==viewToken) return;
      if (!draft) { status(loadError||"Questions are not available on this device.", load); return; }
      result=null; question(true);
    }
    unsubscribe=subscribe(()=>{
      if (!onScreen()) return false;
      if (denied) {status(loadError,load);return true;}
      if(draft&&!completing.has(draft.id))refreshQuestionAnswers?.();
      if(draft&&completing.has(draft.id)){
        view.querySelectorAll("input,button").forEach(n=>{n.disabled=true;});
        footer.querySelectorAll("button").forEach(n=>{n.disabled=true;});
      }
      if (draft && !drafts.has(draft.id) && attempts.has(draft.id)) { const done=attempts.get(draft.id).attempt; draft=null; void review(done); }
      else if(result){
        const updated=attempts.get(result.id)?.attempt;
        if(updated && (updated.score!==result.score || canonicalQuizJSON(updated.answers)!==canonicalQuizJSON(result.answers)))void review(updated);
        else {const note=view.querySelector(".quiz-status");if(note)addStatus(note);}
      }
      return true;
    });
    void load();
    connect(false);
    return close;
  }
  async function download() {
    await hydrate();
    if (!usable()) return false;
    if(await store([row("policy","pack",true)])===false)return false;
    await refreshPack();
    if(usable()&&!denied&&accessReady&&pack&&!packSaved){
      const pending=queue.catch(()=>{}).then(()=>cachePack(row("pack","current",pack)));
      queue=pending;
      try{packSaved=await pending;}catch{packSaved=false;}
    }
    broadcast?.postMessage({scope,id:"pack-policy"});emit();
    return !!(usable()&&!denied&&accessReady&&pack&&packSaved);
  }
  async function removeDownload(){
    await hydrate();if(!usable())return false;
    if(await store([row("policy","pack",false)],[[...scope,"pack","current"]])===false)return false;
    packSaved=false;broadcast?.postMessage({scope,id:"pack-policy"});emit();
    return usable();
  }
  async function downloaded(){await hydrate();return usable()&&packSaved;}
  return { card, dashboard, open, dispose, state, sync, latest, active, download, removeDownload, downloaded };
}
