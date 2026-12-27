import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
import {bindStudyDriveHost,connectDrive,disconnectDrive,driveSessionStatus,getDriveAccess,studyDriveAdapter,driveRequest,seedGoogleDriveGrant} from '../drive-session.mjs';
import {setUpNotebooks} from '../notebook-copies.mjs';
import {physicalName,sha256} from '../notebooks/src/cloud.js';
const SCOPE='https://www.googleapis.com/auth/drive.file';
const memory=new Map(), secrets=new Map(), rows=new Map(), folders=new Map();
let subject=null,actualSubject=null,owner='42', googleId='g-account-1', root=null, rootsCreated=0, consent=0, next=0;
let prompts=[], requestCount=0, duplicateRoot=false, uploadSessions=new Map(), failedUpload=false, sessionCounter=0, switchDuringList=false, duplicateAfterCreate=false, switchDuringColab=false, force401=false;
globalThis.localStorage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value),removeItem:key=>memory.delete(key)};
globalThis.window={google:{accounts:{oauth2:{hasGrantedAllScopes:(r,s)=>r.scope===s,initTokenClient:settings=>({requestAccessToken:({prompt})=>{prompts.push(prompt);consent++;settings.callback({access_token:'test-credential',scope:SCOPE,expires_in:1800});}})}}}};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
globalThis.fetch=async(url,init={})=>{
 const u=new URL(url), method=init.method||'GET';
 if(u.hostname==='raw.githubusercontent.com')return new Response('{"cells":[],"metadata":{},"nbformat":4}');
 requestCount++;
 if(u.origin==='https://openidconnect.googleapis.com'){assert.equal(u.pathname,'/v1/userinfo');assert.equal(init.headers.Authorization,'Bearer test-credential');assert.equal(init.redirect,'error');return json({sub:actualSubject});}
 if(force401){force401=false;return json({error:'invalid-token'},401);}
 assert.equal(u.hostname,'www.googleapis.com');
 assert.equal(init.headers.Authorization,'Bearer test-credential');
 assert.equal(init.redirect,'error');
 if(u.pathname==='/drive/v3/about')return json({user:{permissionId:googleId,displayName:'Fixture'}});
 if(u.pathname==='/drive/v3/files'&&method==='GET'){
   const q=u.searchParams.get('q');
   if(q.includes("soMWorkspacePrivateV1")){if(switchDuringList){owner='77';switchDuringList=false;}return json({files:root?[root,...(duplicateRoot?[{...root,id:'concurrent-root'}]:[])]:[]});}
   if(q.includes("key='somFolder'"))return json({files:[...folders.values()]});
   if(q.includes("learnCourse")){if(switchDuringColab){switchDuringColab=false;owner="other";return json({files:[],nextPageToken:"private-next"});}return json({files:[]});}
   return json({files:[...rows.values()].filter(x=>/^wk1-/.test(x.name)).map(({bytes,...x})=>x)});
 }
 if(u.pathname==='/drive/v3/files'&&method==='POST'){
   const meta=JSON.parse(init.body);
   if(meta.appProperties?.learnCourse)return json({id:'starter-folder'});
   // Names and places a person sees: Annotations holds what is not a notebook or a PDF.
   if(meta.appProperties?.somFolder){assert.deepEqual(meta.parents,[root.id]);const f={id:'folder-'+meta.appProperties.somKey,name:meta.name,parents:meta.parents,ownedByMe:true,shared:false,appProperties:meta.appProperties};folders.set(f.id,f);return json({id:f.id,name:f.name});}
   assert.equal(meta.appProperties.soMWorkspacePrivateV1,'1');rootsCreated++;if(duplicateAfterCreate)duplicateRoot=true;
   root={id:'workspace-root-'+rootsCreated,name:meta.name,ownedByMe:true,shared:false};
   return json(root);
 }

 if(u.pathname==='/upload/drive/v3/files'&&u.searchParams.get('uploadType')==='resumable'){
   const meta=JSON.parse(init.body);assert.deepEqual(meta.parents,['folder-annotations']);
   const sid=String(++sessionCounter);uploadSessions.set(sid,{meta,bytes:Buffer.alloc(0)});
   return new Response(null,{status:200,headers:{location:'https://www.googleapis.com/upload/drive/v3/files?upload_id='+sid}});
 }
 if(u.pathname==='/upload/drive/v3/files'&&method==='PUT'){
   const session=uploadSessions.get(u.searchParams.get('upload_id'));
   const match=/bytes (\d+)-(\d+)\/(\d+)/.exec(init.headers['Content-Range']);
   assert.equal(Number(match[1]),session.bytes.length);
   if(failedUpload&&session.bytes.length)return json({error:'retry'},503);
   session.bytes=Buffer.concat([session.bytes,Buffer.from(init.body)]);
   if(session.bytes.length<Number(match[3]))return new Response(null,{status:308,headers:{range:'bytes=0-'+(session.bytes.length-1)}});
   const row={id:'file-'+(++next),name:session.meta.name,ownedByMe:true,shared:false,trashed:false,mimeType:'application/octet-stream',parents:session.meta.parents,size:String(session.bytes.length),bytes:session.bytes};
   rows.set(row.id,row);return json({...row,bytes:undefined});
 }
 if(u.pathname==='/upload/drive/v3/files'){

   const boundary=init.headers['Content-Type'].split('boundary=')[1];
   const bytes=typeof init.body==='string'?Buffer.from(init.body):Buffer.from(await init.body.arrayBuffer());
   const s=bytes.toString('latin1'),meta=JSON.parse(/\r\n\r\n(\{.*?\})\r\n--/s.exec(s)[1]);
   if(meta.mimeType==='application/vnd.google.colaboratory')return json({id:'starter-copy-'+(++next)});
   const head=s.indexOf('Content-Type: application/octet-stream\r\n\r\n')+'Content-Type: application/octet-stream\r\n\r\n'.length;
   const end=s.lastIndexOf('\r\n--'+boundary+'--'),body=bytes.subarray(head,end);
   assert.deepEqual(meta.parents,['folder-annotations']);
   const row={id:'file-'+(++next),name:meta.name,ownedByMe:true,shared:false,trashed:false,mimeType:'application/octet-stream',parents:meta.parents,size:String(body.length),bytes:body};
   rows.set(row.id,row);return json({...row,bytes:undefined});
 }
 const row=rows.get(u.pathname.split('/').at(-1));
 if(row){if(u.searchParams.get('alt')==='media')return new Response(row.bytes);return json({...row,bytes:undefined});}
 throw Error('Unexpected '+method+' '+url);
};
bindStudyDriveHost({owner:()=>owner});
assert.equal(driveSessionStatus().connected,false);
const starter=await setUpNotebooks({courseId:'test',courseTitle:'Test course',owner,notebooks:[{key:'owner/repo:nb.ipynb',name:'nb.ipynb',raw:'https://raw.githubusercontent.com/owner/repo/main/nb.ipynb'}]});
assert.equal(starter.created,1);
assert.equal(consent,1);assert.deepEqual(prompts,["select_account"]);
assert.equal(driveSessionStatus().workspaceConnected,false);
await assert.rejects(()=>connectDrive({allowCreate:false}),/No private workspace/);
assert.equal(rootsCreated,0);
const c=await connectDrive({allowCreate:true});
assert.equal(c.folderId,'workspace-root-1');assert.equal(c.accountId,googleId);assert.equal(consent,1);
assert.equal(rootsCreated,1);
assert.equal(driveSessionStatus().needsAuthorization,false);
assert.ok(!JSON.stringify([...memory]).includes('test-credential'));
const data=new Uint8Array([1,2,3,4]);const p='m/course-id/ev1.json';
const uploaded=await studyDriveAdapter.uploadPrivate('google',p,data,{accountId:c.accountId,knownAbsent:true});
assert.equal(uploaded.hash,await sha256(data));
// Fresh standalone instance uses the same provider implementation and marker.
const standalone=await import('../notebooks/src/cloud.js?standalone');
globalThis.Capacitor={Plugins:{WorkspaceNative:{
 getSecret:async({key})=>({value:secrets.get(key)||null}),setSecret:async({key,value})=>secrets.set(key,value),deleteSecret:async({key})=>secrets.delete(key),
 googleAuthorize:async({scopes})=>{assert.deepEqual(scopes,[SCOPE]);return {accessToken:'test-credential',grantedScopes:scopes};}
}}};
const n=await standalone.connect('google');
assert.equal(n.folderId,c.folderId);assert.equal(n.accountId,c.accountId);assert.equal(rootsCreated,1);
assert.deepEqual(await standalone.readPrivate('google',p,{accountId:n.accountId}),data);
const reciprocal='m/course-id/ev2.json';await standalone.uploadPrivate('google',reciprocal,new Uint8Array([9]),{accountId:n.accountId,knownAbsent:true});
assert.deepEqual(await studyDriveAdapter.readPrivate('google',reciprocal,{accountId:c.accountId}),new Uint8Array([9]));
// Host uses only token-free capability; account mismatch blocked before network.
assert.ok(!Object.keys(window.__somStudyDriveHost).includes('getDriveAccess'));
const before=requestCount;await assert.rejects(()=>studyDriveAdapter.listPrivate('google','',{accountId:'wrong'}),/mismatch/);assert.equal(before,requestCount);
owner='99';
assert.equal(driveSessionStatus().workspaceConnected,false);
await assert.rejects(()=>studyDriveAdapter.listPrivate('google'),/Connect/);
owner='42';
assert.equal(driveSessionStatus().workspaceConnected,true);
disconnectDrive();assert.equal(driveSessionStatus().workspaceConnected,false);
googleId='other-google';await assert.rejects(()=>connectDrive({allowCreate:true}),/different Google Drive account/);
googleId='g-account-1';await connectDrive({allowCreate:false});assert.equal(rootsCreated,1);
root=null;await assert.rejects(()=>studyDriveAdapter.listPrivate('google'),/no longer visible/);
assert.equal(rootsCreated,1);
root={id:'different-root',ownedByMe:true,shared:false};
await assert.rejects(()=>studyDriveAdapter.listPrivate('google'),/folder changed/);
root={id:c.folderId,ownedByMe:true,shared:true};
await assert.rejects(()=>studyDriveAdapter.listPrivate('google'),/shared/);

