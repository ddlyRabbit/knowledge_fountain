import {test} from 'node:test';
import assert from 'node:assert/strict';
import {layoutCleanCopy,handwritingSelection,recognitionStrokes,CLEANUP_TOOL} from '../handwriting-cleanup.mjs';
import {recognitionStatus,prepareRecognition,recognizeHandwriting} from '../handwriting-recognition.mjs';
import {encodeInkMark,decodeInkMark} from '../ink-wire.mjs';
const base={page:1,inkId:crypto.randomUUID(),created:3,brush:"pen",width:.01,color:[2,3,4],opacity:1,
  points:[.2,.35,.4,.37],samples:[0,.5,-1,-1,10,.6,-1,-1],outlines:[]};
test('selection excludes highlighters and already generated copies, keeps stroke order',()=>{
  const other={...base,inkId:crypto.randomUUID(),created:2};
  const selected=handwritingSelection([base,{...base,brush:"highlight"},{...base,tool:CLEANUP_TOOL},other],[.1,.3,.45,.4]);
  assert.deepEqual(selected,[other,base]);assert.deepEqual(recognitionStrokes([base]),[{width:.01,points:[{x:.2,y:.35},{x:.4,y:.37}]}]);
  assert.deepEqual(handwritingSelection([base],[.5,.5,.8,.8]),[]);
});
test('Caveat text creates valid legacy wire-compatible immutable ink, no text metadata',()=>{
  const input="Hello World: Résumé, café.\nRobot learning - control.";
  const copies=layoutCleanCopy(input,{page:3,aspect:1.4,x:.06,y:.45,size:.03});
  assert.ok(copies.length>=2);for(const m of copies){
    assert.equal(m.tool,CLEANUP_TOOL);assert.equal(m.page,3);
    assert.equal(m.outlines.length,m.points.length-1);assert.ok(m.outlines.every(r=>r.length>=6&&r.every(v=>v>=0&&v<=1)));
    assert.deepEqual(decodeInkMark(encodeInkMark(m)),m);
    assert.equal(Object.hasOwn(m,"text"),false);
  }
});
test('empty, unsupported, oversized and off-page copies do not commit',()=>{
  assert.deepEqual(layoutCleanCopy("",{page:1,aspect:1.4}),[]);
  assert.throws(()=>layoutCleanCopy("A".repeat(401),{page:1,aspect:1.4}),/shorter/);
  assert.throws(()=>layoutCleanCopy("हाय",{page:1,aspect:1.4}),/cannot render/);
  assert.throws(()=>layoutCleanCopy("Copy",{page:1,aspect:1.4,y:.96,size:.075}),/fit/);
});
test('browser recognition is unavailable; mock local engine receives only normalized selected vectors',async()=>{
  assert.equal((await recognitionStatus("en-US",{})).available,false);
  await assert.rejects(()=>recognizeHandwriting(recognitionStrokes([base]),{bridge:{}}),/unavailable/);
  let received;
  const bridge={status:async()=>({available:true,ready:true,engine:"android-digital-ink"}),recognizeInk:async args=>{received=args;return {candidates:["hello","hallo"]};}};
  const result=await recognizeHandwriting(recognitionStrokes([base]),{pageWidth:600,pageHeight:840,bridge});
  assert.equal(result.text,"hello");assert.deepEqual(Object.keys(received).sort(),["language","strokes"]);
  assert.ok(received.strokes.flat().every(p=>p.x>=0&&p.x<=1600&&p.y>=0&&p.y<=1600));
  assert.equal(prepareRecognition(recognitionStrokes([base])).strokes.length,1);
});

import {pageRegions,planPageCleanup} from '../handwriting-cleanup.mjs';
import {verifyOCRAsset} from '../local-ocr-assets.mjs';
const row=(y=.23,page=1)=>Array.from({length:10},(_,i)=>({...base,inkId:crypto.randomUUID(),page,width:.004,
 points:[.10+i*.04,y,.112+i*.04,y+.035,.123+i*.04,y+.001],samples:[0,.5,-1,-1,10,.5,-1,-1,20,.5,-1,-1]}));
test('automatic cleanup replaces only confident prose in its own region; all source geometry retained for grouped undo',async()=>{
 const pen=row(),highlight={...base,inkId:crypto.randomUUID(),brush:"highlight",points:[.08,.5,.6,.51]},underline={...base,inkId:crypto.randomUUID(),points:[.08,.56,.6,.56]};
 const marks=[...pen,highlight,underline],before=structuredClone(marks);
 const result=await planPageCleanup({page:1,aspect:1.4,marks,recognize:async()=>({text:"robot notes",confidence:.99})});
 assert.equal(result.accepted,1);assert.equal(result.add.length,1);assert.equal(result.remove.length,10);
 assert.deepEqual(result.originals.map(m=>m.inkId).sort(),pen.map(m=>m.inkId).sort());
 assert.deepEqual(marks,before);assert.equal(result.add[0].page,1);
 assert.deepEqual(decodeInkMark(encodeInkMark(result.add[0])),result.add[0]);
 assert.ok(!result.remove.some(x=>[highlight.inkId,underline.inkId].includes(x.id)));
});
test('uncertain, math, diagrams, empty, overlapping highlight, late/cancel and model failure preserve originals',async()=>{
 const marks=row(),run=recognize=>planPageCleanup({page:1,aspect:1.4,marks,recognize});
 for(const result of [{text:"robot notes",confidence:.4},{text:"x + y = 3",confidence:1},{text:"foo bar",confidence:1},{text:"robot notes",scores:[null,null]}])assert.equal((await run(async()=>result)).add.length,0);
 assert.equal(pageRegions([]).length,0);
 assert.equal(pageRegions([...marks,{...base,inkId:crypto.randomUUID(),brush:"highlight",points:[.08,.23,.6,.24]}]).length,0);
 assert.equal(pageRegions([{...base,inkId:crypto.randomUUID(),points:[.05,.05,.7,.05]}]).length,0);
 let current=true;const late=await planPageCleanup({page:1,aspect:1.4,marks,check:()=>current,recognize:async()=>{current=false;return {text:"robot notes",confidence:1};}});
 assert.equal(late.cancelled,true);assert.deepEqual(late.remove,[]);
 await assert.rejects(()=>run(async()=>{throw Error("recognition failure")}),/failure/);
});
test('model assets require exact bytes before inference',async()=>{
 const text=new TextEncoder().encode('abc'),good={size:3,sha:"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"};
 assert.equal(await verifyOCRAsset(text.buffer,good),text.buffer);
 await assert.rejects(()=>verifyOCRAsset(text.buffer,{...good,size:4}),/size/);
 await assert.rejects(()=>verifyOCRAsset(text.buffer,{...good,sha:"0".repeat(64)}),/integrity/);
});
