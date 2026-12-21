import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {layout} from "../concept-layout.mjs";
import {fields} from "../concept-registry.mjs";
import {buildGraph,connections,sectionTerms} from "../concept-graph.mjs";
import {records} from "../study.mjs";
import {CHAPTERS,LECTURES,manifest} from "../manipulation/tools/build-course.mjs";

import "../books.js";
const outlines={};
await globalThis.BookIndex.locate({
  getOutline:async()=>[{title:"Chapter 1",dest:[0],items:[{title:"1.1 Jacobian matrix"},{title:"1.2 Partial derivatives"}]},
    {title:"Chapter 2",dest:[1],items:[{title:"Kalman filter"}]}],
  getPageLabels:async()=>null,numPages:2
},[{k:"chapter",x:"1",t:""}],null,outlines);
assert.deepEqual(sectionTerms(outlines["chapter:1"]),["Jacobian matrix","Partial derivatives"]);

const definitions=Object.values(fields).flat();
const ids=new Set(definitions.map(([id])=>id));
assert.equal(ids.size,definitions.length);
const all=buildGraph(definitions.map(([,heading])=>({course:"sample",kind:"lesson",heading,detail:""})));
for(const id of ids){
  assert.ok(all.get(id)?.sources.length,id);
  const visit=(id,seen)=>{
    assert.ok(!seen.has(id),"cycle at "+id);
    for(const parent of definitions.find(row=>row[0]===id)[3]?.split(" ")||[]){
      assert.ok(ids.has(parent),"missing "+parent);
      visit(parent,new Set([...seen,id]));
    }
  };
  visit(id,new Set());
}

const {courses}=JSON.parse(readFileSync(new URL("../worker/published/course-catalog-v1.json",import.meta.url)));
const publicGraph=buildGraph(records(courses,true));
assert.ok(publicGraph.get("telemetry").courses.has("cpp"));
assert.ok(publicGraph.get("telemetry").courses.has("python-robotics"));
assert.ok(publicGraph.get("ekf").before.includes("kalman"));
assert.ok(publicGraph.get("jacobian").sources.some(r=>r.day===16));
assert.ok(publicGraph.get("astar").sources.some(s=>s.href.includes("item=")));
assert.ok(publicGraph.get("rrtstar").before.includes("rrt"));
assert.ok(!publicGraph.has("robotjac"));

// Use the actual manipulation lecture outline with synthetic anchors for its external readings.
const chapters=Object.fromEntries(CHAPTERS.map(([ch,number,title])=>[ch,{number,title,exercises:[],
  anchors:LECTURES.filter(([, ,r])=>r?.ch===ch&&r.heading).map(([, ,r],i)=>({id:String(i),heading:r.heading}))}]));
chapters.pick.exercises.push({id:"pick-01",number:"3.1",title:"Spatial frames and positions",notebooks:[],url:"https://example.org"});
const enrolled=manifest(chapters);
const joined=buildGraph(records([...courses,enrolled],true));
assert.ok(joined.get("frames").courses.has("cpp"));
assert.ok(joined.get("frames").sources.some(s=>s.href.includes("course=private-manipulation&item=")));
assert.ok(joined.has("differential"));
assert.ok(joined.get("planning").courses.size>=2);

const lesson=(course,heading,detail="")=>({course,heading,kind:"lesson",detail});
const extra=[lesson("a","Centroidal dynamics"),lesson("b","Centroidal Dynamics"),
  lesson("b","Singular value decomposition"),lesson("c","SVD"),
  lesson("b","Force control","Force control requires matrix rank"),
  lesson("b","Manipulator Jacobian"),lesson("b","RRT*")];
const graph=buildGraph(extra);
assert.deepEqual(graph.get("topic:centroidal dynamics").courses,new Set(["a","b"]));
assert.equal(graph.get("svd").courses.size,2);
assert.ok(graph.get("force").suggestions.has("rank"));
assert.ok(!graph.get("force").before.includes("rank"));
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
const chapter=buildGraph([lesson("a","Chapter 3","Rotation matrices | Quaternions")]);
assert.deepEqual([...chapter.keys()],["rotmat","quaternion"]);
assert.equal(connections(chapter).length,1);
assert.ok(!buildGraph([lesson("a","Chapter 3")]).size);
assert.deepEqual(sectionTerms(["3.1 Covariance","3.2 Variance"]),["Covariance","Variance"]);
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
console.log("PASS: registry, prerequisite ordering, public plans, MIT outline, new subjects, alias and evidence isolation");
