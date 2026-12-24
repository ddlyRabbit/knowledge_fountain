import {createMembershipClient,membershipPanel} from './membership-client.mjs';
const KEY='cpp-refresh-account-v1',API='https://api.societyofmind.co';
function account(){try{return JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch{return {};}}
function owner(){const a=account();return (a.token||a.cookie===true)&&/^\d{1,20}$/.test(String(a.user?.id||''))?String(a.user.id):'guest';}
function preview(){return document.body?.hasAttribute('data-learn-preview')||new URLSearchParams(location.search).get('preview')==='1';}
function authRequest(path,options={}){
 if(preview()&&path.endsWith('/status'))return Promise.resolve({enabled:false,premium:false});
 const a=account(),headers={...options.headers};let credentials='omit';
 if(a.cookie===true&&location.origin==='https://learn.societyofmind.co'&&owner()!=='guest'){headers['X-Learn-Account']=String(a.user.id);credentials='include';}
 else if(typeof a.token==='string'&&a.token)headers.Authorization='Bearer '+a.token;
 return fetch(API+path,{...options,headers,credentials,redirect:'error',signal:AbortSignal.timeout(10000)});
}
async function canonical(){
 const a=account(),who=owner();if(who==='guest')return null;
 if(typeof a.user?.canonicalId==='string')return a.user.canonicalId;
 const cacheKey='learn-membership-account:'+who;
 let cached=null;try{cached=localStorage.getItem(cacheKey);}catch{}
 if(cached)return cached;
 try{const r=await authRequest('/account/me',{method:'GET',cache:'no-store'});if(!r.ok)return null;const body=await r.json();
  const id=body.user?.canonicalId??body.canonicalId;
  if(who!==owner()||typeof id!=='string')return null;
  try{localStorage.setItem(cacheKey,id);}catch{}return id;
 }catch{return null;}
}
let client;
export function learnMembership(){return client||(client=createMembershipClient({app:'learn',request:authRequest,identity:canonical,scope:owner}));}
export function learnMembershipPanel(signIn){return membershipPanel(learnMembership(),{signIn,privacyURL:'https://learn.societyofmind.co/privacy/'});}
export function beginLearnWorkspace(){return learnMembership().beginWriteSession();}
let membershipDialog;
export function showLearnMembership(signIn){
 if(membershipDialog?.open)return;
 const d=document.createElement('dialog');d.className='membership-dialog';d.setAttribute('aria-label','Society of Mind membership');
 const close=document.createElement('button');close.type='button';close.className='btn';close.textContent='Close';close.onclick=()=>d.close();
 const panel=membershipPanel(learnMembership(),{signIn});d.append(panel,close);document.body.append(d);
 d.addEventListener('close',()=>{if(membershipDialog===d)membershipDialog=null;d.remove()},{once:true});membershipDialog=d;d.showModal();
}
export async function checkLearnWorkspace(signIn){
 if(await learnMembership().canWrite())return true;
 showLearnMembership(signIn);return false;
}
export function startLearnMembership(){
 if(preview())return;
 const refresh=async()=>{try{const c=learnMembership(),s=await c.refresh(true);if(s.enabled&&s.signedIn&&c.native&&!s.offline&&(!s.premium||s.purchaseInProgress))await c.recover();}catch{/* status and restore remain reachable from Settings */}};
 window.addEventListener('online',refresh);window.addEventListener('som-catalog-resume',refresh);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
 window.addEventListener('learn-study-owner-change',refresh);setTimeout(refresh,0);
}
