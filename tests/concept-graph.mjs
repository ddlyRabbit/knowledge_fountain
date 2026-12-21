import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {layout} from "../concept-layout.mjs";
import {concepts} from "../concept-registry.mjs";
import {buildGraph,connections,prerequisites,registry,resolve,sectionTerms} from "../concept-graph.mjs";
import {applyMap,checkMap,checkRegistry,mapItems} from "../concept-map-tools.mjs";
import {records} from "../study.mjs";
import {manifest,offlineChapters,plainManifest,CONCEPT_MAP} from "../manipulation/tools/build-course.mjs";

import "../books.js";
const outlines={};
await globalThis.BookIndex.locate({
  getOutline:async()=>[{title:"Chapter 1",dest:[0],items:[{title:"1.1 Jacobian matrix"},{title:"1.2 Partial derivatives"}]},
    {title:"Chapter 2",dest:[1],items:[{title:"Kalman filter"}]}],
  getPageLabels:async()=>null,numPages:2
},[{k:"chapter",x:"1",t:""}],null,outlines);
assert.deepEqual(sectionTerms(outlines["chapter:1"]),["Derivatives and Jacobians"]);

assert.deepEqual(checkRegistry(),[]);
const ids=new Set(concepts.map(([id])=>id));
const all=buildGraph(concepts.map(([,heading])=>({course:"sample",kind:"lesson",heading,detail:""})));
for(const id of ids)assert.ok(all.get(id)?.sources.length,id);
for(const node of registry.values())assert.ok(node.definition&&node.topic&&node.field,node.id);

const {courses}=JSON.parse(readFileSync(new URL("../worker/published/course-catalog-v1.json",import.meta.url)));
const publicGraph=buildGraph(records(courses,true));
assert.ok(publicGraph.get("telemetry").courses.has("cpp"));
assert.ok(publicGraph.get("telemetry").courses.has("python-robotics"));
// A Python refresher: Day 4 uses neural networks and imitation learning, it does not introduce them.
for (const item of ["py-telemetry-pytorch-policy","dpy-telemetry-day-4-problems-colab-lab-4"])
  for (const id of ["networks","imitation"])
    assert.ok(publicGraph.get(id).sources.filter(s=>s.item===item).every(s=>s.role==="u"),item+" should only use "+id);
for (const [day, concepts] of [
  [1, ["functions","validation"]], [2, ["vectorisation","arrays","linear"]],
  [3, ["class","arrays","environment","testing"]], [4, ["training","networks","imitation","testing"]],
  [5, ["experiments","training","testing"]]
]) {
  const lab=courses[1].plan.days[day-1].concepts.find(c=>c.readTitle==="Hands-on lab");
  assert.equal(courses[1].plan.days[day-1].build,"");
  for (const item of [lab.id,"dpy-telemetry-day-"+day+"-problems-colab-lab-"+day]) {
    for (const id of concepts) {
      assert.ok(publicGraph.get(id)?.sources.some(s=>s.item===item), item+" missing from "+id);
    }
    if (day===3) assert.ok(!publicGraph.get("strings").sources.some(s=>s.item===item));
  }
}
assert.ok(publicGraph.get("kalman").before.includes("gaussian"));
assert.ok(publicGraph.get("jacobian").sources.some(r=>r.day===16));
assert.ok(publicGraph.get("graph").sources.some(s=>s.href.includes("item=")));
assert.ok(publicGraph.get("sampling").before.includes("planning"));
assert.ok(!publicGraph.has("ekf")&&!publicGraph.has("rrt"));
assert.ok(!publicGraph.has("robotjac"));

// The real MIT outline and exercises, with its reviewed map.
const enrolled=manifest(await offlineChapters());
assert.deepEqual(checkMap(plainManifest(await offlineChapters()),CONCEPT_MAP),[]);
const joined=buildGraph(records([...courses,enrolled],true));
assert.ok(joined.get("frames").courses.has("cpp"));
assert.ok(joined.get("frames").sources.some(s=>s.href.includes("course=private-manipulation&item=")));
assert.ok(joined.has("robotjac")&&!joined.has("differential"));
assert.ok(joined.get("planning").courses.size>=2);

