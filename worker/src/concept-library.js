import {registry,resolve} from "../../concept-graph.mjs";
import {subjects} from "../../concept-registry.mjs";
import {examples} from "./concept-examples.js";
import {escape as h,head,listings,origin} from "./discovery.js";
import {legalFooterCSS,legalFooterLinks} from "./privacy.js";

const root="/concepts/";
const entries=[...registry.values()];
const path=id=>root+id+"/";
const term=id=>'<a href="'+path(id)+'">'+h(registry.get(id).name)+'</a>';
const fieldAnchor=field=>"subject-"+subjects.indexOf(field);
const title="Concept Mind";

// These comparisons expand on topics that share one node in the course map.
const notes={
  kalman:["EKF vs UKF","An extended Kalman filter uses Jacobians to approximate a nonlinear model near the current estimate. An unscented Kalman filter pushes carefully chosen sigma points through the nonlinear model and recombines them. For a range sensor, compare the two predictions near the beacon, where the distance function bends sharply. Both approaches still summarize the state with a mean and covariance."],
  vectorisation:["Why NumPy creates an N × N result","Compare shapes from the last axis backward. NumPy treats (3,) as (1, 3) here. The column expands across three columns and the row expands down three rows. With predictions [2, 4, 6] and targets [1, 3, 5], the intended paired errors are all 1. An unexpected nine-element result is a useful clue even when the calculation raises no exception."],
  mapf:["How conflict-based search (CBS) works","A low-level search finds a path for each robot under its current constraints. The high-level search selects a set of paths, detects the earliest conflict and branches on which robot must change its behavior. Check for edge swaps too. Two robots can trade adjacent cells in a single tick without sharing a cell at either endpoint. For a swap, constrain the directed move during that tick."],
  ros:["Choosing a ROS 2 QoS profile","A live camera display can often discard stale frames. A configuration message may need to reach late subscribers. Reliability governs retransmission, durability governs retention for late subscribers, and history limits the samples kept. Match the publisher’s offered policies to the subscriber’s requested policies for each topic."],
  marl:["Centralized training and decentralized execution","A training simulator may know both robots’ positions and actions. A centralized critic uses that information to evaluate a joint decision. At deployment, each actor must work with observations it can actually obtain. Test this by disconnecting the simulator’s global state before evaluating the trained policies."]
};

export const conceptPaths=[root,...entries.map(c=>path(c.id))];
const style=`
.library .guide-wrap{max-width:56rem;padding-block:clamp(1.5rem,4vw,3.2rem);overflow-wrap:anywhere}
.library .guide-wrap a,.library .browse{color:var(--accent);font-weight:600;text-decoration:underline;text-underline-offset:4px}
.library .guide-wrap h1{margin:.6rem 0 1rem;max-width:25ch}
.guide-wrap h2{font-size:1.35rem;letter-spacing:-.03em;margin:2rem 0 .7rem}
.guide-wrap h3{font-size:.94rem;color:var(--mute);margin:1.4rem 0 .6rem}
.guide-wrap p{font-size:1.1rem;line-height:1.65;max-width:68ch;margin:.5rem 0;color:var(--ink2)}
.guide-wrap .lead{font-size:1.25rem;color:var(--ink)}
.guide-wrap .example{border-left:4px solid var(--accent);border-radius:var(--radius);padding:1.3rem;margin:1.6rem 0;background:var(--card);box-shadow:var(--shadow)}
.guide-wrap .example h2{margin:0}
.guide-wrap .crumb{display:flex;gap:.5rem;flex-wrap:wrap;font-size:.95rem}
.guide-wrap ul{padding-inline-start:1.3rem;line-height:1.9}
.guide-wrap .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));list-style:none;padding:0;gap:10px;margin:.5rem 0}
.library .tiles a{display:flex;height:100%;align-items:center;justify-content:space-between;gap:10px;border-radius:12px;border:1px solid var(--line);background:var(--card);padding:12px 15px;text-decoration:none;line-height:1.35}
.tiles a:after{content:"→"} .library .tiles a:hover{border-color:var(--accent)}
.guide-wrap input{box-sizing:border-box;width:100%;padding:.9rem 1rem;color:inherit;font:inherit;border-radius:12px;background:var(--card);border:1px solid var(--line2);margin:1.3rem 0 .5rem}
.guide-wrap [hidden]{display:none!important}
.guide-wrap .subjects{display:flex;gap:8px;flex-wrap:wrap;margin-top:1rem}
.library .subjects a{border-radius:8px;padding:7px 12px;background:var(--accent-soft);text-decoration:none;font-size:.94rem}
.guide-wrap section{scroll-margin-top:1rem}
.guide-wrap footer{border-top:1px solid var(--line);margin-top:2.5rem}
@media(max-width:530px){.library header .wrap{gap:5px;flex-wrap:wrap}.library .guide-wrap h1{font-size:2rem}.guide-wrap .lead{font-size:1.12rem}.guide-wrap p{font-size:1rem}}
`;

