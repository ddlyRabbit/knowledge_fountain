const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),base=path.resolve(__dirname,'..');
const ctx=vm.createContext({courseId:'cpp',window:{},state:{checks:{}}});
vm.runInContext(fs.readFileSync(path.join(base,'data.js'),'utf8'),ctx);
ctx.PLAN=ctx.window.PLAN;
const app=fs.readFileSync(path.join(base,'app.js'),'utf8');
const helper=app.slice(app.indexOf('  function migrateCourseProgress('),app.indexOf('  function secLabel('));
vm.runInContext(helper,ctx);
const d=ctx.PLAN.days.find(d=>d.num===2);
assert.equal(d.refs.length,2);
const [a,b]=d.refs.map(r=>ctx.depthId(d,r));
const legacy=ctx.legacyDepthId(d);
ctx.state.checks=ctx.normalizeDepthChecks({[legacy]:1,'d1-topics-0':1});
assert.equal(ctx.state.checks[a],1);
assert.equal(ctx.state.checks[b],1);
ctx.setDepthCheck(d,d.refs[0],false);
assert.equal(ctx.state.checks[a],0);
assert.equal(ctx.state.checks[b],1);
assert.equal(ctx.state.checks[legacy],0);
ctx.state.checks=ctx.normalizeDepthChecks({...ctx.state.checks,[legacy]:1});
assert.equal(ctx.state.checks[a],0);
assert.equal(ctx.state.checks[b],1);
assert.equal(ctx.state.checks[legacy],0);
ctx.setDepthCheck(d,d.refs[0],true);
assert.equal(ctx.state.checks[legacy],1);
assert.equal(ctx.state.checks['d1-topics-0'],1);
for (const day of ctx.PLAN.days) {
 const ids=day.refs.map((r,i)=>ctx.sid(day,'depth',i));
 assert.equal(new Set(ids).size,ids.length);
 assert.equal(ctx.sid(day,'topics',0),day.concepts[0].id);
 for (const [sec, slots] of Object.entries(day.slots || {})) {
  assert.equal(slots.length, Array.isArray(day[sec]) ? day[sec].length : 1);
  slots.forEach((slot,i)=>assert.equal(ctx.sid(day,sec,i),'d'+day.n+'-'+sec+'-'+slot));
 }
 if (!day.refs.length) assert.equal(ctx.sid(day,'depth',0),ctx.legacyDepthId(day));
}
const changed={...d,concepts:null,slots:{topics:['updated-topic',1],build:['updated-build'],videos:['ignored']}};
assert.equal(ctx.sid(changed,'topics',0),'d'+d.n+'-topics-updated-topic');
assert.equal(ctx.sid(changed,'topics',1),'d'+d.n+'-topics-1');
assert.equal(ctx.sid(changed,'build',0),'d'+d.n+'-build-updated-build');
assert.equal(ctx.sid(changed,'videos',0),ctx.sid(d,'videos',0));
const migration=ctx.PLAN.migration;
const forwarded=ctx.PLAN.days.find(d=>d.num===6).concepts[1];
const [readKey,watchKey]=forwarded.legacy;
for(const key of [readKey,watchKey]){
 const old={ [key]:1, 'dw1-problems-0':1, 'dw2-depth-0':1, unrelated:1 };
 const state=ctx.migrateCourseProgress(old,{w2:'original note'});
 assert.equal(state.checks[forwarded.id],1);
 assert.equal(state.checks['dv2-1-problems-leetcode-1'],1);
 assert.equal(state.checks['dv2-2-depth-tour:chapter:2'],1);
 assert.equal(state.notes.w2,'original note');
 state.checks[forwarded.id]=0;
 const late=ctx.migrateCourseProgress({...state.checks,[watchKey]:1},state.notes);
 assert.equal(late.checks[forwarded.id],0);
 assert.equal(late.checks.unrelated,1);
}
const partialDay=ctx.PLAN.days.find(d=>d.num===2);
const second=ctx.depthId(partialDay,partialDay.refs[1]);
let sparse=ctx.migrateCourseProgress({'dw2-depth-0':1},{});
ctx.state.checks=ctx.normalizeDepthChecks(sparse.checks);
assert.equal(ctx.state.checks[second],undefined);
ctx.setDepthCheck(partialDay,partialDay.refs[0],false);
assert.equal(ctx.state.checks[second],undefined);
let lateSibling=ctx.migrateCourseProgress({...ctx.state.checks,'d1-depth-0':1},{});
assert.equal(lateSibling.checks[second],1);
assert.equal(lateSibling.checks[ctx.depthId(partialDay,partialDay.refs[0])],0);
assert.equal(ctx.PLAN.days.length,21);
const anchors=ctx.PLAN.days.flatMap(d=>d.refs.map(r=>r.b+':'+r.k+':'+r.x));
assert.equal(anchors.length,48);
assert.equal(new Set(anchors).size,48);
const approved = [[1,125],[1603,155],[56],[206,141],[49,1636],[341],[706,380],[88,215],[48,593],[54,200],[874],[1114,1115],[622],[190,621],[295],[1232],[1091,743],[973],[981,1396],[138],[165]];
const ids=[];
for (const [i,day] of ctx.PLAN.days.entries()){
  assert.equal(day.problems.length,approved[i].length);
  assert.deepEqual(Array.from(day.slots.problems),approved[i].map(id=>'leetcode-'+id));
  day.problems.forEach((html,j)=>{
    assert.match(html,/^<a href="https:\/\/leetcode\.com\/problems\/[a-z0-9-]+\/" target="_blank" rel="noopener">/);
    assert.ok(html.includes('>'+approved[i][j]+' '));
  });
  ids.push(...day.slots.problems);
}
assert.equal(ids.length,33);
assert.equal(new Set(ids).size,33);
assert.equal(ctx.migrateCourseProgress({'dv2-17-problems-leetcode-200':1},{}).checks['dv2-10-problems-leetcode-200'],1);
assert.equal(ctx.migrateCourseProgress({'dv2-17-problems-leetcode-200':0,'d3-problems-0':1},{}).checks['dv2-10-problems-leetcode-200'],0);
assert.equal(ctx.migrateCourseProgress({'dv2-17-problems-leetcode-200':1,'dv2-10-problems-leetcode-200':0},{}).checks['dv2-10-problems-leetcode-200'],0);
assert.doesNotMatch(app,/solve it on leetcode in another tab/i);
const concepts=ctx.PLAN.days.flatMap(d=>d.concepts);
assert.equal(concepts.length,55);
assert.equal(concepts.filter(c=>c.slug).length,15);
assert.equal(new Set(concepts.map(c=>c.id)).size,55);
assert.equal(concepts.filter(c=>!c.watch).length,0);
assert.equal(Object.keys(ctx.PLAN.migration.localProblems).length,5);

