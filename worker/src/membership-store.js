// Store-facing verification. Only provider-confirmed receipts are normalized.
// All network destinations fixed; never follow URLs from client/store payloads.
import { Buffer } from 'node:buffer';
export const PRODUCTS=Object.freeze({
  apple:Object.freeze({monthly:'som.plus.monthly',intro:'som.plus.monthly.intro',lifetime:'som.plus.lifetime'}),
  google:Object.freeze({monthly:'som_plus_monthly',intro:'trial-3m',lifetime:'som_plus_lifetime',basePlan:'monthly'})
});
export const APPS=Object.freeze({
  learn:Object.freeze({apple:'co.societyofmind.learn.ios',google:'co.societyofmind.learn.preview'}),
  notebooks:Object.freeze({apple:'co.societyofmind.notebooks',google:'co.societyofmind.notebooks'}),
 'notebooks-macos':Object.freeze({apple:'co.societyofmind.notebooks.mac'})
});
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const appleId=/^[0-9]{1,40}$/;
export const playToken=/^[A-Za-z0-9._~:=+\/-]{8,4096}$/;
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=b=>Buffer.from(b).toString('base64url'),unb64=s=>Buffer.from(s,'base64url');
const positive=n=>Number.isSafeInteger(n)&&n>0;
const date=s=>typeof s==='string'?Date.parse(s):NaN;
const stateActive=new Set(['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_IN_GRACE_PERIOD','SUBSCRIPTION_STATE_CANCELED']);
const NOT_FOUND=new Set([404,410]);
export class StoreFault extends Error{constructor(message,status=502){super(message);this.status=status;}}
const invalid=()=>{throw new StoreFault('Store receipt could not be verified.',422)};
export function appPlatform(app,store){return Object.hasOwn(APPS,app)&&['apple','google'].includes(store)?(APPS[app][store]||null):null;}
export function appStoreEnabled(env,app,store){return !!appPlatform(app,store)&&(app!=='notebooks-macos'||(store==='apple'&&env.SOM_MAC_ACCOUNT_AUTH==='1'&&env.MEMBERSHIP_MAC_STORE_ENABLED==='1'&&/^[1-9][0-9]{0,14}$/.test(env.MEMBERSHIP_APPLE_NOTEBOOKS_MACOS_APP_ID||'')&&positive(Number(env.MEMBERSHIP_APPLE_NOTEBOOKS_MACOS_APP_ID))));}
function account(value){if(value==null||value==='')return null;if(typeof value!=='string'||!uuid.test(value))invalid();return value.toLowerCase();}
function appleProduct(id){return id===PRODUCTS.apple.lifetime?'lifetime':[PRODUCTS.apple.monthly,PRODUCTS.apple.intro].includes(id)?'monthly':null;}
function googleProduct(id){return id===PRODUCTS.google.lifetime?'lifetime':id===PRODUCTS.google.monthly?'monthly':null;}
function base(store,app,kind,reference,accountToken,product){return {store,app,kind,reference,accountToken:account(accountToken),product};}
function expiration(n){return Number.isSafeInteger(n)&&n>0?n:null;}
export function normalizeApple(tx,{app,environment,status,renewal=null}){
 const product=tx?.productId,kind=appleProduct(product);
 if(!kind||tx.bundleId!==APPS[app]?.apple||tx.environment!==environment||!appleId.test(tx.transactionId||'')||!appleId.test(tx.originalTransactionId||'')||tx.inAppOwnershipType!=='PURCHASED')invalid();
 if(tx.type!==(kind==='lifetime'?'Non-Consumable':'Auto-Renewable Subscription'))invalid();
 const revoked=positive(tx.revocationDate);
 if(kind==='lifetime')return {...base('apple',app,kind,tx.originalTransactionId,tx.appAccountToken,product),state:revoked?'revoked':'active',validUntil:null,trial:false,autoRenew:false,acknowledged:true};
 if(![1,2,3,4,5].includes(status)||!positive(tx.expiresDate))invalid();
 if(renewal?.originalTransactionId&&renewal.originalTransactionId!==tx.originalTransactionId)invalid();
 const validUntil=status===4?expiration(renewal?.gracePeriodExpiresDate):tx.expiresDate;
 const state=revoked||status===5?'revoked':(status===1||status===4)&&validUntil?'active':status===3?'hold':'expired';
 return {...base('apple',app,kind,tx.originalTransactionId,tx.appAccountToken||renewal?.appAccountToken,product),state,validUntil,trial:tx.offerType===1&&tx.offerDiscountType==='FREE_TRIAL',autoRenew:renewal?.autoRenewStatus===1,acknowledged:true};
}
export function normalizeGoogleSubscription(body,{app,token,testMode=false}){
 if(!playToken.test(token)||!body||typeof body!=='object'||!Array.isArray(body.lineItems)||body.lineItems.length!==1||(!testMode&&body.testPurchase!=null||testMode&&body.testPurchase==null))invalid();
 const line=body.lineItems[0],state=body.subscriptionState;
 if(googleProduct(line.productId)!=='monthly'||line.offerDetails?.basePlanId!==PRODUCTS.google.basePlan||(!line.autoRenewingPlan&&!['SUBSCRIPTION_STATE_PENDING','SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED'].includes(state)))invalid();
 if(!['ACKNOWLEDGEMENT_STATE_PENDING','ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'].includes(body.acknowledgementState))invalid();
 if(!['SUBSCRIPTION_STATE_PENDING','SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_PAUSED','SUBSCRIPTION_STATE_IN_GRACE_PERIOD','SUBSCRIPTION_STATE_ON_HOLD','SUBSCRIPTION_STATE_CANCELED','SUBSCRIPTION_STATE_EXPIRED','SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED'].includes(state))invalid();
 const until=date(line.expiryTime);
 const normalized=stateActive.has(state)?'active':state==='SUBSCRIPTION_STATE_PENDING'?'pending':state==='SUBSCRIPTION_STATE_ON_HOLD'||state==='SUBSCRIPTION_STATE_PAUSED'?'hold':'expired';
 if(normalized==='active'&&!positive(until))invalid();
 if(body.linkedPurchaseToken&&!playToken.test(body.linkedPurchaseToken))invalid();
 return {...base('google',app,'monthly',token,body.externalAccountIdentifiers?.obfuscatedExternalAccountId,line.productId),state:normalized,validUntil:normalized==='pending'?null:positive(until)?until:null,trial:line.offerDetails?.offerId===PRODUCTS.google.intro&&line.offerPhase?.freeTrial!=null,autoRenew:line.autoRenewingPlan?.autoRenewEnabled===true,acknowledged:body.acknowledgementState==='ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',linkedReference:body.linkedPurchaseToken||null,everPurchased:state!=='SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED'&&state!=='SUBSCRIPTION_STATE_PENDING'};
}
export function normalizeGoogleLifetime(body,{app,token,testMode=false}){
 if(!playToken.test(token)||!body||typeof body!=='object'||(!testMode&&body.testPurchaseContext!=null||testMode&&body.testPurchaseContext==null)||!Array.isArray(body.productLineItem)||body.productLineItem.length!==1)invalid();
 const line=body.productLineItem[0], details=line.productOfferDetails;
 if(googleProduct(line.productId)!=='lifetime'||!details||details.quantity!==1||details.consumptionState!=='CONSUMPTION_STATE_YET_TO_BE_CONSUMED')invalid();
 const state=body.purchaseStateContext?.purchaseState;
 if(!['PURCHASED','PENDING','CANCELLED'].includes(state)||!['ACKNOWLEDGEMENT_STATE_PENDING','ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'].includes(body.acknowledgementState))invalid();
 if(state==='PURCHASED'&&!positive(date(body.purchaseCompletionTime)))invalid();
 return {...base('google',app,'lifetime',token,body.obfuscatedExternalAccountId,line.productId),state:state==='PURCHASED'&&details.refundableQuantity!==0?'active':state==='PENDING'?'pending':'revoked',validUntil:null,trial:false,autoRenew:false,acknowledged:body.acknowledgementState==='ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',everPurchased:positive(date(body.purchaseCompletionTime))};
}
function parseJwkPem(pem){
 if(typeof pem!=='string'||pem.length>10000)throw new StoreFault('Store verification unavailable.',503);
 const normalized=pem.replace(/\\n/g,'\n');
 if(!normalized.includes('-----BEGIN PRIVATE KEY-----')||!normalized.includes('-----END PRIVATE KEY-----'))throw new StoreFault('Store verification unavailable.',503);
 return Buffer.from(normalized.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,''),'base64');
}
async function boundedJson(res,limit=512000){
 if(!res.body)throw new StoreFault('Store verification unavailable.');
 const reader=res.body.getReader();let size=0,parts=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new StoreFault('Store verification unavailable.');}parts.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}
 return JSON.parse(dec.decode(bytes));
}
const googleTokenCaches=new WeakMap();
async function googleAccess(env,fetcher){
 const email=env.MEMBERSHIP_PLAY_SERVICE_ACCOUNT,secret=env.MEMBERSHIP_PLAY_PRIVATE_KEY;
 if(typeof email!=='string'||!email.endsWith('.gserviceaccount.com')||!secret)throw new StoreFault('Google Play verification unavailable.',503);
 const identity=email+':'+b64(await crypto.subtle.digest('SHA-256',enc.encode(secret)));
 let cache=googleTokenCaches.get(fetcher);if(!cache){cache=new Map();googleTokenCaches.set(fetcher,cache);}
 const existing=cache.get(identity);if(existing?.expires>Date.now())return existing.token;
 const key=await crypto.subtle.importKey('pkcs8',parseJwkPem(secret),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const iat=Math.floor(Date.now()/1000);
 const unsigned=b64(enc.encode(JSON.stringify({alg:'RS256',typ:'JWT'})))+'.'+b64(enc.encode(JSON.stringify({iss:email,scope:'https://www.googleapis.com/auth/androidpublisher',aud:'https://oauth2.googleapis.com/token',iat,exp:iat+300})));
 const assertion=unsigned+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,enc.encode(unsigned)));
 const res=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
 if(!res.ok)throw new StoreFault('Google Play verification unavailable.');
 const body=await boundedJson(res);
 if(typeof body.access_token!=='string'||!body.access_token||body.access_token.length>8192||String(body.token_type).toLowerCase()!=='bearer')throw new StoreFault('Google Play verification unavailable.');
 if(Number.isSafeInteger(body.expires_in)&&body.expires_in>120){cache.set(identity,{token:body.access_token,expires:Date.now()+Math.min(body.expires_in-90,3300)*1000});while(cache.size>8)cache.delete(cache.keys().next().value);}
 return body.access_token;
}
async function googleCall(env,fetcher,app,path,method='GET'){
 const packageName=APPS[app]?.google;if(!packageName)invalid();
 const access=await googleAccess(env,fetcher);
 const url='https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'+encodeURIComponent(packageName)+path;
 const res=await fetcher(url,{method,redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+access,Accept:'application/json',...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:'{}'}:{})});
 if(!res.ok){if(NOT_FOUND.has(res.status))throw new StoreFault('Store receipt no longer available.',404);throw new StoreFault('Google Play verification unavailable.');}
 return method==='GET'?boundedJson(res):null;
}
// Verify Google Pub/Sub authenticated push identity before accepting the
// notification hint; receipt state is still fetched from Android Publisher.
export async function verifyPubSub(req,env,fetcher=fetch){
 const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
 if(!token||token.length>16384||!env.MEMBERSHIP_PLAY_RTDN_AUDIENCE||!env.MEMBERSHIP_PLAY_RTDN_SERVICE_ACCOUNT)return false;
 try{
  const p=token.split('.'),h=JSON.parse(dec.decode(unb64(p[0]))),c=JSON.parse(dec.decode(unb64(p[1])));
  const now=Math.floor(Date.now()/1000);
  if(h.alg!=='RS256'||typeof h.kid!=='string'||h.kid.length>256||!['accounts.google.com','https://accounts.google.com'].includes(c.iss)||c.aud!==env.MEMBERSHIP_PLAY_RTDN_AUDIENCE||c.email!==env.MEMBERSHIP_PLAY_RTDN_SERVICE_ACCOUNT||c.email_verified!==true||!positive(c.exp)||!positive(c.iat)||c.exp<=now||c.iat>now+60||c.exp-c.iat>3600)return false;
  const res=await fetcher('https://www.googleapis.com/oauth2/v3/certs',{redirect:'manual',signal:AbortSignal.timeout(15000)});if(!res.ok)return false;
  const data=await boundedJson(res),keys=Array.isArray(data.keys)?data.keys.filter(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')):[];
  if(keys.length!==1)return false;
  const key=await crypto.subtle.importKey('jwk',keys[0],{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,unb64(p[2]),enc.encode(p[0]+'.'+p[1]));
 }catch{return false;}
}
async function appleConfig(env,app){
 const {AppStoreServerAPIClient,SignedDataVerifier,Environment}=await import('@apple/app-store-server-library');
 const bundle=APPS[app]?.apple, appId=Number(env['MEMBERSHIP_APPLE_'+app.toUpperCase().replace(/-/g,'_')+'_APP_ID']);
 if(!appStoreEnabled(env,app,'apple')||!bundle||env.MEMBERSHIP_STORE_ENV==='production'&&!positive(appId)||!env.MEMBERSHIP_APPLE_KEY_ID||!env.MEMBERSHIP_APPLE_ISSUER_ID||!env.MEMBERSHIP_APPLE_PRIVATE_KEY||!env.MEMBERSHIP_APPLE_ROOTS_BASE64)throw new StoreFault('App Store verification unavailable.',503);
 const roots=String(env.MEMBERSHIP_APPLE_ROOTS_BASE64).split(',').map(v=>Buffer.from(v.trim(),'base64'));
 if(!roots.length||roots.some(r=>r.length<128)||roots.length>6)throw new StoreFault('App Store verification unavailable.',503);
 // Production only. Test purchases belong in a separate test deployment
 // with a separate DB and a separately reviewed configuration.
 if(!['production','sandbox'].includes(env.MEMBERSHIP_STORE_ENV))throw new StoreFault('Store verification unavailable.',503);
 if(env.MEMBERSHIP_STORE_ENV==='sandbox'&&env.MEMBERSHIP_TEST_ONLY!=='1')throw new StoreFault('Store verification unavailable.',503);
 const environment=env.MEMBERSHIP_STORE_ENV==='sandbox'?Environment.SANDBOX:Environment.PRODUCTION;
 const sdk=new AppStoreServerAPIClient(String(env.MEMBERSHIP_APPLE_PRIVATE_KEY).replace(/\\n/g,'\n'),env.MEMBERSHIP_APPLE_KEY_ID,env.MEMBERSHIP_APPLE_ISSUER_ID,bundle,environment);
 return {sdk, verifier:new SignedDataVerifier(roots,true,environment,bundle,positive(appId)?appId:undefined), environment};
}
export function createStoreVerifier({fetcher=fetch,apple=appleConfig,now=()=>Date.now()}={}){
 const verify=async(env,input)=>{
  const {store,app,kind,reference}=input;
  if(!appStoreEnabled(env,app,store)||!['monthly','lifetime'].includes(kind))invalid();
  if(store==='google'){
   if(!playToken.test(reference))invalid();
   return kind==='monthly'?normalizeGoogleSubscription(await googleCall(env,fetcher,app,'/purchases/subscriptionsv2/tokens/'+encodeURIComponent(reference)),{app,token:reference,testMode:env.MEMBERSHIP_STORE_ENV==='sandbox'}):normalizeGoogleLifetime(await googleCall(env,fetcher,app,'/purchases/productsv2/tokens/'+encodeURIComponent(reference)),{app,token:reference,testMode:env.MEMBERSHIP_STORE_ENV==='sandbox'});
  }
  if(!appleId.test(reference))invalid();
  const {sdk,verifier,environment}=await apple(env,app);
  let tx;
  try{
   const result=await sdk.getTransactionInfo(reference);
   tx=await verifier.verifyAndDecodeTransaction(result.signedTransactionInfo);
  }catch(e){if(e?.httpStatusCode===404)throw new StoreFault('Store receipt no longer available.',404);throw new StoreFault('App Store verification unavailable.');}
  if(tx.transactionId!==reference&&tx.originalTransactionId!==reference)invalid();
  if(appleProduct(tx.productId)!==kind)invalid();
  if(kind==='lifetime')return normalizeApple(tx,{app,environment});
  try{
   const reply=await sdk.getAllSubscriptionStatuses(tx.originalTransactionId);
   if(reply.bundleId!==APPS[app].apple||reply.environment!==environment)invalid();
   const items=(reply.data||[]).flatMap(group=>group.lastTransactions||[]).filter(x=>x.originalTransactionId===tx.originalTransactionId);
   if(items.length!==1)invalid();
   const latest=await verifier.verifyAndDecodeTransaction(items[0].signedTransactionInfo);
   const renewal=items[0].signedRenewalInfo?await verifier.verifyAndDecodeRenewalInfo(items[0].signedRenewalInfo):null;
   if(latest.originalTransactionId!==tx.originalTransactionId||appleProduct(latest.productId)!=='monthly')invalid();
   if(tx.appAccountToken&&latest.appAccountToken&&tx.appAccountToken.toLowerCase()!==latest.appAccountToken.toLowerCase())invalid();
   // Existing initial purchase proves account even if a renewal omitted it.
   if(!latest.appAccountToken&&tx.appAccountToken)latest.appAccountToken=tx.appAccountToken;
   const normalized=normalizeApple(latest,{app,environment,status:items[0].status,renewal});
   return normalized;
  }catch(e){if(e instanceof StoreFault)throw e;throw new StoreFault('App Store subscription verification unavailable.');}
 };
 return {
  verify,
  async acknowledge(env,result){
   if(result.store!=='google'||result.acknowledged||result.state!=='active'||result.validUntil!==null&&result.validUntil<=now())return;
   const path=result.kind==='monthly'?'/purchases/subscriptions/':'/purchases/products/';
   await googleCall(env,fetcher,result.app,path+encodeURIComponent(result.product)+'/tokens/'+encodeURIComponent(result.reference)+':acknowledge','POST');
  },
  async appleNotification(env,app,signedPayload){
   if(!appStoreEnabled(env,app,'apple'))invalid();
   const {verifier,environment}=await apple(env,app);
   if(typeof signedPayload!=='string'||signedPayload.length>128000)invalid();
   let body;try{body=await verifier.verifyAndDecodeNotification(signedPayload);}catch{invalid();}
   if(!uuid.test(body.notificationUUID||''))invalid();
   if(body.notificationType==='TEST')return {id:body.notificationUUID};
   if(body.data?.environment!==environment||body.data?.bundleId!==APPS[app].apple)invalid();
   // Notification is a verified signal. Its historical state is not applied:
   // re-fetch current transaction and subscription state from the App Store.
   if(!body.data?.signedTransactionInfo)return {id:body.notificationUUID};
   const tx=await verifier.verifyAndDecodeTransaction(body.data.signedTransactionInfo),kind=appleProduct(tx.productId);
   if(!kind||!appleId.test(tx.originalTransactionId||''))return {id:body.notificationUUID};
   return {id:body.notificationUUID,store:'apple',app,kind,reference:tx.originalTransactionId,revoked:kind==='lifetime'&&positive(tx.revocationDate)};
  },
  async googleNotification(env,req,body){
   if(!await verifyPubSub(req,env,fetcher))throw new StoreFault('Notification authentication failed.',403);
   const msg=body?.message,id=msg?.messageId;
   if(typeof id!=='string'||!/^\d{1,64}$/.test(id)||typeof msg.data!=='string'||msg.data.length>32000)invalid();
   let data;try{data=JSON.parse(dec.decode(Buffer.from(msg.data,'base64')));}catch{invalid();}
   const app=typeof data.packageName==='string'?Object.keys(APPS).find(a=>APPS[a].google===data.packageName):null;
   if(!app)invalid();
   if(data.testNotification)return {id};
   const n=data.subscriptionNotification||data.oneTimeProductNotification||data.voidedPurchaseNotification;
   if(!n||!playToken.test(n.purchaseToken||''))return {id};
   const kind=data.subscriptionNotification||data.voidedPurchaseNotification?.productType===1?'monthly':'lifetime';
   return {id,store:'google',app,kind,reference:n.purchaseToken,revoked:kind==='lifetime'&&data.voidedPurchaseNotification?.refundType===1};
  }
 };
}