root={id:c.folderId,ownedByMe:true,shared:false};
duplicateRoot=true;
await assert.rejects(()=>studyDriveAdapter.listPrivate('google'),/Multiple private workspace/);
duplicateRoot=false;
await assert.rejects(()=>studyDriveAdapter.connect('google','full'),/limited Drive access/);
await assert.rejects(()=>driveRequest('https://example.com/?credential=test-credential'),/Invalid Drive API destination/);
// Successful list cannot cross owner changes even when the switch occurs after the request.
switchDuringList=true;await assert.rejects(()=>studyDriveAdapter.listPrivate('google'),/connection changed/i);
assert.equal(owner,'77');assert.equal(driveSessionStatus().connected,false);
owner='42';await connectDrive({allowCreate:false});
// A 503 midway through a large upload never exposes an incomplete immutable entry.
const big=new Uint8Array(6*1024*1024+3).fill(37);const largePath='m/course-id/partial.bin';
failedUpload=true;
await assert.rejects(()=>studyDriveAdapter.uploadPrivate('google',largePath,big),/503/);
assert.equal(await studyDriveAdapter.readPrivate('google',largePath),null);
failedUpload=false;
const complete=await studyDriveAdapter.uploadPrivate('google',largePath,big);
assert.equal(complete.hash,await sha256(big));
assert.deepEqual(await studyDriveAdapter.readPrivate('google',largePath),big);
const rowCount=rows.size;
assert.equal((await studyDriveAdapter.uploadPrivate('google',largePath,big)).id,complete.id);
assert.equal(rows.size,rowCount);
// Revocation before the token's predicted expiry must not wedge reconnect.
const consentBefore401=consent;force401=true;
await assert.rejects(()=>studyDriveAdapter.listPrivate('google'),/needs authorization/);
assert.equal(driveSessionStatus().needsAuthorization,true);
await connectDrive({allowCreate:false});assert.equal(consent,consentBefore401+1);
// Expiry does not trigger automatic web consent, but an explicit action can renew it.
const originalNow=Date.now;const beforeExpiry=consent;
Date.now=()=>originalNow()+7200000;
try {
 await assert.rejects(()=>studyDriveAdapter.listPrivate('google'),/needs authorization/);
 assert.equal(consent,beforeExpiry);assert.equal(driveSessionStatus().workspaceConnected,true);
 await connectDrive({allowCreate:false});assert.equal(consent,beforeExpiry+1);
} finally {Date.now=originalNow;}
disconnectDrive();
let nativeCalls=[], nativeSelections=[], nativeForces=[];
let nativeGrant=({interactive,selectAccount,force})=>{nativeCalls.push(interactive);nativeSelections.push(selectAccount);nativeForces.push(force);return {accessToken:'test-credential',grantedScopes:[SCOPE]};};
window.studyDriveAuthBridge={postMessage:message=>{const request=JSON.parse(message);queueMicrotask(()=>window.studyDriveAuthBridge.onmessage?.({data:JSON.stringify({id:request.id,...nativeGrant(request)})}));}};
await connectDrive({allowCreate:false});
assert.deepEqual(nativeCalls,[true]);assert.deepEqual(nativeSelections,[true]);
Date.now=()=>originalNow()+7200000;
try {await studyDriveAdapter.listPrivate('google');assert.deepEqual(nativeCalls,[true,false]);assert.deepEqual(nativeSelections,[true,false]);assert.equal(nativeForces.at(-1),true);} finally {Date.now=originalNow;}

