// One Drive session per Learn account, for starter Colab copies and study notes.
// Tokens remain in this trusted top-level module's memory; local storage holds
// only the account/root binding. No credentials are passed to the editor frame.
const CLIENT_ID = "1029426721779-4bbc11tes012flcho0f3n4k7o13n0j0q.apps.googleusercontent.com";
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const ABOUT = "https://www.googleapis.com/drive/v3/about?fields=user(permissionId,displayName)";
const KEY = "som-learn-drive-v1:";
let ownerResolver = null, subjectResolver = null, hintedSubject = null, hintedOwner = null, live = null, authorizing = null, gis, providerModule;
let hostBound = false, epoch = 0, nativeRefreshRequired=false;
const chooseAccountOwners=new Set();
const validOwner = o => typeof o === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(o) && o !== "guest" ? o : null;
const currentSubject=()=>subjectResolver?subjectResolver():hintedSubject;
const identityScopes=["openid","https://www.googleapis.com/auth/userinfo.profile","https://www.googleapis.com/auth/userinfo.email"];
const currentOwner = () => validOwner(ownerResolver ? ownerResolver() : hintedOwner);
const guard = o => { if (!o || o !== currentOwner()) throw Error("Learn account changed. Reopen Notebooks before syncing."); };
// Dedicated main-frame-only Android WebMessageListener; deliberately not a
// token-returning Capacitor plugin method (legacy interfaces reach iframes).
let nativeQueue=null;
const nativeBridge=()=>globalThis.window?.studyDriveAuthBridge;
const iosBridge=()=>globalThis.window?.__somIOSNative===true?globalThis.window?.__somIOSGoogleAuth:null;
const iosShell=()=>globalThis.window?.__somIOSNative===true||String(globalThis.navigator?.userAgent||"").includes("SoMLearnIOS/1");
const isNative=()=>!!(globalThis.window?.tabletOffline||iosShell()||globalThis.Capacitor?.isNativePlatform?.());
const native=()=>nativeBridge()?{authorize:nativeAuthorize}:iosBridge()?.authorize?{authorize:opts=>iosBridge().authorize(opts)}:null;
function nativeAuthorize({interactive,force,selectAccount}) {
  const bridge=nativeBridge();
  if(!bridge?.postMessage)return Promise.reject(Error("Secure Google Drive bridge unavailable. Update Android System WebView."));
  if(nativeQueue)return Promise.reject(Error("Google authorization already open."));
  return new Promise((resolve,reject)=>{
    const id=crypto.randomUUID(), finish=(err,result)=>{
      if(nativeQueue?.id!==id)return;clearTimeout(nativeQueue.timeout);nativeQueue=null;bridge.onmessage=null;
      err?reject(err):resolve(result);
    };
    nativeQueue={id,timeout:setTimeout(()=>finish(Error("Google authorization timed out. Try again.")),120000)};
    bridge.onmessage=event=>{try {
      const value=JSON.parse(event.data);if(value.id!==id)return;
      finish(value.error?Error(value.error):null,value);
    }catch{finish(Error("Google authorization failed."));}};
    try{bridge.postMessage(JSON.stringify({method:"authorize",id,interactive,force,selectAccount}));}
    catch{finish(Error("Secure Google Drive bridge unavailable."));}
  });
}
function readBinding(owner) {
  if (!owner) return null;
  try {
    const b=JSON.parse(localStorage.getItem(KEY+owner)||"null");
    if (b?.owner===owner && typeof b.accountId==="string" && b.accountId.length>0 && b.accountId.length<200 &&
      (b.folderId==null || typeof b.folderId==="string" && /^[A-Za-z0-9_-]{1,200}$/.test(b.folderId))) return b;
  } catch {}
  return null;
}
function writeBinding(b) {
  guard(b.owner);
  const clean={owner:b.owner,accountId:b.accountId,displayName:String(b.displayName||"Google Drive").slice(0,120),folderId:b.folderId||null,disconnected:b.disconnected===true};
  try {localStorage.setItem(KEY+b.owner,JSON.stringify(clean));}
  catch {throw Error("Could not save the Drive connection on this device.");}
  return clean;
}
function offlineError() { return Error("Google Drive needs authorization. Connect it from the study panel or notebook setup; unsynced changes stay on this device."); }
function scopeCheck(t) {
  if(!t?.accessToken || !Array.isArray(t.grantedScopes) || !t.grantedScopes.includes(SCOPE))throw Error("Google Drive access was not granted.");
  if(t.grantedScopes.some(s=>/^https:\/\/www\.googleapis\.com\/auth\/drive(?:\.readonly|\.metadata(?:\.readonly)?)?$/.test(s)))throw Error("Google returned broader file permissions than requested. Revoke prior broad access before using limited mode.");
  if(currentSubject()&&!t.grantedScopes.every(s=>[SCOPE,"openid","profile","email",...identityScopes].includes(s)))throw Error("Unexpected Google scope.");
  return t;
}
export function loadGoogle() {
  if(currentSubject()&&!isNative())return Promise.resolve();
  if(native())return Promise.resolve();
  if(isNative())return Promise.reject(Error(iosShell()?"Secure Google Drive bridge unavailable. Reload Learn and reconnect.":"Secure Google Drive bridge unavailable. Update Android System WebView."));
  if(globalThis.window?.google?.accounts?.oauth2)return Promise.resolve();
  if(!globalThis.document)return Promise.reject(Error("Google authorization is unavailable."));
  gis ||= new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://accounts.google.com/gsi/client"; script.async=true;
    script.onload=()=>window.google?.accounts?.oauth2?resolve():reject(Error("Google sign-in unavailable"));
    script.onerror=()=>{gis=null;reject(Error("Google sign-in could not load. Check your connection."));};
    document.head.appendChild(script);
  });
  return gis;
}
function webToken(selectAccount) {
  return new Promise((resolve,reject)=>{
    const client=window.google.accounts.oauth2.initTokenClient({
      client_id:CLIENT_ID,scope:[SCOPE,...(currentSubject()?identityScopes.slice(0,2):[])].join(" "),include_granted_scopes:false,
      ...(currentSubject()?{login_hint:currentSubject()}:{}),
      callback:r=>{
        const granted=String(r?.scope||"").split(/\s+/).filter(Boolean);
        if(r?.access_token && window.google.accounts.oauth2.hasGrantedAllScopes(r,SCOPE))resolve({accessToken:r.access_token,grantedScopes:granted.length?granted:[SCOPE],expiresIn:r.expires_in});
        else reject(Error("Google Drive access was not granted."));
      },
      error_callback:e=>reject(Error(e?.type==="popup_closed"?"Google sign-in was closed before finishing.":e?.type==="popup_failed_to_open"?"Allow pop-ups for Learn, then try again.":"Google sign-in failed.")),
    });
    // Google decides whether account choice/consent is necessary. Don't force
    // a new consent screen for every course, and never attempt silent popups.
    client.requestAccessToken({prompt:selectAccount?"select_account":""});
  });
}
// The Learn Google sign-in already covers limited Drive access. The Learn API
// returns a short-lived token for the signed-in account, so notebooks, Colab
// copies and private courses never open a second Google sign-in.
const API="https://api.societyofmind.co";
async function learnToken(){
  const subject=currentSubject(),owner=currentOwner();if(!subject||!owner)return null;
  let a;try{a=JSON.parse(localStorage.getItem("cpp-refresh-account-v1")||"null");}catch{}
  if(String(a?.user?.id)!==owner||a.user.googleSub!==subject||!(a.cookie===true||a.token))return null;
  const r=await fetch(API+"/drive/token",{method:"POST",cache:"no-store",redirect:"error",...(a.token?{headers:{Authorization:"Bearer "+a.token}}:{credentials:"include",headers:{"X-Learn-Account":owner}})});
  if([401,403,404].includes(r.status))return null;
  if(!r.ok)throw Error("Google Drive is unavailable. Try again.");
  const t=await r.json();if(t?.googleSub!==subject)throw Error("Learn account changed. Reopen Notebooks before syncing.");
  return {accessToken:t.accessToken,grantedScopes:t.grantedScopes,expiresIn:t.expiresIn};
}
// Google sign-in for Learn itself, returning to this page afterwards.
export function signInWithGoogle(){
  try{sessionStorage.setItem("learn-after-login",JSON.stringify({path:location.pathname+location.search,hash:location.hash,at:Date.now()}));}catch{}
  const a=document.createElement("a");a.hidden=true;a.href=API+"/login?return="+encodeURIComponent(location.origin+location.pathname+(window.tabletOffline?location.search:""));
  document.body.append(a);a.click();a.remove();
}
async function request(interactive,force,selectAccount) {
  const covered=await learnToken();if(covered)return scopeCheck(covered);
  if(currentSubject()&&!iosShell()){
    if(!interactive)throw offlineError();
    signInWithGoogle();throw Error("Opening Google sign-in…");
  }
  const n=native();
  if(n?.authorize) { nativeRefreshRequired=!!(force||nativeRefreshRequired);const t=scopeCheck(await n.authorize({interactive,force:nativeRefreshRequired,selectAccount}));nativeRefreshRequired=false;return t;}
  if(!interactive)throw offlineError();
  await loadGoogle();
  return scopeCheck(await webToken(selectAccount));
}
function active(owner) { return live?.owner===owner && live.subject===currentSubject() && live.expiresAt>Date.now(); }
export async function driveRequest(url,init={}) {
  const u=new URL(url);if(u.protocol!=="https:"||u.hostname!=="www.googleapis.com"||u.username||u.password||u.port)throw Error("Invalid Drive API destination.");
  const transport=globalThis.Capacitor?.Plugins?.CapacitorHttp||globalThis.window?.Capacitor?.Plugins?.CapacitorHttp;
  if(!transport?.request)return fetch(url,{...init,credentials:"omit",redirect:"error"});
  const r=await transport.request({url,method:init.method||"GET",headers:init.headers||{},...(init.body!==undefined?{data:init.body}:{}),disableRedirects:true,connectTimeout:30000,readTimeout:120000,responseType:"text"});
  const body=typeof r.data==="string"?r.data:JSON.stringify(r.data);
  return new Response([204,205,304].includes(Number(r.status))?null:body,{status:Number(r.status),headers:r.headers||{}});
}
async function verifySubject(token,expected){
  if(!expected)return;
  const r=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:"Bearer "+token},credentials:"omit",redirect:"error",cache:"no-store"});
  if(!r.ok||(await r.json()).sub!==expected)throw Error("Connect the same Google account used to sign into Learn.");
}
async function identify(token) {
  const r=await driveRequest(ABOUT,{headers:{Authorization:"Bearer "+token}});
  if(!r.ok){if(r.status===401)nativeRefreshRequired=true;throw Error("Could not verify the Google Drive account.");}
  const data=await r.json();
  if(typeof data?.user?.permissionId!=="string"||!data.user.permissionId)throw Error("Google Drive account identity is unavailable.");
  return {accountId:data.user.permissionId,displayName:data.user.displayName||"Google Drive"};
}
export async function getDriveAccess({owner,interactive=false,force=false}={}) {
  // Existing notebook setup supplies its Learn owner. Once the app host has
  // bound its dynamic account callback, callers may not override that owner.
  if(!ownerResolver && owner!==undefined)hintedOwner=owner;
  const o=currentOwner();guard(o);if(owner!==undefined&&owner!==o)throw Error('Learn account changed before Google Drive authorization.');
  if(active(o)&&!force)return live.accessToken;
  if(force||live?.owner!==o)live=null;
  if(authorizing?.owner===o&&!authorizing.cancelled)return authorizing.promise;
  if(authorizing)throw Error("Another Google authorization is in progress.");
  const startEpoch=epoch,subject=currentSubject();const same=()=>{guard(o);if(startEpoch!==epoch||subject!==currentSubject())throw Error('Drive connection changed during authorization.');};
  const promise=(async()=>{
    const initial=readBinding(o);
    const t=await request(interactive,force,interactive&&(!initial||initial.disconnected||chooseAccountOwners.has(o)));same();
    await verifySubject(t.accessToken,subject);same();
    const id=await identify(t.accessToken);same();
    const previous=readBinding(o);
    if(previous&&previous.accountId!==id.accountId){chooseAccountOwners.add(o);throw Error("This Learn profile is connected to a different Google Drive account. Reconnect using the original Google account; switching the bound account is not supported.");}
    chooseAccountOwners.delete(o);
    const binding=writeBinding({...id,owner:o,folderId:previous?.folderId});
    live={...binding,subject,accessToken:t.accessToken,expiresAt:Date.now()+Math.max(0,Math.min(Number(t.expiresIn)||1800,3600)-120)*1000};
    return live.accessToken;
  })();
  authorizing={owner:o,promise};
  try{return await promise;}finally{if(authorizing?.promise===promise)authorizing=null;}
}
export function invalidateDriveAccess({owner,token}={}) {
  // Unusable tokens must not be retried by the next explicit Connect.
  if(live?.owner===owner&&live.accessToken===token){live=null;nativeRefreshRequired=true;}
}
export function assertDriveAccess({owner,token}={}) {
  guard(owner);
  if (!active(owner) || live.accessToken!==token || readBinding(owner)?.disconnected) throw offlineError();
}
export function driveSessionStatus() {
  const o=currentOwner(), b=readBinding(o);
  if(live&&live.owner!==o){live=null;epoch++;}
  return {owner:o,accountId:b?.accountId||null,displayName:b?.displayName||"",folderId:b?.folderId||null,google:!!currentSubject(),disconnected:b?.disconnected===true,connected:!!b&&!b.disconnected,workspaceConnected:!!b?.folderId&&!b.disconnected,needsAuthorization:!active(o)};
}
async function provider() {
  if(!providerModule)providerModule=import("./notebooks/src/cloud.js").then(m=>{
    m.configureGoogleSessionRuntime({
      context:currentOwner,generation:()=>epoch,
      authorize:async({scopes,interactive})=>{
        if(scopes.length!==1||scopes[0]!==SCOPE)throw Error("Study notebooks only request limited Drive access.");
        const token=await getDriveAccess({interactive,force:!interactive});
        return {accessToken:token,grantedScopes:[SCOPE]};
      },
      read:async()=>{
        const owner=currentOwner(), b=readBinding(owner);
        if(!b?.folderId)return null;
        return {provider:"google",mode:"selected",learnOwner:owner,learnEpoch:epoch,accountId:b.accountId,displayName:b.displayName,folderId:b.folderId,
          accessToken:active(owner)?live.accessToken:null,expiresAt:active(owner)?live.expiresAt:0};
      },
      write:async c=>{
        guard(c.learnOwner);if(c.learnEpoch!==epoch)throw Error('Google Drive connection changed');
        const b=readBinding(c.learnOwner);
        if(!b || b.accountId!==c.accountId || b.folderId&&b.folderId!==c.folderId)throw Error("Drive workspace identity changed.");
        writeBinding({...b,folderId:c.folderId});
      },
      clear:async()=>disconnectDrive()
    });
    return m;
  }).catch(e=>{providerModule=null;throw e});
  return providerModule;
}
export async function connectDrive({interactive=true,allowCreate=false}={}) {
  const owner=currentOwner();guard(owner);
  const m=await provider();guard(owner);
  // Explicit Connect gets/refreshes authorization; reuse the same token for
  // both Colab and study notes. A missing known root is never replaced.
  try {
    const c=await m.connect("google","selected",{allowCreate});guard(owner);
    return c;
  } catch (e) {
    // A token can be revoked before its reported expiry. If root discovery
    // receives 401, the next explicit user click must acquire a fresh token.
    if(e.status===401 && currentOwner()===owner) { live=null;nativeRefreshRequired=true;throw offlineError(); }
    throw e;
  }
}
// Connect without asking anything when the Learn sign-in already covers Drive.
// Creates the private folder only for an account that never had one here.
// The notebook and the course's quiet setup can both ask at once. They share one
// attempt: two at the same time cancelled each other and left neither connected.
let connecting=null;
export async function autoConnectDrive({allowCreate=false}={}){
  const owner=currentOwner();
  while(connecting?.owner===owner){
    const {promise,creates}=connecting;if(creates||!allowCreate)return promise;
    await promise.catch(()=>{});if(currentOwner()!==owner)return false;
    if(driveSessionStatus().workspaceConnected&&!driveSessionStatus().needsAuthorization)return true;
  }
  const attempt={owner,creates:allowCreate,promise:autoConnect(allowCreate)};connecting=attempt;
  try{return await attempt.promise;}finally{if(connecting===attempt)connecting=null;}
}
async function autoConnect(allowCreate){
  const owner=currentOwner();if(!owner||!currentSubject()||readBinding(owner)?.disconnected)return false;
  try{await getDriveAccess({interactive:false});}catch(e){if(/needs authorization/.test(e.message))return false;throw e;}
  try{await connectDrive({interactive:true,allowCreate:false});}
  catch(e){if(!allowCreate||readBinding(owner)?.folderId||!String(e?.message).startsWith("No private workspace is visible"))throw e;await connectDrive({interactive:true,allowCreate:true});}
  return true;
}
export function disconnectDrive() {
  const owner=currentOwner();
  const b=readBinding(owner);if(b)writeBinding({...b,disconnected:true});
  live=null;epoch++;
  // In-flight operations recheck account/context and binding; a late callback
  // cannot reconnect unless it belongs to the current explicit authorization.
  if(authorizing) authorizing.cancelled=true;
  // iOS SDK sign-out is local only; epochs above invalidate all in-flight JS.
  iosBridge()?.disconnect?.().catch(()=>{});
}
const onlyGoogle=p=>{if(p!=="google"&&p!=="gdrive")throw Error("Study notebooks use your connected Google Drive.");};
const guarded=async(fn)=>{const owner=currentOwner();guard(owner);const binding=readBinding(owner);if(!binding?.folderId||binding.disconnected)throw Error("Connect the shared Drive workspace first.");const result=await fn(await provider(),binding.accountId);guard(owner);if(readBinding(owner)?.disconnected||readBinding(owner)?.accountId!==binding.accountId||readBinding(owner)?.folderId!==binding.folderId)throw Error("Drive workspace changed during sync.");return result;};
export const studyDriveAdapter=Object.freeze({
  listConnections:async()=>{const s=driveSessionStatus();return s.workspaceConnected?[{provider:"google",accountId:s.accountId,displayName:s.displayName,folderId:s.folderId,mode:"selected"}]:[];},
  connect:async(p,mode="selected",options={})=>{onlyGoogle(p);if(mode!=="selected")throw Error("Study notebooks use limited Drive access.");return connectDrive({interactive:true,allowCreate:options.allowCreate===true});},
  disconnect:async p=>{onlyGoogle(p);disconnectDrive();},
  listPrivate:(p,prefix="",options={})=>{onlyGoogle(p);return guarded((m,id)=>m.listPrivate("google",prefix,{...options,accountId:options.accountId||id}));},
  readPrivate:(p,path,options={})=>{onlyGoogle(p);return guarded((m,id)=>m.readPrivate("google",path,{...options,accountId:options.accountId||id}));},
  uploadPrivate:(p,path,bytes,options={})=>{onlyGoogle(p);return guarded((m,id)=>m.uploadPrivate("google",path,bytes,{...options,accountId:options.accountId||id}));},
  // Only after Drive confirms the new notebook file: the ones it replaces.
  removePrivate:(p,change,options={})=>{onlyGoogle(p);return guarded((m,id)=>m.removePrivate("google",change,{...options,accountId:options.accountId||id}));},
  // Names and folders as the learner sees them in Drive.
  arrangePrivate:(p,entries,placeOf,options={})=>{onlyGoogle(p);return guarded((m,id)=>m.arrangePrivate("google",entries,placeOf,{...options,accountId:options.accountId||id}));},
  status:driveSessionStatus,
  loadGoogle
});
export function bindStudyDriveHost({owner,googleSub}={}) {
  if(typeof owner!=="function")throw Error("Study Drive host requires a Learn account resolver.");
  ownerResolver=owner;subjectResolver=typeof googleSub==="function"?googleSub:null;
  if(live&&(live.owner!==currentOwner()||live.subject!==currentSubject())){live=null;epoch++;}
  if(!hostBound&&globalThis.window) {
    const cap=Object.freeze({adapter:studyDriveAdapter,connectDrive,disconnectDrive,driveSessionStatus,loadGoogle});
    Object.defineProperty(window,"__somStudyDriveHost",{value:cap,configurable:false,writable:false});
    hostBound=true;
  }
  // Only accounts without Google sign-in still use the browser popup; load it
  // before the user's click to avoid breaking popup activation.
  if(currentOwner()&&!currentSubject())loadGoogle().catch(()=>{});
  return studyDriveAdapter;
}