// Coherence: every published item is mapped, each course reads as one
// connected map, and the courses meet where they teach the same thing.
function components(graph){
  const adjacent=new Map([...graph.keys()].map(id=>[id,[]]));
  for(const e of connections(graph)){adjacent.get(e.source).push(e.target);adjacent.get(e.target).push(e.source)}
  const seen=new Set();let count=0;
  for(const id of adjacent.keys()){
    if(seen.has(id))continue;
    count++;
    const stack=[id];seen.add(id);
    while(stack.length)for(const next of adjacent.get(stack.pop()))if(!seen.has(next)){seen.add(next);stack.push(next)}
  }
  return count;
}
for(const course of [...courses,enrolled]){
  const rows=records([course],true);
  for(const {item} of mapItems(course))assert.ok(rows.some(r=>r.item===item&&r.concepts?.length),course.id+" "+item);
  const graph=buildGraph(rows);
  assert.equal(components(graph),1,course.id+" splits into separate maps");
  for(const node of graph.values()){
    assert.notEqual(node.field,"Other",course.id+" invented "+node.name);
    assert.ok(node.sources.every(s=>s.role),node.id);
  }
}
assert.equal(components(joined),1);
for(const [id,a,b] of [["telemetry","cpp","python-robotics"],["testing","cpp","python-robotics"],["validation","cpp","python-robotics"],
  ["hash","cpp","python-robotics"],["frames","cpp","private-manipulation"],["rotation","cpp","private-manipulation"],
  ["feedback","cpp","private-manipulation"],["sampling","cpp","private-manipulation"],
  ["simulation","cpp","private-manipulation"],["planning","cpp","private-manipulation"]])
  assert.ok(joined.get(id).courses.has(a)&&joined.get(id).courses.has(b),"missing bridge "+id);
// A prerequisite one course teaches links to a concept another course teaches.
assert.ok(joined.get("robotjac").before.includes("jacobian"));
assert.ok(prerequisites(joined,"kalman").includes("jacobian"));
// Concepts no selected course teaches are skipped: Kalman filters still reach
// Probability through the absent State estimation.
const kalmanOnly=buildGraph(records([applyMap(courses[0],{version:1,course:"cpp",items:Object.fromEntries(mapItems(courses[0]).map(({item})=>[item,item==="concept-16-1"?"kalman":"probability"]))})],true));
assert.ok(kalmanOnly.get("kalman").before.includes("probability"));
// Broader concepts: merged ideas stay searchable, and retired IDs still resolve.
assert.ok(registry.get("kalman").covers.includes("Extended Kalman filter"));
assert.ok(registry.get("kalman").aliases.includes("ekf"));
assert.equal(resolve("ekf"),"kalman");
const legacy=structuredClone(courses[0]);
for(const day of legacy.plan.days)day.topics=day.topics.map(t=>t.replace(/^cm2\|concept-16-1\|.*$/,"cm2|concept-16-1|ekf|ukf"));
assert.ok(buildGraph(records([legacy],true)).get("kalman").sources.some(s=>s.item==="concept-16-1"));
// "-" marks an item reviewed as having no concept; it adds nothing and needs no tag.
const placeholder=Object.fromEntries(mapItems(courses[1]).map(({item})=>[item,item==="dpy-telemetry-day-1-problems-colab-lab-1"?"-":"testing"]));
assert.deepEqual(checkMap(courses[1],{version:1,course:"python-robotics",items:placeholder}),[]);
const none=applyMap(courses[1],{version:1,course:"python-robotics",items:placeholder});
assert.ok(!none.plan.days.flatMap(d=>d.topics).some(t=>t.startsWith("cm2|dpy-telemetry-day-1-problems-colab-lab-1|")));
assert.ok(!buildGraph(records([none],true)).get("testing").sources.some(s=>s.item==="dpy-telemetry-day-1-problems-colab-lab-1"));
assert.match(checkMap(courses[1],{version:1,course:"python-robotics",items:{...placeholder,"py-telemetry-test-the-report":""}}).join(),/no concepts/);
assert.equal(checkMap(courses[0],{version:1,course:"cpp",items:{}}).filter(e=>e.startsWith("Unmapped item")).length,mapItems(courses[0]).length);
assert.throws(()=>applyMap(courses[0],{version:1,course:"cpp",items:{"concept-1-1":"no-such-concept"}}),/unknown concept no-such-concept/);
// Old clients and unknown IDs: a tag naming a concept the list lacks is ignored.
const odd=structuredClone(courses[1]);
odd.plan.days[0].topics=odd.plan.days[0].topics.map(t=>t.startsWith("cm2|py-telemetry-functions-and-returns|")?t+"|from-the-future":t);
assert.ok(!buildGraph(records([odd],true)).has("from-the-future"));