// A failed native refresh must retain the force-refresh request for the next
// explicit reconnection instead of accepting a stale SDK cache.
const goodNativeGrant=nativeGrant;
nativeGrant=()=>({error:'Could not refresh Google authorization'});
Date.now=()=>originalNow()+14400000;
try {await assert.rejects(()=>studyDriveAdapter.listPrivate('google'),/Could not refresh/);} finally {Date.now=originalNow;}
assert.equal(driveSessionStatus().needsAuthorization,true);nativeGrant=goodNativeGrant;
await connectDrive({allowCreate:false});assert.equal(nativeForces.at(-1),true);
disconnectDrive();
nativeGrant=()=>({accessToken:'test-credential',grantedScopes:[SCOPE,'https://www.googleapis.com/auth/drive']});
await assert.rejects(()=>connectDrive({allowCreate:false}),/broader file permissions/);
assert.equal(driveSessionStatus().workspaceConnected,false);

// Detect a concurrent duplicate before returning success from explicit creation.
owner='99';googleId='g-account-2';root=null;duplicateAfterCreate=true;
nativeGrant=()=>({accessToken:'test-credential',grantedScopes:[SCOPE]});
await assert.rejects(()=>connectDrive({allowCreate:true}),/Multiple private workspace/);
assert.equal(driveSessionStatus().workspaceConnected,false);

