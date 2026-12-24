import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../learn-web-session.js',import.meta.url),'utf8');
let calls=[],fail=false,localFails=false;
const window={__somIOSNative:true,__somIOSNativeLogout:async()=>{calls.push('native-local');if(localFails)throw new Error('lost app-bound bridge');}};
vm.runInNewContext(source,{window,location:{origin:'https://learn.societyofmind.co'},setTimeout,clearTimeout,fetch:async(url,options)=>{
  assert.equal(url,'https://api.societyofmind.co/web-session');assert.equal(options.credentials,'include');
  assert.equal(options.method,'DELETE');assert.equal(options.headers['X-Learn-Account'],'42');
  calls.push('server-delete');
  return {ok:!fail,status:fail?403:200,json:async()=>fail?{error:'account changed'}:{enabled:true}};
}});
await window.learnWebSession.signOut(42);assert.deepEqual(calls,['server-delete','native-local']);
calls=[];fail=true;await assert.rejects(()=>window.learnWebSession.signOut(42),/account changed/);assert.deepEqual(calls,['server-delete']);
calls=[];fail=false;localFails=true;await window.learnWebSession.signOut(42);assert.deepEqual(calls,['server-delete','native-local']);
calls=[];delete window.__somIOSNative;await window.learnWebSession.signOut(42);assert.deepEqual(calls,['server-delete']);
assert.equal(window.learnWebSession.canonical(),true);
console.log('PASS: server revocation precedes iOS local logout, failed/mismatched server revocation never clears another account, lost native bridge does not prevent successful logout; web unchanged.');
