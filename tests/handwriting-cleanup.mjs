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
test('uncertain, math, diagrams, empty, late/cancel and model failure preserve originals',async()=>{
 const marks=row(),run=recognize=>planPageCleanup({page:1,aspect:1.4,marks,recognize});
 for(const result of [{text:"robot notes",confidence:.4},{text:"x + y = 3",confidence:1},{text:"robot notes",scores:[null,null]}])assert.equal((await run(async()=>result)).add.length,0);
 assert.equal(pageRegions([]).length,0);
 // Highlighted writing converts; the highlight itself is never part of a group.
 const glow={...base,inkId:crypto.randomUUID(),brush:"highlight",points:[.08,.23,.6,.24]},lit=pageRegions([...marks,glow]);
 assert.equal(lit.length,1);assert.ok(!lit[0].ids.includes(glow.inkId));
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

import {decode} from '../local-ocr-ctc.mjs';
test('CTC confidence uses best per collapsed run, preserves repeats, blank and unknown safely',()=>{
 const dict=['a','b'],logits=rows=>({dims:[1,rows.length,4],data:Float32Array.from(rows.flat())});
 const rows=[[0,-8,1,0],[0,-8,12,0],[12,-8,0,0],[0,-8,11,0],[0,-8,0,12]];
 const result=decode(logits(rows),{data:[rows.length]},dict);
 assert.equal(result.text,'aab');assert.ok(result.min>.99&&result.margin>.99);
 assert.deepEqual(decode(logits([[0,9,0,0]]),{data:[1]},dict),{text:'',confidence:0,min:0,margin:0});
 assert.deepEqual(decode(logits([[9,0,0,0]]),{data:[1]},dict),{text:'',confidence:0,min:0,margin:0});
 assert.equal(decode(logits([[0,0,NaN,12]]),{data:[1]},dict).text,'');
 assert.throws(()=>decode(logits(rows),{data:[1.5]},dict),/shape/);
});
test('only genuine multiple-word gaps divide a line, never uniform letter spacing or isolated words',()=>{
 const make=(x,extra={})=>({...base,inkId:crypto.randomUUID(),width:.003,points:[x,.25,x+.007,.285,x+.012,.25],...extra});
 const words=Array.from({length:4},(_,w)=>Array.from({length:5},(_,i)=>make(.05+w*.18+i*.025))).flat();
 let regions=pageRegions(words);assert.equal(regions.length,2);assert.equal(regions[0].marks.length,10);assert.equal(regions[1].marks.length,10);
 assert.equal(new Set(regions.flatMap(r=>r.ids)).size,words.length);
 // A drawn shape crossing the writing leaves that part as ink.
 const scrawl={...make(.06),width:.004,points:[.02,.2,.1,.27,.2,.26,.24,.4,.02,.2]};
 regions=pageRegions([...words,scrawl]);assert.equal(regions.length,1);assert.deepEqual(regions[0].ids,words.slice(10).map(m=>m.inkId));
});


import {hasTerminalMark,reconcileText,plainText} from '../page-cleanup.mjs';
test('closing punctuation follows the pen marks: a written dot is kept, an invented one is dropped',async()=>{
 const marks=row(),dot={...base,inkId:crypto.randomUUID(),width:.002,points:[.494,.264,.496,.265],samples:[0,.5,-1,-1,10,.5,-1,-1]};
 const groups=pageRegions([...marks,dot]);assert.equal(groups.length,1);assert.ok(groups[0].ids.includes(dot.inkId));
 assert.equal(hasTerminalMark(groups[0]),true);
 const run=text=>planPageCleanup({page:1,aspect:1.4,marks:[...marks,dot],recognize:async()=>({text,confidence:.99})});
 assert.equal((await run('robot notes')).add[0].text,'robot notes.');
 assert.equal((await run('robot notes.')).add[0].text,'robot notes.');
 const plain=pageRegions(marks)[0];
 assert.equal(reconcileText(plain,'robot notes.'),'robot notes');assert.equal(reconcileText(plain,'Day 1 2'),'Day 12');assert.equal(reconcileText(plain,'Room 21.0'),'Room 210');
 const upper=pageRegions([...marks,{...dot,points:[.494,.232,.496,.233]}])[0];
 assert.equal(hasTerminalMark(upper),false);
});
test('text boxes: text travels with cleanup marks only, legacy replies strip it, edits keep position',async()=>{
 const {stripInkText,validInkText}=await import('../ink-wire.mjs');
 const {editedTextBox,textBoxAt}=await import('../handwriting-cleanup.mjs');
 const {choose,THRESHOLDS}=await import('../trocr.mjs');
 const [line]=layoutCleanCopy('robot notes',{page:2,aspect:1.3,x:.2,y:.4,size:.03});
 const box={...line,text:'robot notes'};
 assert.deepEqual(decodeInkMark(encodeInkMark(box)),box);
 const legacy=decodeInkMark(stripInkText(encodeInkMark(box)));
 assert.equal('text' in legacy,false);const {text,...rest}=box;assert.deepEqual(legacy,rest);
 assert.deepEqual(stripInkText(encodeInkMark(line)),encodeInkMark(line));
 for(const bad of [{...base,text:'pen ink'},{...box,text:''},{...box,text:' padded'},{...box,text:'x'.repeat(401)},{...box,text:'line\nbreak'},{...box,text:7}]){
  assert.equal(validInkText(bad),false);assert.throws(()=>encodeInkMark(bad));
 }
 const edited=editedTextBox(box,'  robot   nodes ',{aspect:1.3});
 assert.equal(edited.text,'robot nodes');assert.notEqual(edited.inkId,box.inkId);assert.equal(edited.created,box.created);
 const bounds=m=>{let l=1,t=1;for(const r of m.outlines)for(let i=0;i<r.length;i+=2){l=Math.min(l,r[i]);t=Math.min(t,r[i+1]);}return {l,t};};
 assert.ok(Math.abs(bounds(edited).l-bounds(box).l)<.004&&Math.abs(bounds(edited).t-bounds(box).t)<.006);
 assert.deepEqual(decodeInkMark(encodeInkMark(edited)),edited);
 assert.throws(()=>editedTextBox(box,'   ',{aspect:1.3}),/Type some text/);
 assert.throws(()=>editedTextBox(box,'robot '.repeat(40),{aspect:1.3}),/too long/);
 assert.equal(textBoxAt([line,box],.21,.41,1.3),box);assert.equal(textBoxAt([line],.21,.41,1.3),null);
 // The most confident reading wins; below the floor the ink stays.
 const r=(text,confidence)=>({text,confidence});
 assert.deepEqual(choose([r('robot nodes',.7),r('robot notes',.8)]).text,'robot notes');
 assert.equal(choose([r('robot notes',THRESHOLDS.floor-.01)]).text,'');assert.equal(choose([r('',.99)]).text,'');
});
test('words, numbers and joined writing convert; equations and sketches stay ink',()=>{
 for(const t of ['important','Day 12','See page 36.','I am here','Why does it shake?','3 trials, then stop'])assert.equal(plainText(t,.7),true,t);
 for(const t of ['a t b - c','x - 3y t 2','y # max t b','f ( x ) - 2x','2 + 2 = 4','0 0','1111','X','www','P(A|B)','PXAB )'])assert.equal(plainText(t,.95),false,t);
 assert.equal(plainText('kV',.65),false);assert.equal(plainText('to',.9),true);
 const pen=points=>({...base,inkId:crypto.randomUUID(),width:.003,points});
 // One long wavy stroke is a joined-up word; a drawn box, line or arrow is not.
 const word=pen(Array.from({length:60},(_,i)=>[.1+i*.0035,.3+(i%4<2?0:.022)]).flat());
 assert.equal(pageRegions([word]).length,1);
 assert.equal(pageRegions([pen([.1,.5,.4,.5])]).length,0);
 assert.equal(pageRegions([pen([.1,.5,.2,.5,.2,.56,.1,.56,.1,.5])]).length,0);
 // More than 24 groups on a dense page are all planned.
 const dense=Array.from({length:30},(_,n)=>pen(Array.from({length:60},(_,i)=>[.1+i*.0035,.02+n*.032+(i%4<2?0:.012)]).flat()));
 assert.equal(pageRegions(dense).length,30);
});