// Late web popup callback cannot undo an explicit disconnect.
owner='cancel-owner';delete window.studyDriveAuthBridge;
let lateCallback;
window.google.accounts.oauth2.initTokenClient=settings=>({requestAccessToken:()=>{lateCallback=settings.callback;}});
const late=getDriveAccess({owner,interactive:true});await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(typeof lateCallback,'function');disconnectDrive();
lateCallback({access_token:'test-credential',scope:SCOPE,expires_in:1800});
await assert.rejects(()=>late,/connection changed/i);
assert.equal(driveSessionStatus().connected,false);
// Course-copy pagination checks owner before using the next-page response.
owner='42';googleId='g-account-1';root={id:c.folderId,ownedByMe:true,shared:false};duplicateRoot=false;
window.google.accounts.oauth2.initTokenClient=settings=>({requestAccessToken:()=>settings.callback({access_token:'test-credential',scope:SCOPE,expires_in:1800})});
await connectDrive({allowCreate:false});
switchDuringColab=true;
const requestStart=requestCount;
await assert.rejects(()=>setUpNotebooks({courseId:'other-course',courseTitle:'Other',owner,notebooks:[]}),/account changed/i);
assert.equal(requestCount-requestStart,1);
assert.equal(driveSessionStatus().connected,false);
// Unsupported native WebView does not fall back to browser OAuth (even
// if a GIS object and an old legacy plugin happen to be present).
owner='unsupported-native';window.tabletOffline=true;
globalThis.Capacitor.Plugins.StudyDriveNative={authorize:()=>{throw Error('must not call legacy plugin');}};
await assert.rejects(()=>getDriveAccess({owner,interactive:true}),/Secure Google Drive bridge unavailable/);
delete window.tabletOffline;delete globalThis.Capacitor.Plugins.StudyDriveNative;
// Native iOS uses the identical in-memory provider and never opens GIS if its
// app-bound WebKit message handler disappears.
owner='ios-owner';googleId='g-ios';root={id:'ios-root',ownedByMe:true,shared:false};
window.__somIOSNative=true;
await assert.rejects(()=>getDriveAccess({owner,interactive:true}),/Secure Google Drive bridge unavailable/);
const iosCalls=[];let iosDisconnected=0;
window.__somIOSGoogleAuth={authorize:async options=>{iosCalls.push(options);return {accessToken:'test-credential',grantedScopes:[SCOPE]};},disconnect:async()=>{iosDisconnected++;}};
await connectDrive({allowCreate:false});
assert.equal(iosCalls.length,1);assert.equal(iosCalls[0].interactive,true);
assert.equal(driveSessionStatus().workspaceConnected,true);
disconnectDrive();assert.equal(iosDisconnected,1);
assert.ok(!driveSessionStatus().workspaceConnected);
delete window.__somIOSNative;delete window.__somIOSGoogleAuth;
console.log('PASS: iOS native Drive bridge shares connection contract, explicit local disconnect, no browser fallback.');
console.log('PASS: unsupported native bridge fails closed; late callback after local disconnect ignored; paginated Colab account switch stops before next request.');
console.log('PASS: duplicate root, limited scope, foreign URL, in-flight account switch, partial upload, idempotent retry, web expiry, native expiry, broad scope rejected.');
console.log('PASS: one consent for Colab and study, explicit private root, standalone bidirectional sync, no token persistence, owner isolation, mismatch and revoked-root fail closed.');