// Signup authorization proved both account identity and limited Drive scope. Never
// cache the access token; only the verified Drive account/root binding persists.
export async function seedGoogleDriveGrant({owner,googleSub,accessToken,grantedScopes,expiresIn}={}){
  if(!ownerResolver){hintedOwner=owner;hintedSubject=googleSub;}
  guard(owner);if(!googleSub||googleSub!==currentSubject())throw Error("Learn Google account changed.");
  const start=epoch,same=()=>{guard(owner);if(start!==epoch||googleSub!==currentSubject())throw Error("Learn Google account changed.");};
  const grant=scopeCheck({accessToken,grantedScopes,expiresIn});
  if(!grantedScopes.every(s=>[SCOPE,"openid","profile","email",...identityScopes].includes(s)))throw Error("Unexpected Google scope.");
  await verifySubject(accessToken,googleSub);same();const id=await identify(accessToken);same();
  const prior=readBinding(owner);if(prior&&prior.accountId!==id.accountId)throw Error("Drive account changed.");
  const binding=writeBinding({...id,owner,folderId:prior?.folderId});
  live={...binding,subject:googleSub,accessToken:grant.accessToken,expiresAt:Date.now()+Math.max(0,Math.min(Number(expiresIn)||0,3600)-120)*1000};
  return driveSessionStatus();
}
