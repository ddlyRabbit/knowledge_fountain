import test from 'node:test';import assert from 'node:assert/strict';
import {planSpace,lessonStarts,growPage} from '../notebooks/src/learn-pages.js';
const line=.04,at=(top,bottom)=>({top,bottom}),end=m=>[+(m.item.top+m.dy).toFixed(3),+(m.item.bottom+m.dy).toFixed(3)];
test('content below moves down on the same page while it fits',()=>{
 const p=planSpace([at(.1,.2),at(.4,.5)],.3,.2,line);assert.equal(p.pages,0);assert.equal(p.moves.length,1);assert.deepEqual(end(p.moves[0]),[.6,.7]);});
test('what no longer fits starts the next page, in the same arrangement, never cut',()=>{
 const items=[at(.1,.15),at(.4,.5),at(.7,.8),at(.82,.9)],p=planSpace(items,.3,.4,line);
 assert.equal(p.pages,1);const by=new Map(p.moves.map(m=>[m.item,m]));assert.ok(!by.has(items[0]));assert.equal(by.get(items[1]).page,0);assert.equal(by.get(items[2]).page,1);assert.equal(by.get(items[3]).page,1);
 assert.ok(Math.abs((by.get(items[3]).item.top+by.get(items[3]).dy)-(by.get(items[2]).item.top+by.get(items[2]).dy)-.12)<1e-9);});
test('every result stays on a page, for any place and size',()=>{
 let seed=7;const r=()=>(seed=(seed*16807)%2147483647)/2147483647;
 for(let n=0;n<4000;n++){const items=Array.from({length:1+Math.floor(r()*12)},()=>{const t=r()*.95;return at(t,Math.min(1,t+r()*(r()<.1?.9:.15)));}),y=r(),amount=r()*3,p=planSpace(items,y,amount,line);
  for(const m of p.moves){const top=m.item.top+m.dy,bottom=m.item.bottom+m.dy;assert.ok(top>-1e-6&&bottom<1+line/2+1e-6,JSON.stringify({items,y,amount,m}));assert.ok(m.page<=p.pages);}
  for(const i of items)assert.ok(p.moves.filter(m=>m.item===i).length<=1);}});
test('nothing below adds whole pages',()=>{assert.deepEqual(planSpace([at(.1,.2)],.5,.3,line),{pages:1,moves:[]});});
test('one heading per day and lesson',()=>{const c=(d,t)=>({dayId:d,dayTitle:'Day '+d,...(t?{topicId:t,topicTitle:'T'+t}:{})});
 assert.deepEqual(lessonStarts({course:{},pages:[{id:'a',context:c('1')},{id:'b',context:c('1','x')},{id:'c',context:c('1','x')},{id:'d',context:c('2','y')}]}),[{pageId:'a',day:'Day 1',topic:''},{pageId:'b',day:'',topic:'Tx'},{pageId:'d',day:'Day 2',topic:'Ty'}]);assert.deepEqual(lessonStarts({pages:[]}),[]);});
test('a day page gets longer by whole lines, up to the longest page the format allows',()=>{
 const paper={width:595.28,height:739.7,spacing:11.38,margin:37,color:'#fffdf8'},g=growPage({paper},10/65);assert.equal(g.paper.height,853.5);assert.ok(Math.abs(g.added-10/65)<1e-9);assert.ok(Math.abs(g.scale*853.5-739.7)<1e-6);
 assert.equal(growPage({paper},1),null);assert.equal(growPage({},.2),null);});
