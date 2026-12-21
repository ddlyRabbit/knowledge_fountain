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

// Unfamiliar lesson headings stay discoverable even in entirely new subjects.
// Never turn an incidental mention or teaching order into a required dependency.
function candidates(row){
  if(!["lesson","problems","day"].includes(row.kind))return [];
  const heading=row.heading.replace(/^(?:(?:lecture|lesson|day|exercise|chapter|week)\s*)?\d+(?:\.\d+)*[\s:.)–-]+/i,"")
    .split(/\s+·\s+MIT notebook/i)[0];
  if(row.kind==="problems" && !/^\d+\.\d+\s/.test(row.heading))return [];
  if(terms.has(normalize(heading))||row.kind==="day"&&matches(heading).size)return [];
  const parts=heading.split(/[,;]|:\s+|\s+(?:and|&)\s+/i);
  const result=parts.filter(s=>{
    const key=normalize(s);
    return (parts.length===1||key.includes(" "))&&key.length>=3&&key.length<=85&&key.split(" ").length<=9&&
      !/^(introduction|overview|review|practice|exercises|basics|getting started|lecture|summary|project|conclusion|part \d+)$/i.test(key)&&
      !terms.has(key)&&(!matches(s).size||(
        // Keep specializations such as "Centroidal dynamics", without turning
        // "PID in practice" or "Byte-order concept" into duplicate nodes.
        row.kind==="lesson"&&parts.length===1&&key.split(" ").length<=4&&
        !/^(test|read|write|aggregate|introduction|intro|using|understanding) /.test(key)&&
        [...matches(s).values()].every(term=>key.endsWith(" "+term))
      ));
  });
  if(!result.length && row.kind==="lesson" && !matches(heading).size && normalize(heading)){
    return [heading.slice(0,120)];
  }
  return result;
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
      if(!discovered.has(id))discovered.set(id,{id,name,field:"Course topics",aliases:[name],before:[]});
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

  function ensure(id){
    if(nodes.has(id))return nodes.get(id);
    const def=registry.get(id)??discovered.get(id);
    const node={...def,sources:[],courses:new Set(),after:[],related:new Map(),suggestions:new Map()};
    nodes.set(id,node);
    for(const parent of def.before)ensure(parent).after.push(id);
    return node;
  }
  for(const row of rows){
    const found=new Map([...identify(row.detail),...identify(row.heading)]);
    for(const id of headings.get(row)||[]){
      const {name}=discovered.get(id);
      if(!shortNames.has(name))found.set(id,name);
    }
    const neighbors=[...found.keys()].slice(0,12);
    for(const [id,term] of found){
      const node=ensure(id);
      node.sources.push({...row,term});
      node.courses.add(row.course);
      if(row.kind==="course")continue;
      // Bound work on long reading lists. Only direct co-mentions count.
      for(const other of neighbors){
        if(id===other)continue;
        if(!node.related.has(other))node.related.set(other,[]);
        node.related.get(other).push(row);
      }
    }
    for(const text of [row.heading,row.detail]){
      const parts=text.split(/\b(?:requires|assumes familiarity with|builds on|depends on)\s+/i);
      if(parts.length!==2)continue;
      const [left,right]=parts.map(identify);
      if(left.size!==1)continue;
      const id=left.keys().next().value;
      for(const parent of right.keys()){
        if(parent!==id&&!ensure(id).before.includes(parent)){
          ensure(parent);
          ensure(id).suggestions.set(parent,row);
        }
      }
    }
  }
  return nodes;
}

export function pathTo(nodes,id){
  const seen=new Set(), result=[];
  function visit(key){
    if(seen.has(key))return;
    seen.add(key);
    const node=nodes.get(key);
    for(const parent of node.before)visit(parent);
    result.push(node);
  }
  visit(id);
  return result;
}
