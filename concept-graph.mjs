import {fields} from "./concept-registry.mjs";

// Preserve significant punctuation in C++, A*, RRT*, SE(3) and std:: names.
export const normalize = text => text.normalize("NFKC").toLowerCase()
  .replace(/&amp;/g,"&").replace(/[’']s\b/g,"")
  .replace(/[^\p{L}\p{N}+*]+/gu," ").trim();
const registry = new Map(), terms = new Map();
for(const [field,entries] of Object.entries(fields)){
  for(const [id,name,synonyms="",before=""] of entries){
    const aliases = [name,...synonyms.split("|").filter(Boolean)];
    registry.set(id,{id,name,field,aliases,before:before.split(" ").filter(Boolean)});
    for(const alias of aliases){
      const key = normalize(alias);
      if(!terms.has(key))terms.set(key,new Set());
      terms.get(key).add(id);
    }
  }
}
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
  for(const row of rows){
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
  for(const row of rows){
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
      if(!nodes.has(id)){
        const def=registry.get(id)??discovered.get(id);
        nodes.set(id,{...def,sources:[],courses:new Set(),after:[],related:new Map(),suggestions:new Map()});
      }
      const node=nodes.get(id);
      node.sources.push({...row,term});
      node.courses.add(row.course);
    }
    // Read and Watch for one lesson are one piece of evidence, not two.
    if(row.kind!=="Day"&&found.size<=10){
      const ids=[...found.keys()].sort();
      for(const [i,id] of ids.entries())for(const other of ids.slice(i+1)){
        const key=id+"|"+other;
        if(!pairs.has(key))pairs.set(key,{id,other,items:new Set()});
        pairs.get(key).items.add(JSON.stringify([row.course,row.day,row.item]));
      }
    }
    for(const text of [row.heading,row.detail]){
      const parts=text.split(/\b(?:requires|assumes familiarity with|builds on|depends on)\s+/i);
      if(parts.length!==2)continue;
      const [left,right]=parts.map(identify);
      if(left.size!==1)continue;
      const node=nodes.get(left.keys().next().value);
      for(const parent of right.keys())if(node&&parent!==node.id)node.suggestions.set(parent,row);
    }
  }
  for(const node of nodes.values()){
    node.before=node.before.filter(id=>nodes.has(id));
    for(const parent of node.before)nodes.get(parent).after.push(node.id);
    for(const id of node.suggestions.keys())if(!nodes.has(id)||node.before.includes(id))node.suggestions.delete(id);
  }
  for(const {id,other,items} of pairs.values()){
    if(items.size>=2)nodes.get(id).related.set(other,items.size);
  }
  return nodes;
}

// Academic associations are undirected. Teaching order never implies a dependency.
const families=[
  "vector-storage containers","simulation mobile","ray grid","timers simulation","mobile kinematics","telemetry byte","ownership views","types erasure","types poly",
  "exceptions error","strings containers","qos dds exec","vio sensors","variance uncertainty","planning path",
  "velocity kinematics","manipulation kinematics","force position","control force",
  "vectors matrices linear","linear rank product","derivative partial","gradient optimization","rotmat quaternion transform",
  "frames kinematics","frames grid","simulation kinematics","kinematics trajectory","planning graph","planning tracking",
  "planning collision","planning grid","rrt sampling","shortest dijkstra astar bfs","path pursuit","dynamics control",
  "pick grasp","manipulation pick","manipulation control","points depth","vision camera","vision pose","vision detection",
  "segmentation detection","cloning imitation","learning rl","learning supervised","learning networks","meta few",
  "sensors estimation","sensors uncertainty","sensors telemetry","telemetry replay","telemetry csv","telemetry aggregation",
  "uncertainty covariance","uncertainty kalman","kalman ekf ukf","estimation vio","feedback pid","ros dds qos exec",
  "compilation cmake","debug gdb asan","testing debug","testing validation","csv validation","dict hash",
  "functions lambda","functions templates","pointers ownership","class objects","class poly","allocation ownership",
  "raii ownership","raii exceptions","move forwarding","containers arrays iterator","containers hash","iterator ranges",
  "templates generic","templates concepts","constexpr compiletime","atomic spsc","thread memory","thread locks","thread races",
  "thread rtos","races ub","timing measurement","timing rtos","spsc queue","timing simulation","pid simulation",
  "algorithms complexity","algorithms graph","algorithms iterator","functions aggregation","testing cmake"
];
export function connections(nodes){
  const edges=new Map();
  function add(a,b,type){
    if(!nodes.has(a)||!nodes.has(b)||a===b)return;
    const key=[a,b].sort().join("|");
    if(!edges.has(key))edges.set(key,{source:a,target:b,type});
  }
  for(const n of nodes.values())for(const id of n.before)add(id,n.id,"requires");
  for(const group of families){
    const [first,...others]=group.split(" ");
    for(const id of others)add(first,id,"related");
  }
  for(const n of nodes.values()){
    for(const id of n.suggestions.keys())add(id,n.id,"suggested");
    for(const id of n.related.keys())add(n.id,id,"inferred");
  }
  return [...edges.values()];
}


// Emit identifiers' canonical names only. Raw chapter or PDF text stays local.
export function sectionTerms(lines){
  const names=new Set();
  for(const line of lines){
    for(const id of matches(line).keys())names.add(registry.get(id).name);
  }
  return [...names].slice(0,24);
}