// New Google-primary signup: verified same OIDC subject is distinct from the
// Drive permissionId. A pre-seeded signup grant consumes no second popup.
owner='1000000000000000';subject='123456789012345678901';actualSubject=subject;googleId='google-primary-drive-permission';root={id:'primary-workspace',ownedByMe:true,shared:false};
bindStudyDriveHost({owner:()=>owner,googleSub:()=>subject});
const signup={owner,googleSub:subject,accessToken:'test-credential',grantedScopes:[SCOPE,'openid','profile','email'],expiresIn:3600};
const beforeConsent=consent;
await seedGoogleDriveGrant(signup);assert.equal(await getDriveAccess({owner,interactive:true}),'test-credential');
assert.equal(consent,beforeConsent);assert.equal(driveSessionStatus().accountId,googleId);
await connectDrive({allowCreate:false});assert.equal(consent,beforeConsent);assert.equal(driveSessionStatus().workspaceConnected,true);
assert(![...memory.values()].some(v=>v.includes(signup.accessToken)));
// A reconnect with the wrong Google subject must fail even if a mock gives it
// an identical Drive permissionId. This verifies the new identity boundary.
disconnectDrive();actualSubject='999999999999999999999';
await assert.rejects(()=>seedGoogleDriveGrant(signup),/same Google account/);
assert.equal(driveSessionStatus().connected,false);
actualSubject=subject;await seedGoogleDriveGrant(signup);assert.equal(driveSessionStatus().connected,true);
subject='another';assert.equal(driveSessionStatus().needsAuthorization,true);
await assert.rejects(()=>seedGoogleDriveGrant(signup),/account changed/);
console.log('PASS: Google primary signup grant reuses limited access, exact OIDC subject mismatch rejected, private root stays shared across course and study.');
