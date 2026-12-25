// Real Chromium, real Concept Mind canvas. Artificially delay the module
// request to force the catalog replacement that occurs on slower devices.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'..'),origin='https://learn.societyofmind.co';
const catalog=require('../worker/published/course-catalog-v1.json').courses;
const fixture=`<!doctype html><meta charset=utf-8><link rel=stylesheet href="/c++/concept-mind.css"><style>.cm-graph{width:800px;height:400px}body{--card:#fff;--ink:#222;--mute:#666;--line:#ccc}</style><main id=anchor></main>`;
(async()=>{const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});try{
 for(const accountChanges of [false,true]){
  const context=await browser.newContext({viewport:{width:1840,height:1000},deviceScaleFactor:1.5});
  let release,requested;const gate=new Promise(r=>release=r),started=new Promise(r=>requested=r);
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:fixture});
   if(u.pathname==='/c++/concept-mind.mjs'){requested();await gate;}
   const file=path.resolve(ROOT,u.pathname.replace(/^\/c\+\+\//,''));
   if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
   const body=fs.readFileSync(file);
   return route.fulfill({contentType:path.extname(file)==='.css'?'text/css':'text/javascript',body});
  });
  const page=await context.newPage();page.setDefaultTimeout(5000);await page.goto(origin+'/');
  await page.evaluate(async courses=>{const {libraryTools}=await import('/c++/study.mjs');window.render=(owner)=>libraryTools(document.querySelector('#anchor'),courses,owner);window.render('guest');},catalog);
  await page.locator('.mind-launch').click();await started;
  await page.evaluate(change=>window.render(change?'new-account':'guest'),accountChanges);
  release();
  if(accountChanges){
   // Await the same real module to guarantee the pending old click resolved.
   await page.evaluate(()=>import('/c++/concept-mind.mjs'));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   assert.equal(await page.locator('#concept-mind').count(),0,'old account click must not open in new account');
   await page.locator('.mind-launch').click();
  }
  await page.locator('#concept-mind[open] .cm-graph canvas').first().waitFor();
  await page.locator('.cm-labels button').first().waitFor();
  assert.equal(await page.locator('#concept-mind[open]').count(),1);
  await context.close();
 }
 console.log('PASS: Concept Mind pending open survives catalog replacement, cancels old-account intent, renders real graph and labels.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
