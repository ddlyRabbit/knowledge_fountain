// The same signed compatibility core and key pin used by standalone Notebooks.
import {createReleasePolicyGate,prepareWebRelease} from './notebooks/src/release-policy.js';
import {releasePolicyPublicKey} from './notebooks/src/release-policy-config.js';
import {mountReleasePolicyBanner} from './notebooks/src/release-policy-ui.js';
export const learnWebBuild=2026122501;
// Configure only the real registered App Store listing before enabling an iOS minimum.
export const learnIOSStoreURL=null;
const tablet=()=>window.Capacitor?.Plugins?.Tablet;
const nativeInfo=async()=>{
 if(window.tabletOffline){const i=await tablet()?.releasePolicyInfo?.();if(!i)return null;return {app:i.app,platform:i.platform,channel:i.channel,build:i.versionCode??i.build};}
 if(window.__somIOSNative===true)return window.somReleasePolicyInfo||null;
 return {app:'learn',platform:'web',channel:'web',build:learnWebBuild};
};
export const learnReleasePolicy=createReleasePolicyGate({publicKey:document.body.hasAttribute('data-learn-preview')?null:releasePolicyPublicKey,identify:nativeInfo,onState:state=>{
 if(window.tabletOffline&&state.confirmed&&state.identity&&state.minBuild&&state.availableBuild)void tablet()?.setReleaseCompatibility?.({...state.identity,sequence:state.sequence,minBuild:state.minBuild,availableBuild:state.availableBuild}).catch(()=>{});
}});
Object.defineProperty(window,'learnReleasePolicy',{value:learnReleasePolicy,writable:false,configurable:false});
export function updateRequired(){return learnReleasePolicy.required;}
export function assertLearnWrite(){learnReleasePolicy.assertNew();}
let installRequest=null;
export function startLearnReleasePolicy(){
 if(installRequest)return installRequest;
 // Never automatically reload, close a reader, cancel an annotation or lose
 // a form/quiz/embedded workspace. Recovery remains readable/exportable.
 const drained=()=>!document.querySelector('.ink-reader, .quiz-flow, textarea:focus, .handwriting-review[open], .day.open [data-opening-course-pdf], iframe[src*="notebooks"]')&&window.learnReleaseWorkDrained?.()!==false;
 mountReleasePolicyBanner({gate:learnReleasePolicy,onRequired:()=>{
  document.body.dataset.releaseRequired='true';
  window.dispatchEvent(new Event('learn-release-required'));
 },update:async()=>{
  if(!drained())return {message:'Finish or export your current reader or notebook first. No automatic reload will occur.'};
  if(window.tabletOffline&&window.tabletUpdates?.card){const modal=document.createElement('dialog'),close=document.createElement('button');close.textContent='Close';close.onclick=()=>modal.close();modal.append(window.tabletUpdates.card(),close);modal.addEventListener('close',()=>modal.remove());document.body.append(modal);modal.showModal();return;}
  if(window.__somIOSNative===true){if(typeof learnIOSStoreURL!=='string'||!/^https:\/\/apps\.apple\.com\/[a-z]{2}\/app\/[\w-]+\/id[1-9]\d{4,15}$/.test(learnIOSStoreURL))return {message:'The registered Learn App Store listing is not configured. Existing work remains readable/exportable.'};window.open(learnIOSStoreURL,'_blank','noopener,noreferrer');return;}
  const reg=await navigator.serviceWorker?.getRegistration();const result=await prepareWebRelease({registration:reg,drained,confirmReload:()=>confirm('Reload Learn after confirming your work is saved?')});
  if(!result.ready)return {message:result.reason==='waiting-close-other-app-windows'?'Close other Learn windows after saving, then reopen.':'Update not opened. Your existing work remains available.'};
 }});
 installRequest=learnReleasePolicy.start();return installRequest;
}
