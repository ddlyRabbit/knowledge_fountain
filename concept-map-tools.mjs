// Authoring tools for course concept maps. Node only: used by the publish
// scripts, the MIT generator, the private-course packager and the review
// script. The app itself only reads the cm2 tags these functions write.
// See CONCEPTS.md.
import {buildGraph,connections,registry,resolve,ROLES} from "./concept-graph.mjs";
import {concepts,topics,moved} from "./concept-registry.mjs";
import {records} from "./study.mjs";

const MAPPABLE = new Set(["Reading","Video","Book","Project","Exercise","Notebook"]);
const MAX_CONCEPTS = 6;

// The lesson items a map must cover, in course order: [{item, day, kind, title}].
export function mapItems(course){
  const bare=structuredClone(course);
  for(const day of bare.plan.days)day.topics=(day.topics||[]).filter(t=>!/^cm[12]\|/.test(t));
  const seen=new Map();
  for(const row of records([bare],true)){
    if(!MAPPABLE.has(row.kind)||seen.has(row.item))continue;
    seen.set(row.item,{item:row.item,day:row.day,dayLabel:row.dayLabel,kind:row.kind,title:row.heading||row.title});
  }
  return [...seen.values()];
}

// "-" marks an item reviewed as having no concept, such as a placeholder
// ("No Build today") or project logistics. It adds nothing to the map.
export const NONE="-";
export function parseEntry(text){
  if(String(text).trim()===NONE)return [];
  return String(text).trim().split(/\s+/).filter(Boolean).map(entry=>{
    const [id,role,...rest]=entry.split(":");
    return {id,role,ok:!rest.length};
  });
}

// Every problem with a map, as readable messages. An empty list means the
// map is complete and every ID is on the shared concept list.
export function checkMap(course,map){
  const errors=[];
  if(map?.version!==1)errors.push("Map version must be 1");
  if(map?.course!==course.id)errors.push("Map is for "+JSON.stringify(map?.course)+", not "+course.id);
  const items=new Map(mapItems(course).map(x=>[x.item,x]));
  const entries=map?.items&&typeof map.items==="object"?Object.entries(map.items):[];
  for(const [item,text] of entries){
    if(!items.has(item)){errors.push("Not an item of "+course.id+": "+item);continue}
    const parsed=parseEntry(text);
    if(!parsed.length&&String(text).trim()!==NONE)errors.push(item+": no concepts (write \"-\" if it has none)");
    if(parsed.length>MAX_CONCEPTS)errors.push(item+": more than "+MAX_CONCEPTS+" concepts");
    const ids=new Set();
    for(const {id,role,ok} of parsed){
      if(!ok||(role!==undefined&&!ROLES[role]))errors.push(item+": bad role in "+JSON.stringify(id+":"+role));
      if(!registry.has(id))errors.push(item+": "+(resolve(id)?id+" was replaced by "+resolve(id):"unknown concept "+id));
      if(ids.has(id))errors.push(item+": "+id+" listed twice");
      ids.add(id);
    }
  }
  for(const item of items.keys())if(!map?.items?.[item])errors.push("Unmapped item: "+item+" ("+items.get(item).title+")");
  return errors;
}

// A copy of the course whose days carry the map as cm2 tags. Throws on any
// error, so an incomplete map can never be published.
export function applyMap(course,map){
  const errors=checkMap(course,map);
  if(errors.length)throw Error("Concept map for "+course.id+" is not ready:\n  "+errors.join("\n  "));
  const result=structuredClone(course);
  const byDay=new Map(mapItems(result).map(x=>[x.item,x.day]));
  for(const day of result.plan.days){
    day.topics=(day.topics||[]).filter(t=>!/^cm[12]\|/.test(t));
  }
  for(const [item,text] of Object.entries(map.items)){
    if(!parseEntry(text).length)continue;
    const day=result.plan.days.find(d=>d.num===byDay.get(item));
    const tag=["cm2",item,...parseEntry(text).map(({id,role})=>role?id+":"+role:id)].join("|");
    if(day.topics.length>=300)throw Error("Too many concept tags on "+day.label);
    day.topics.push(tag);
  }
  return result;
}

// A first draft for a new course: keyword matches against the shared list,
// plus phrases that look like concepts the list lacks. Always review it.
export function draftMap(course){
  const bare=structuredClone(course);
  for(const day of bare.plan.days)day.topics=(day.topics||[]).filter(t=>!/^cm[12]\|/.test(t));
  const graph=buildGraph(records([bare],true));
  const items={},proposals=new Map();
  const placeholder=new Set();
  for(const {item,title} of mapItems(bare)){
    items[item]=[];
    if(/^no (new )?(build|assignment|homework)\b/i.test(title))placeholder.add(item);
  }
  for(const node of graph.values())for(const source of node.sources){
    if(!(source.item in items))continue;
    if(registry.has(node.id)){if(!items[source.item].includes(node.id))items[source.item].push(node.id)}
    else proposals.set(node.name,[...(proposals.get(node.name)||[]),source.item]);
  }
  return {
    map:{version:1,course:course.id,items:Object.fromEntries(Object.entries(items).map(([k,v])=>[k,placeholder.has(k)?NONE:v.slice(0,MAX_CONCEPTS).join(" ")]))},
    proposals:[...proposals].map(([name,where])=>({name,items:[...new Set(where)]})),
  };
}

