import {sitemapDates} from "./sitemap-dates.js";
import {isPrivateCourseId} from "./private-courses.mjs";
import {legalFooterCSS,legalFooterLinks} from "./privacy.js";

export const origin = "https://learn.societyofmind.co";
const brand = "Society of Mind Learn";
const provider = {"@type":"Organization", name:brand, url:origin+"/"};
export const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function listingTopics(value) {
  try {
    const topics = JSON.parse(value);
    return Array.isArray(topics) && topics.length <= 100 &&
      topics.every(tag => typeof tag === "string" && tag.length <= 250) ? topics : [];
  } catch { return []; }
}

// Only courses explicitly open to all signed-in users are discoverable
// anonymously. Individual enrollments do not grant public visibility.
export async function listings(db,concept) {
  if (!db) return [];
  const query = db.prepare(`
    SELECT id, json_extract(manifest,'$.title') AS title,
           json_extract(manifest,'$.tagline') AS description,
           json_extract(manifest,'$.topics') AS topics
    FROM private_courses c
    WHERE CASE WHEN json_valid(manifest) THEN
      json_extract(manifest,'$.status')='available' AND json_extract(manifest,'$.id')=c.id END
    AND EXISTS (SELECT 1 FROM private_course_signed_in_access WHERE course=c.id)
    ${concept ? `AND EXISTS (
      SELECT 1 FROM json_each(CASE WHEN json_valid(c.manifest) THEN c.manifest ELSE '{}' END,'$.plan.days') d,
        json_each(d.value,'$.topics') t
      WHERE t.type='text' AND t.value LIKE 'cm2|%'
        AND (instr(t.value||'|','|'||?1||'|')>0 OR instr(t.value,'|'||?1||':')>0)
    )` : ""}
    ORDER BY title`);
  const {results} = await (concept ? query.bind(concept) : query).all();
  return results.filter(r => isPrivateCourseId(r.id) &&
    typeof r.title==="string" && r.title.trim() && typeof r.description==="string" && r.description.trim())
    .map(({id,title,description,topics}) => ({title, description, topics:listingTopics(topics), path:"/courses/"+id.slice(8)+"/"}));
}

function courseInfo(c) {
  return {"@type":"Course",name:c.title,description:c.tagline || c.description,
    url:origin+c.path,provider,inLanguage:"en"};
}

export function head(path,title,description,schema) {
  const url=escape(origin+path);
  const json=JSON.stringify({"@context":"https://schema.org",...schema}).replaceAll("<","\\u003c");
  return `<title>${escape(title)} · ${brand}</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${url}">
<meta property="og:site_name" content="${brand}">
<meta property="og:type" content="website">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${origin}/c++/learn-share.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="A lesson and a notebook side by side in Society of Mind Learn">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${json}</script>`;
}

export function libraryHead(catalog, summaries) {
  const courses = [...catalog.filter(c=>c.status==="available"), ...summaries];
  const description="Study robotics with day-by-day courses, a modern C++ refresher and hands-on Python labs in NumPy, Gymnasium and PyTorch.";
  return head("/", "Robotics courses and programming labs", description, {
    "@type":"CollectionPage",url:origin+"/",name:brand,description,
    mainEntity:{"@type":"ItemList",itemListElement:courses.map((c,i)=>({
      "@type":"ListItem",position:i+1,item:courseInfo(c)
    }))}
  });
}