assert.match(app,/openRef\(ref\.b,ref\.k \+ ":" \+ ref\.x,function/);
// Drive-imported course refs carry an explicit one-based page. Existing
// hosted/native chapter routing keeps saved note position, resume and default
// mapped chapter page semantics, including the old fallback to page one.
const routed=app.match(/if \(ref && \(hostedPrivate\(ref\.b\) \|\| window\.tabletReader\)\) \{\s*showManagedPdf\(\{id:ref\.b, page:([^\n]+)\}, null, step\)/);
assert.ok(routed,'Managed PDF reader route remains present');
const pageExpression=routed[1];
const evaluatePage=(driveCourse,ref,chapter,resume,notePosition)=>vm.runInNewContext(pageExpression,{driveCourse,ref,chapter,resume,notePosition});
assert.equal(evaluatePage(false,{x:'42'},{p:7},false,null),7);
assert.equal(evaluatePage(false,{x:'42'},{p:19},true,null),0);
assert.equal(evaluatePage(false,{x:'42'},null,false,null),1);
assert.equal(evaluatePage(false,{x:'42'},{p:7},false,{page:19}),19);
assert.equal(evaluatePage(true,{x:'42'},null,false,null),42);
assert.equal(evaluatePage(true,{x:'42'},null,true,null),42);
assert.equal(evaluatePage(true,{x:'42'},null,true,{page:9}),9);
assert.match(app,/openAnnotatedPdf\(managed\.id, managed\.page, null, active/);
console.log('PASS: stable chapter IDs, existing aggregate migration, independent checks, explicit unchecks and legacy compatibility.');

// Lab guides are resources of the notebook task. Keep its existing progress
// ID even if an older cached catalogue still contains the duplicate Build.
const python=vm.createContext({courseId:'python-robotics',window:{},esc:s=>s});
vm.runInContext(fs.readFileSync(path.join(base,'python-robotics/data.js'),'utf8'),python);
python.PLAN=python.window.PLAN;
vm.runInContext(helper,python);
for (const day of python.PLAN.days) {
 const guide=day.concepts.find(c=>c.readTitle==='Hands-on lab');
 const i=day.slots.problems.indexOf('colab-lab-'+day.num);
 assert.equal(python.labDays.get(day).guide.id,guide.id);
 assert.equal(python.labDays.get(day).index,i);
 assert.equal(python.sid(day,'problems',i),'d'+day.n+'-problems-colab-lab-'+day.num);
 assert.equal(python.list(day,'topics').length,day.concepts.length-1);
 for(const [index,topic] of python.topicsFor(day).entries()) {
  assert.notEqual(python.sid(day,'topics',index),guide.id);
  assert.equal(python.sid(day,'topics',index),topic.id);
 }
 assert.equal(day.build,'');
 day.build='<p>Old notebook directions</p>';
 assert.equal(python.list(day,'build').length,0);
}
console.log('PASS: Python lab guides share notebook progress with no duplicate Build.');
