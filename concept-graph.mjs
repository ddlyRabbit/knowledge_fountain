import {concepts,topics,moved} from "./concept-registry.mjs";

// Preserve significant punctuation in C++, A*, RRT*, SE(3) and std:: names.
export const normalize = text => text.normalize("NFKC").toLowerCase()
  .replace(/&amp;/g,"&").replace(/[’']s\b/g,"")
  .replace(/[^\p{L}\p{N}+*]+/gu," ").trim();
const ids=text=>(text||"").split(" ").filter(Boolean);
export const registry = new Map();
const terms = new Map();
for(const [id,name,topic,definition,synonyms="",requires="",partOf="",related="",includes=""] of concepts){
  const [topicName,field]=topics[topic];
  const covers=includes.split("|").filter(Boolean);
  const aliases = [...new Set([name,...synonyms.split("|").filter(Boolean),...covers])];
  registry.set(id,{id,name,field,topic:topicName,definition,aliases,covers,
    requires:ids(requires),partOf:ids(partOf),links:ids(related)});
  for(const alias of aliases){
    const key = normalize(alias);
    if(!terms.has(key))terms.set(key,new Set());
    terms.get(key).add(id);
  }
}
export const resolve = id => registry.has(id)?id:registry.has(moved[id])?moved[id]:null;
// A course map assigns each lesson item concepts and a role. Defaults follow
// the kind of resource: a reading or video introduces, a book chapter deepens,
// a project or exercise practises.
export const ROLES = {i:"Introduces",u:"Uses",d:"Deepens",p:"Practises"};
export const defaultRole = kind => ({Reading:"i",Video:"i",lesson:"i",Book:"d"})[kind]||"p";
const longest = Math.max(...[...terms.keys()].map(s=>s.split(" ").length));
function matches(text,vocabulary=terms,limit=longest){
  const words = normalize(text).split(" "), result=new Map();
  for(let i=0;i<words.length;i++){
    for(let n=Math.min(limit,words.length-i);n>0;n--){
      const phrase=words.slice(i,i+n).join(" ");
      const ids=vocabulary.get(phrase);
      if(!ids)continue;
      for(const id of ids)result.set(id,phrase);
      i+=n-1;
      break;
    }
  }
  return result;
}

// A chapter or administrative label may locate a reading, never name a node.
// Only recognize unregistered terminology in substantive technical phrases.
const container=/\b(?:ch(?:apter)?s?|lectures?|days?|weeks?|parts?|modules?|units?|sections?|lessons?|exercises?|assignments?|lab|tutorial|quiz|workshop|appendix|notebook|syllabus|schedule|resources?|overview|intro(?:duction)?|review|summary|practice|conclusion|topics?|course|recap|homework|solutions?|slides?|notes?|videos?|readings?|problem set|midterm|exam|project|wrap up)\b/i;
const technical=/\b(?:dynamics|kinematics|locomotion|learning|perception|control|controllers?|planning|filtering|filters?|estimation|inference|algorithms?|methods?|models?|transforms?|networks?|systems?|processes|theory|optimization|optimisation|operators?|spaces?|search|decomposition|regression|classification|equations?|geometry|sampling|representations?|stability|mechanics|constraints?|gradients?|probability|programming|mapping|design|sensing|odometry|navigation|simulation|matrices|vectors?|adaptation|reasoning|regularization|tracking|calibration|interpolation|distributions?|vision|segmentation|manipulation|grasping|reconstruction|localization|alignment|trees?|pathfinding|detection|clustering|exploration|rendering|architecture|recognition|propagation|perceptrons?|scheduling|concurrency|synchronization)$/i;
function candidates(row){
  if(!["Reading","Video","Exercise","Notebook","lesson"].includes(row.kind))return [];
  if(row.kind==="Exercise"&&/^\d+\s/.test(row.heading))return [];
  const phrases=new Set();
  for(const text of [row.heading,row.detail]){
    // Do not promote a book title, even after stripping its number.
    if(/^(?:ch(?:apter)?s?\.?\s+|§)/i.test(text.trim()))continue;
    for(const part of text.split(/[,;|]|:\s+|\s+(?:and|&)\s+/i)){
      const name=part.trim().replace(/^\d+(?:\.\d+)*[.)]?\s+/,"");
      const key=normalize(name);
      if(!key||terms.has(key)||/^[A-Z]{2,} architecture$/.test(name)||container.test(key)||name.length>75||key.split(" ").length>7)continue;
      if(/^(?:same|design|test|read|write|implement|create|build|learn|watch|understand|use|how|what|why|from|an|a|the|using|apply|derive|explain|basic|advanced|introduction to)\b/.test(key))continue;
      if(/^[A-Z]{3,8}$/.test(name)||/^([\p{L} -]+) \([A-Z]{2,8}\)$/u.test(name)||
        (key.includes(" ")&&technical.test(key)&&!/[?!<>]/.test(name)))phrases.add(name);
    }
  }
  return phrases;
}

export function buildGraph(rows){
  const nodes=new Map(), discovered=new Map(), headings=new Map(), acronyms=new Map();
  // Learn a vocabulary from this authorized snapshot only. A second pass
  // finds the same phrase in other courses regardless of publication order.
  // Rows of a mapped course carry reviewed concepts and never invent topics.
  for(const row of rows){
    if(row.mapped)continue;
    for(const title of candidates(row)){
      let name=title.trim(), short;
      const expansion=name.match(/^(.+?)\s+\(([A-Z]{2,8})\)$/);
      if(expansion&&normalize(expansion[1]).split(" ").map(w=>w[0]).join("")===expansion[2].toLowerCase()){
        name=expansion[1];
        short=expansion[2];
      }
      const key=normalize(name);
      if(!key||terms.has(key))continue;
      const id="topic:"+key;
      if(!discovered.has(id))discovered.set(id,{id,name,field:"Other",aliases:[name],before:[]});
      if(!headings.has(row))headings.set(row,[]);
      headings.get(row).push(id);
      if(short&&!terms.has(normalize(short))){
        if(!acronyms.has(short))acronyms.set(short,new Set());
        acronyms.get(short).add(id);
      }
    }
  }
  const local=new Map();
  for(const [id,entry] of discovered){
    const key=normalize(entry.name);
    if(key.includes(" ")&&key.split(" ").length<=6)local.set(key,[id]);
  }
  const shortNames=new Map();
  for(const [short,ids] of acronyms){
    if(ids.size!==1)continue;
    const id=ids.values().next().value;
    discovered.get(id).aliases.push(short);
    shortNames.set(short,id);
  }
  function identify(text){
    const found=new Map([...matches(text),...matches(text,local,6)]);
    for(const short of text.match(/\b[A-Z]{2,8}\b/g)||[]){
      if(shortNames.has(short))found.set(shortNames.get(short),short);
    }
    return found;
  }

  const pairs=new Map(),dayTerms=new Map();
  function add(id,row,term,role){
    if(!nodes.has(id)){
      const def=registry.get(id)??discovered.get(id);
      nodes.set(id,{...def,sources:[],courses:new Set(),before:[],after:[],broader:[],narrower:[],related:new Map()});
    }
    const node=nodes.get(id);
    node.sources.push({...row,term,role});
    node.courses.add(row.course);
  }
  for(const row of rows){
    if(row.concepts){
      for(const [id,role] of row.concepts){
        const known=resolve(id);
        if(known&&!nodes.get(known)?.sources.some(s=>s.course===row.course&&s.item===row.item&&s.kind===row.kind&&s.title===row.title))add(known,row,"",role);
      }
      continue;
    }
    // In a mapped course every lesson item was reviewed; an item without
    // concepts has none. Only its quizzes are matched against the list.
    if(row.mapped){
      if(row.kind==="Quiz")for(const [id,term] of matches(row.heading+" | "+row.detail))add(id,row,term,defaultRole(row.kind));
      continue;
    }
    const found=new Map([...identify(row.detail),...identify(row.heading)]);
    for(const id of headings.get(row)||[]){
      const {name}=discovered.get(id);
      if(!shortNames.has(name))found.set(id,name);
    }
    const location=row.course+"/"+row.day;
    if(!dayTerms.has(location))dayTerms.set(location,new Set());
    // Day metadata is a fallback link to the day when an individual resource
    // doesn't carry the terminology. It is never evidence of co-occurrence.
    if(row.kind==="Day")for(const id of dayTerms.get(location))found.delete(id);
    for(const [id,term] of found){
      dayTerms.get(location).add(id);
      add(id,row,term,defaultRole(row.kind));
    }
    // Read and Watch for one lesson are one piece of evidence, not two.
    // Only unmapped courses use this: a reviewed map links through the list.
    if(row.kind!=="Day"&&found.size<=10){
      const ids=[...found.keys()].sort();
      for(const [i,id] of ids.entries())for(const other of ids.slice(i+1)){
        const key=id+"|"+other;
        if(!pairs.has(key))pairs.set(key,{id,other,items:new Set()});
        pairs.get(key).items.add(JSON.stringify([row.course,row.day,row.item]));
      }
    }
  }
  // Link each concept to its nearest concepts on the map. A prerequisite
  // that no selected course teaches is skipped over, so A → (B) → C still
  // shows A → C instead of leaving C unconnected.
  function nearest(id,relation){
    const found=new Set(),seen=new Set([id]);
    let frontier=[...(registry.get(id)?.[relation]||[])];
    while(frontier.length){
      const next=[];
      for(const parent of frontier){
        if(seen.has(parent))continue;
        seen.add(parent);
        if(nodes.has(parent))found.add(parent);
        else next.push(...(registry.get(parent)?.[relation]||[]));
      }
      frontier=next;
    }
    return [...found];
  }
  for(const node of nodes.values()){
    node.before=nearest(node.id,"requires");
    node.broader=nearest(node.id,"partOf").filter(id=>!node.before.includes(id));
    node.links=(node.links||[]).filter(id=>nodes.has(id));
  }
  for(const node of nodes.values())for(const other of node.links)
    if(!nodes.get(other).links.includes(node.id))nodes.get(other).links.push(node.id);
  for(const node of nodes.values()){
    for(const parent of node.before)nodes.get(parent).after.push(node.id);
    for(const parent of node.broader)nodes.get(parent).narrower.push(node.id);
  }
  for(const {id,other,items} of pairs.values()){
    if(items.size>=2)nodes.get(id).related.set(other,items.size);
  }
  return nodes;
}

export function connections(nodes){
  const edges=new Map();
  function add(a,b,type){
    if(!nodes.has(a)||!nodes.has(b)||a===b)return;
    const key=[a,b].sort().join("|");
    if(!edges.has(key))edges.set(key,{source:a,target:b,type});
  }
  for(const n of nodes.values())for(const id of n.before)add(id,n.id,"requires");
  for(const n of nodes.values())for(const id of n.broader)add(n.id,id,"part");
  for(const n of nodes.values())for(const id of n.links)add(n.id,id,"related");
  for(const n of nodes.values())for(const id of n.related.keys())add(n.id,id,"inferred");
  return [...edges.values()];
}

// Every concept that must come before this one on the map, nearest first.
export function prerequisites(nodes,id){
  const order=[],seen=new Set([id]);
  let frontier=nodes.get(id)?.before||[];
  while(frontier.length){
    const next=[];
    for(const parent of frontier){
      if(seen.has(parent))continue;
      seen.add(parent);
      order.push(parent);
      next.push(...nodes.get(parent).before);
    }
    frontier=next;
  }
  return order;
}


// Emit identifiers' canonical names only. Raw chapter or PDF text stays local.
export function sectionTerms(lines){
  const names=new Set();
  for(const line of lines){
    for(const id of matches(line).keys())names.add(registry.get(id).name);
  }
  return [...names].slice(0,24);
}
