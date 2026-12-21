import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fields} from "../concept-registry.mjs";
import {buildGraph,pathTo} from "../concept-graph.mjs";
import {records} from "../study.mjs";
import {CHAPTERS,LECTURES,manifest} from "../manipulation/tools/build-course.mjs";

const definitions=Object.values(fields).flat();
const ids=new Set(definitions.map(([id])=>id));
assert.equal(ids.size,definitions.length);
const all=buildGraph(definitions.map(([,heading])=>({course:"sample",kind:"lesson",heading,detail:""})));
for(const id of ids){
  assert.ok(all.get(id)?.sources.length,id);
  const seen=new Set();
  for(const step of pathTo(all,id)){
    assert.ok(step.before.every(p=>seen.has(p)),"cyclic or missing prerequisite for "+step.name);
    seen.add(step.id);
  }
}

const {courses}=JSON.parse(readFileSync(new URL("../worker/published/course-catalog-v1.json",import.meta.url)));
const publicGraph=buildGraph(records(courses,true));
assert.ok(publicGraph.get("telemetry").courses.has("cpp"));
assert.ok(publicGraph.get("telemetry").courses.has("python-robotics"));
assert.ok(publicGraph.get("ekf").before.includes("kalman"));
assert.ok(pathTo(publicGraph,"ekf").some(n=>n.id==="partial"));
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
assert.ok(joined.get("robotjac").before.includes("jacobian"));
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
assert.equal(graph.get("jacobian").sources.length,0);
assert.equal(graph.get("rrt").sources.length,0);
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
console.log("PASS: registry, prerequisite ordering, public plans, MIT outline, new subjects, alias and evidence isolation");