export function summaryPage(c, {provider="github",authProvider=provider}={}) {
  const providerName=authProvider==="google"?"Google":"GitHub";
  const id="private-"+c.path.split("/")[2];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${head(c.path,c.title,c.description,courseInfo(c))}
<link rel="stylesheet" href="/c++/learn.css"><link rel="icon" href="/c++/layers.svg">
<style>.library main.wrap{max-width:46rem;padding-block:clamp(3rem,10vw,8rem)}
.library h1{margin-top:1.6rem;font-size:clamp(2rem,5vw,3.4rem);line-height:1.12;overflow-wrap:anywhere}
.library p{font-size:1.15rem;line-height:1.6}.library .access{margin:2rem 0;padding:1.5rem;border-radius:var(--radius);background:var(--card);box-shadow:var(--raised)}
.library .access p{font-size:1rem;margin:0 0 1.25rem}.library .access a{display:inline-block;margin:0 1rem .5rem 0}
.library .access a.plan-action{color:var(--on-color);display:inline-flex}.library main a:not(.plan-action){color:var(--accent);text-decoration:underline}</style>${legalFooterCSS}</head>
<body class="library" data-auth-provider="${authProvider==="google"?"google":"github"}"><header><div class="wrap"><a class="brand" href="/">Society of Mind <span>Learn</span></a></div></header><main class="wrap"><a href="/">← All courses</a>
<h1>${escape(c.title)}</h1><p>${escape(c.description)}</p>
<section class="access"><p>Sign in with ${providerName} to see your courses. If you have access, this course will appear in your library.</p>
<a class="plan-action" rel="nofollow" href="https://api.societyofmind.co/login?return=https%3A%2F%2Flearn.societyofmind.co%2F">${authProvider==="google"?"Sign in":"Sign in with "+providerName}</a>${authProvider==="google"?'<script type="module" src="/c++/sign-in.mjs"></script>':""}
<a rel="nofollow" href="/c++/?course=${id}">Open with existing access →</a></section>
</main><footer class="wrap">${legalFooterLinks()}</footer></body></html>`;
}

function resources(course,day) {
  const links=[];
  for (const c of day.concepts) {
    if (c.slug && c.read===origin+course.path+"read/lessons/"+c.slug+".html")
      links.push({path:new URL(c.read).pathname,title:c.title});
  }
  if (course.id==="cpp") {
    const brief = day.build.match(/https:\/\/ddlyrabbit\.github\.io\/knowledge_fountain\/read\/build\/(\d\d\.html)/);
    if (brief) links.push({path:course.path+"read/build/"+brief[1],title:"Day "+day.num+" build"});
  }
  return links;
}

export function publicCourseHTML(html,course) {
  const days=course.plan.days.map(day=>{
    const links=resources(course,day).map(r=>`<a href="${escape(r.path)}">${escape(r.title)}</a>`);
    return `<li>${escape(day.theme)}${links.length?" · "+links.join(" · "):""}</li>`;
  });
  const intro=`<section><h1>${escape(course.title)}</h1><p>${escape(course.tagline)}</p>
<h2>Day-by-day course plan</h2><ol>${days.join("")}</ol><a href="/">All courses</a></section>`;
  return html.replace(/<title>[^<]*<\/title>\s*<meta name="description"[^>]*>/i,
    ()=>head(course.path,course.title,course.tagline,courseInfo(course)))
    .replace(/<main [^>]*id="view"[^>]*>/, tag=>tag+intro);
}

export function sitemap(courses,summaries,extraPaths=[],dates=sitemapDates) {
  const paths=new Set(["/","/privacy/",...extraPaths]);
  for (const course of courses) if(course.status==="available") {
    paths.add(course.path);
    for(const day of course.plan.days) for(const r of resources(course,day))paths.add(r.path);
  }
  for (const c of summaries) paths.add(c.path);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    [...paths].map(path=>"<url><loc>"+escape(origin+path)+"</loc>"+(dates[path]?"<lastmod>"+dates[path]+"</lastmod>":"")+"</url>").join("")+"</urlset>";
}

// A plain-text directory mirrors the public catalog. Never serialize a plan.
export function readingGuide(courses,summaries) {
  const clean = s=>s.replace(/\s+/g," ").replace(/[\[\]<>\\]/g,"").trim();
  const line = c=>"- ["+clean(c.title)+"]("+origin+c.path+") — "+clean(c.tagline || c.description);
  return ["# "+brand,"","> Robotics courses and programming labs curated by Abhinav Roy.",
    "","## Public courses","",...courses.filter(c=>c.status==="available").map(line),
    ...(summaries.length?["","## Course descriptions (materials require sign-in and authorization)","",...summaries.map(line)]:[]),
    "","## More","","- [Concept Mind]("+origin+"/concepts/) — Definitions, worked examples and prerequisites.","- [Public resource sitemap]("+origin+"/sitemap.xml)",
    "- [Essays by Abhinav Roy](https://societyofmind.co/)",""].join("\n");
}