const lesson=(course,heading,detail="")=>({course,heading,kind:"lesson",detail});
const extra=[lesson("a","Centroidal dynamics"),lesson("b","Centroidal Dynamics"),
  lesson("b","Singular value decomposition"),lesson("c","SVD"),
  lesson("b","Manipulator Jacobian"),lesson("b","RRT*")];
const graph=buildGraph(extra);
assert.deepEqual(graph.get("topic:centroidal dynamics").courses,new Set(["a","b"]));
assert.equal(graph.get("svd").courses.size,2);
assert.ok(!graph.has("jacobian"));
assert.ok(!graph.has("rrt"));
assert.ok(!buildGraph(extra.slice(2)).has("topic:centroidal dynamics"));
assert.ok(!records([{status:"unavailable",plan:{}}],true).length);
const walking=[lesson("first","ZMP"),lesson("next","Zero moment point (ZMP)"),
  lesson("third","Walking","Use the zero moment point for balance")];
for(const input of [walking,[...walking].reverse()]){
  const concepts=buildGraph(input);
  assert.equal(concepts.get("topic:zero moment point").courses.size,3);
  assert.ok(!concepts.has("topic:zmp"));
}
assert.ok(!buildGraph(walking.slice(0,1)).has("topic:zero moment point"));
assert.ok(!publicGraph.has("topic:byte order concept"));
for(const label of ["Lecture 1","Chapter 3","Chapter IV","Assignments","Part II","Day 14","Course topics","Chapter 5: New models","Watch lecture","Overview","Lesson 01","Chapter 3: Advanced navigation"]){
  assert.equal(buildGraph([lesson("a",label)]).size,0,label);
}
const chapter=buildGraph([lesson("a","Chapter 3","Rotation matrices | Quaternions | Kalman filter")]);
assert.deepEqual([...chapter.keys()].sort(),["kalman","rotation"]);
assert.equal(connections(chapter).length,0);
assert.ok(!buildGraph([lesson("a","Chapter 3")]).size);
assert.deepEqual(sectionTerms(["3.1 Covariance","3.2 Variance"]),["Gaussians and covariance","Probability and random variables"]);
for(const n of joined.values())assert.ok(n.sources.every(s=>s.href&&s.title)&&n.sources.length>0);
const same={course:"a",day:1,item:"a",kind:"Reading",heading:"SVD and CSV",detail:""};
assert.equal(connections(buildGraph([same,{...same,kind:"Video"}])).length,0);
assert.equal(connections(buildGraph([same,{...same,item:"b"}]))[0].type,"inferred");
for(const size of [100,500,1000,2000]){
  const nodes=new Map(Array.from({length:size},(_,i)=>[String(i),{id:String(i),field:"Other"}]));
  const edges=[...nodes.keys()].slice(1).map(k=>({source:String(Number(k)-1),target:k}));
  const start=performance.now();
  const positions=layout(nodes,edges,1.5,new Map());
  assert.equal(positions.size,size);
  for(const p of positions.values())assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
  console.log("Layout",size,Math.round(performance.now()-start),"ms");
}
console.log("PASS: concept list, course maps, coherence and bridges, unmapped-course fallback, alias and evidence isolation");