// A Markdown review sheet: what the course teaches, how it connects to the
// other courses and what still needs a decision.
export function reviewSheet(course,others=[],map=null){
  const reviewedNone=new Set(Object.entries(map?.items||{}).filter(([,v])=>String(v).trim()===NONE).map(([k])=>k));
  const lines=[], items=mapItems(course);
  const rows=records([course],true);
  const graph=buildGraph(rows), edges=connections(graph);
  const all=buildGraph(records([course,...others],true));
  lines.push("# Concept map review: "+course.title,"");
  const unmapped=items.filter(x=>!rows.some(r=>r.item===x.item&&r.concepts)&&!reviewedNone.has(x.item));
  lines.push(graph.size+" concepts · "+edges.length+" links · "+items.length+" items · "+unmapped.length+" unmapped","");
  if(unmapped.length){
    lines.push("## Unmapped items","");
    for(const x of unmapped)lines.push("- `"+x.item+"` "+x.title);
    lines.push("");
  }
  const degree=new Map();
  for(const e of edges)for(const id of [e.source,e.target])degree.set(id,(degree.get(id)||0)+1);
  const isolated=[...graph.keys()].filter(id=>!degree.get(id));
  if(isolated.length)lines.push("## Not linked to any other concept in this course","",...isolated.map(id=>"- "+graph.get(id).name),"");
  lines.push("## Concepts by day","");
  let day;
  for(const x of items){
    if(x.dayLabel!==day){day=x.dayLabel;lines.push("","### "+day)}
    const row=rows.find(r=>r.item===x.item&&r.concepts);
    const names=(row?.concepts||[]).map(([id,role])=>(registry.get(resolve(id))?.name||"⚠ "+id)+" ("+ROLES[role].toLowerCase()+")");
    lines.push("- "+x.kind+": "+x.title.slice(0,110)+" → "+(names.join(", ")||(reviewedNone.has(x.item)?"no concept":"⚠ unmapped")));
  }
  lines.push("","## Bridges to other courses","");
  let bridges=0;
  for(const node of all.values()){
    if(!node.courses.has(course.id)||node.courses.size<2)continue;
    const elsewhere=[...node.courses].filter(c=>c!==course.id).map(c=>{
      const first=node.sources.find(s=>s.course===c);
      return (others.find(o=>o.id===c)?.title||c)+" · "+first.dayLabel;
    });
    lines.push("- "+node.name+" — also in "+elsewhere.join("; "));
    bridges++;
  }
  if(!bridges)lines.push("None yet.");
  const used=new Set([...graph.keys()]);
  const spare=concepts.filter(([id])=>!used.has(id)).length;
  lines.push("","Shared concept list: "+concepts.length+" concepts, "+spare+" not used by this course.");
  return lines.join("\n")+"\n";
}

// The shared list itself: unique IDs, known topics, definitions, no
// prerequisite cycles and no links to concepts that don't exist.
export function checkRegistry(){
  const errors = [], ids = new Map(concepts.map(c => [c[0], c]));
  if (ids.size !== concepts.length) errors.push("Duplicate concept IDs");
  for (const [id, name, topic, definition, , requires = "", partOf = "", related = ""] of concepts) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) errors.push(id + ": IDs are lowercase words joined by hyphens");
    if (!topics[topic]) errors.push(id + ": unknown topic " + topic);
    if (!name || !definition || definition.length > 200) errors.push(id + ": needs a name and a definition of at most 200 characters");
    for (const other of [requires, partOf, related].join(" ").split(" ").filter(Boolean))
      if (!ids.has(other)) errors.push(id + ": links to unknown concept " + other);
  }
  for (const [from, to] of Object.entries(moved)) {
    if (ids.has(from)) errors.push("Moved ID is still listed: " + from);
    if (!ids.has(to)) errors.push("Moved ID points nowhere: " + from + " → " + to);
  }
  for (const relation of [5, 6]) {
    const state = new Map();
    const visit = (id, trail) => {
      if (state.get(id) === 2) return;
      if (state.get(id) === 1) { errors.push("Cycle: " + [...trail, id].join(" → ")); return; }
      state.set(id, 1);
      for (const parent of (ids.get(id)?.[relation] || "").split(" ").filter(Boolean)) visit(parent, [...trail, id]);
      state.set(id, 2);
    };
    for (const id of ids.keys()) visit(id, []);
  }
  return errors;
}


// A D1 statement that writes a private course's map into its live manifest
// without touching anything else. It changes 0 rows unless the live course
// still has the same days in the same order.
export function mapUpdateSQL(course,map){
  const bare=structuredClone(course);
  for(const day of bare.plan.days)day.topics=(day.topics||[]).filter(t=>!/^cm[12]\|/.test(t));
  const days=applyMap(bare,map).plan.days;
  const q=x=>"'"+String(x).replaceAll("'","''")+"'";
  const tags=days.flatMap(d=>d.topics).filter(t=>t.startsWith("cm2|")).length;
  return ["-- Concept map for "+course.id+": "+days.length+" days, "+tags+" concept tags. Changes only each day's topics.",
    "UPDATE private_courses SET manifest = json_set(manifest,",
    days.map((d,i)=>"  "+q("$.plan.days["+i+"].topics")+", json("+q(JSON.stringify(d.topics))+")").join(",\n"),
    ")",
    "WHERE id = "+q(course.id),
    "  AND json_array_length(manifest, '$.plan.days') = "+days.length,
    days.map((d,i)=>"  AND json_extract(manifest, "+q("$.plan.days["+i+"].n")+") = "+q(d.n)).join("\n")+";",
    "-- Expect "+tags+" for this course; 0 means its days changed and nothing was written.",
    "SELECT id, (SELECT COUNT(*) FROM json_each(manifest, '$.plan.days') d, json_each(d.value, '$.topics') t"+
      " WHERE t.value LIKE 'cm2|%') AS concept_tags FROM private_courses WHERE id = "+q(course.id)+";",
    ""].join("\n");
}