function page(meta,body){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">${meta}
<link rel="stylesheet" href="/c++/learn.css"><link rel="icon" href="/c++/layers.svg"><style>${style}</style>${legalFooterCSS}</head>
<body class="library"><header><div class="wrap"><a class="brand" href="/">Society of Mind <span>Learn</span></a>
<a class="browse" href="/">Courses</a></div></header><main class="wrap guide-wrap">${body}
<footer><a href="${root}">All concepts</a> · <a href="/">Course library</a> · <a href="https://societyofmind.co/">Essays</a>${legalFooterLinks()}</footer></main></body></html>`;
}

export const filterScript=`
const search=document.getElementById("filter");
const sections=document.querySelectorAll("[data-group]");
const nav=document.querySelector(".subjects");
function update(){
  const words=search.value.toLowerCase().trim().split(/\\s+/);
  let total=0;
  for(const group of sections){
    let count=0;
    for(const item of group.querySelectorAll("li")){
      item.hidden=!words.every(word=>item.dataset.terms.includes(word));
      if(!item.hidden)count++;
    }
    for(const topic of group.querySelectorAll("div"))topic.hidden=!topic.querySelector("li:not([hidden])");
    group.hidden=!count;
    nav.querySelector('a[href="#'+group.id+'"]').hidden=!count;
    total+=count;
  }
  document.querySelector("[role=status]").textContent=total===0?"No matching concepts. Try a different keyword.":total+(total===1?" concept":" concepts");
}
search.hidden=false;
search.addEventListener("input",update);
update();`;

function directory(){
  const description="Explore robotics, programming and machine learning through worked examples, prerequisites and links to the courses that teach each concept.";
  const meta=head(root,"Concept Mind · Robotics concept library",description,{
    "@type":"DefinedTermSet",name:title,url:origin+root,description,
    hasDefinedTerm:entries.map(c=>({"@type":"DefinedTerm",name:c.name,url:origin+path(c.id)}))
  });
  const groups=subjects.map(field=>{
    const items=entries.filter(c=>c.field===field);
    const topics=[...new Set(items.map(c=>c.topic))];
    return `<section id="${fieldAnchor(field)}" data-group><h2>${h(field)}</h2>${topics.map(topic=>
      `<div><h3>${h(topic)}</h3><ul class="tiles">${items.filter(c=>c.topic===topic).map(c=>
        `<li data-terms="${h([field,topic,...c.aliases,notes[c.id]?.[0]].join(" ").toLowerCase())}">${term(c.id)}</li>`).join("")}</ul></div>`
    ).join("")}</section>`;
  });
  return page(meta,`<h1>Concept Mind</h1><p class="lead">${description}</p>
    <input hidden type="search" id="filter" aria-label="Find a concept" placeholder="Try NumPy, Kalman filters or ROS 2">
    <span role="status">${entries.length} concepts</span><nav class="subjects" aria-label="Subjects">
    ${subjects.map(field=>`<a href="#${fieldAnchor(field)}">${h(field)}</a>`).join("")}</nav>
    ${groups.join("")}<script defer src="/concepts/filter.js"></script>`);
}

function section(label,ids){
  if(!ids.length)return "";
  return `<section><h2>${label}</h2><ul class="tiles">${ids.map(id=>"<li>"+term(id)+"</li>").join("")}</ul></section>`;
}

function courseLinks(courses,privateListings,id){
  const links=[];
  for(const course of courses){
    if(course.status!=="available")continue;
    for(const day of course.plan.days){
      const tag=day.topics.find(t=>t.startsWith("cm2|") && t.split("|").slice(2).some(x=>resolve(x.split(":")[0])===id));
      if(!tag)continue;
      const href=course.path+"?item="+encodeURIComponent(tag.split("|")[1])+"&mind=1#/day/"+day.num;
      links.push(`<li><a href="${h(href)}">${h(course.title)} · Day ${day.num}</a> — ${h(day.theme)}</li>`);
    }
  }
  for(const c of privateListings)links.push(`<li><a href="${h(c.path)}">${h(c.title)}</a> — Sign-in and course access required</li>`);
  return links.length?"<section><h2>Where to study this</h2><ul>"+links.join("")+"</ul></section>":"";
}

function detail(c,courses,summaries){
  const meta=head(path(c.id),notes[c.id]?.[0]||c.name,c.definition,{
    "@type":"DefinedTerm",name:c.name,description:c.definition,url:origin+path(c.id),
    inDefinedTermSet:origin+root,alternateName:c.aliases.slice(1)
  });
  const next=entries.filter(n=>n.requires.includes(c.id)).map(n=>n.id);
  const related=[...new Set([...c.links,...c.partOf,...entries.filter(n=>n.links.includes(c.id)||n.partOf.includes(c.id)).map(n=>n.id)])]
    .filter(id=>!next.includes(id)&&!c.requires.includes(id));
  const note=notes[c.id];
  return page(meta,`<nav class="crumb" aria-label="Breadcrumb"><a href="${root}">Concept Mind</a> /
    <a href="${root}#${fieldAnchor(c.field)}">${h(c.field)}</a> / ${h(c.topic)}</nav>
    <article><h1>${h(c.name)}</h1><p class="lead">${h(c.definition)}</p>
    ${c.covers.length?"<p>"+c.covers.map(h).join(" · ")+"</p>":""}
    <section class="example"><h2>Worked example</h2><p>${h(examples[c.id])}</p></section>
    ${note?"<h2>"+h(note[0])+"</h2><p>"+h(note[1])+"</p>":""}
    ${section("Prerequisites",c.requires)}
    ${courseLinks(courses,summaries,c.id)}
    ${section("What builds on this",next)}
    ${section("Related concepts",related)}</article>`);
}

export async function conceptPage(p,courses,db){
  if(p===root)return directory();
  const id=/^\/concepts\/([a-z0-9-]+)\/$/.exec(p)?.[1];
  if(!registry.has(id))return null;
  const summaries=await listings(db,id).catch(()=>[]);
  return detail(registry.get(id),courses,summaries);
}
