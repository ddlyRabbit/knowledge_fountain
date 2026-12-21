#!/usr/bin/env node
// Authoring only. Builds the public exercise pages for the private Robotic
// Manipulation course and, optionally, its private course manifest.
//
//   npm install --prefix /tmp/mj mathjax-full@3.2.2
//   node manipulation/tools/build-course.mjs --mathjax /tmp/mj/node_modules/mathjax-full \
//     [--cache /tmp/mit-html] [--manifest /private/out/manifest.json]
//
// Exercise text, figures and notebooks come unchanged from Russ Tedrake's
// "Robotic Manipulation" (https://manipulation.csail.mit.edu). Equations are
// converted from TeX to MathML so the pages need no script. The manifest is
// private course data: write it outside the repository.
import { createRequire } from "node:module";
import { mkdir, readFile, readdir, writeFile, rm, access } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { applyMap } from "../../concept-map-tools.mjs";
import { join, resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "manipulation/exercises");
const BOOK = "https://manipulation.csail.mit.edu/";
const PAGES = "https://ddlyrabbit.github.io/knowledge_fountain/manipulation/exercises/";
// MIT's notebook repository, pinned so every learner copies the same starter code.
export const NOTEBOOK_REF = "2710e1665cb1babac72532eabd5fddfd93383875";
export const COURSE_ID = "private-manipulation";

export const CHAPTERS = [
  ["intro", 1, "Introduction"], ["robot", 2, "Let's get you a robot"], ["pick", 3, "Basic Pick and Place"],
  ["pose", 4, "Geometric Pose Estimation"], ["clutter", 5, "Bin Picking"], ["trajectories", 6, "Motion Planning"],
  ["mobile", 7, "Mobile Manipulation"], ["force", 8, "Manipulator Control"],
  ["segmentation", 9, "Object Detection and Segmentation"], ["deep_perception", 10, "Deep Perception for Manipulation"],
  ["rl", 11, "Reinforcement Learning"], ["tactile", 12, "Soft Robots and Tactile Sensing"],
];

// MIT 6.4210/6.4212 Fall 2023: lecture titles and readings from the course
// schedule, videos from the course playlist. Readings point at the matching
// section of the live notes (by heading), since section numbers have moved.
const PLAYLIST = "PLkx8KyIQkMfWr191lqbN8WfV08j-ui8WX";
export const LECTURES = [
  ["v04rn86Dehg", "Anatomy of a manipulation system", { ch: "intro" }, [["Drake blog post: model-based design in the age of robotics and machine learning", "https://medium.com/toyotaresearch/drake-model-based-design-in-the-age-of-robotics-and-machine-learning-59938c985515"]]],
  ["q896_lTh8eA", "Let's get you a robot", { ch: "robot" }],
  ["0-34RZJxyww", "Basic pick and place: kinematics and trajectories", { ch: "pick" }],
  ["1mkzXp9_QYY", "Basic pick and place: Differential kinematics", { ch: "pick", heading: "Differential kinematics (Jacobians)" }],
  ["YaQrC_Zm8qg", "Basic pick and place: Differential kinematics via optimization", { ch: "pick", heading: "Differential inverse kinematics with constraints" }],
  ["1a3KhOq1938", "Geometric perception: Cameras, point clouds, and registration", { ch: "pose" }],
  ["Cs49WVNqEdk", "Geometric perception: Partial views and outliers", { ch: "pose", heading: "Dealing with partial views and outliers" }],
  ["G8Iwe1XRQQM", "Simulation basics and generating cluttered scenes", { ch: "clutter" }],
  ["SenccXyBn-k", "Bin picking: Antipodal grasping", { ch: "clutter", heading: "Model-based grasp selection" }],
  ["SX-0ZDXaL1A", "Programming behaviors: Scripts, state machines, and behavior trees", { ch: "clutter", heading: "Programming the Task Level" }],
  ["ZJNIzuP_8GA", "Motion planning: Optimization-based", { ch: "trajectories" }],
  ["uLkWAvNTkXA", "Motion planning: Sampling-based and global optimization", { ch: "trajectories", heading: "Sampling-based motion planning" }],
  ["GKbbjOsS8x8", "Mobile Manipulation", { ch: "mobile" }],
  ["JtJyesuYvb4", "Force Control", { ch: "force" }],
  ["9GB6kpQyMtM", "Manipulator Control", { ch: "force", heading: "The general case (using the manipulator equations)" }],
  ["kZh2laD7NQI", "Deep Perception: Object recognition and segmentation", { ch: "segmentation" }],
  ["LbBP2Ba2J9Q", "Deep Perception: Perceptual representations for manipulation", { ch: "deep_perception" }],
  ["i-303tTtEig", "Visuomotor policies (via Behavior Cloning)", null],
  ["DpEE97tv3BM", "Reinforcement learning (part 1): policy search", { ch: "rl" }],
  ["4a5-zWWz8Fs", "Reinforcement learning (part 2): policy gradients", { ch: "rl", heading: "Policy-gradient methods" }, [["Underactuated Robotics: policy search notes", "https://underactuated.mit.edu/rl_policy_search.html"]]],
  ["v_ZLjfbeZmw", "Multibody System Identification", { url: "https://underactuated.csail.mit.edu/sysid.html", title: "Underactuated Robotics, Ch. 18 (section 2)" }],
  ["XLPObNeeTGg", "Guest Lecture: Foundation models for decision making", null],
  ["XjyUGtjjou4", "Tactile sensing and course wrap-up", { ch: "tactile" }],
];

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, value, index, all) =>
  value.startsWith("--") ? [...pairs, [value.slice(2), all[index + 1]]] : pairs, []));

const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const decode = s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const text = html => decode(html.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
const colab = path => "https://colab.research.google.com/github/RussTedrake/manipulation/blob/" + NOTEBOOK_REF + "/book/" + path + ".ipynb";
const pad = n => String(n).padStart(2, "0");

async function fetchText(url, cacheName) {
  const cached = args.cache && join(args.cache, cacheName);
  if (cached) try { return await readFile(cached, "utf8"); } catch {}
  const response = await fetch(url);
  if (!response.ok) throw Error("Fetch failed " + response.status + " " + url);
  const body = await response.text();
  if (cached) { await mkdir(args.cache, { recursive: true }); await writeFile(cached, body); }
  return body;
}

// ---------- TeX to MathML ----------
let toMathML;
async function setupMath() {
  if (!args.mathjax) throw Error("Pass --mathjax <path to node_modules/mathjax-full>");
  const require = createRequire(join(resolve(args.mathjax), "package.json"));
  const { mathjax } = require("./js/mathjax.js");
  const { TeX } = require("./js/input/tex.js");
  const { AllPackages } = require("./js/input/tex/AllPackages.js");
  const { liteAdaptor } = require("./js/adaptors/liteAdaptor.js");
  const { RegisterHTMLHandler } = require("./js/handlers/html.js");
  const { SerializedMmlVisitor } = require("./js/core/MmlTree/SerializedMmlVisitor.js");
  const { STATE } = require("./js/core/MathItem.js");
  RegisterHTMLHandler(liteAdaptor());
  const tex = new TeX({ packages: AllPackages.filter(p => !["autoload", "require", "bussproofs"].includes(p)), tags: "ams" });
  const doc = mathjax.document("", { InputJax: tex });
  const visitor = new SerializedMmlVisitor();
  // The notes' own macro preamble, converted once so its definitions persist.
  const bookJs = await fetchText(BOOK + "htmlbook/book.js", "book.js");
  const preamble = /\\\\\[([\s\S]*?)\\\\\]/.exec(bookJs)[1].replace(/\\\\/g, "\\");
  doc.convert(preamble, { display: true, end: STATE.CONVERT });
  toMathML = (source, display) => visitor.visitTree(doc.convert(source, { display, end: STATE.CONVERT }))
    .replace(/\s*\n\s*/g, "").replace(/ data-mjx-[a-z-]+="[^"]*"/g, "");
}

// Replace TeX in text (never inside tags) the way the notes' MathJax config does.
function renderMath(html) {
  return html.split(/(<\/?[A-Za-z][^>]*>)/).map(part => {
    if (/^<\/?[A-Za-z]/.test(part)) return part;
    const source = decode(part);
    let out = "", i = 0;
    const pattern = /\\\$|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^$]+?)\$|\\\(([\s\S]+?)\\\)|(\\begin\{([a-z*]+)\}[\s\S]+?\\end\{\6\})/g;
    for (const m of source.matchAll(pattern)) {
      out += esc(source.slice(i, m.index)).replace(/&quot;/g, '"');
      if (m[0] === "\\$") out += "$";
      else {
        const display = m[1] !== undefined || m[2] !== undefined || m[5] !== undefined;
        out += toMathML(m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5], display);
      }
      i = m.index + m[0].length;
    }
    return out + esc(source.slice(i)).replace(/&quot;/g, '"');
  }).join("");
}

// ---------- chapters ----------
function sectionAnchors(html) {
  const chapter = html.slice(html.indexOf("<chapter")).replace(/<!--[\s\S]*?-->/g, "");
  // book.js gives each section without an id "section<n>", counting every
  // <section> in the chapter in document order.
  return [...chapter.matchAll(/<section([^>]*)>\s*(?:<h1>([\s\S]*?)<\/h1>)?/g)].map((m, j) => ({
    id: /id="([^"]+)"/.exec(m[1])?.[1] || "section" + (j + 1), heading: text(m[2] || ""),
  }));
}

function exerciseBlocks(html) {
  const blocks = [];
  const starts = [...html.matchAll(/<exercise(?:\s+id="([^"]*)")?\s*>/g)];
  starts.forEach((m, k) => {
    const from = m.index + m[0].length;
    const limits = [html.indexOf("</exercise>", from), starts[k + 1]?.index ?? -1,
      html.indexOf("</section>", from), html.indexOf("</chapter>", from)].filter(i => i >= 0);
    const body = html.slice(from, Math.min(...limits));
    const title = /^\s*<h1>([\s\S]*?)<\/h1>/.exec(body);
    if (!title) throw Error("Exercise without a heading");
    blocks.push({ mitId: m[1] || null, titleHTML: title[1].trim(), body: body.slice(title[0].length) });
  });
  return blocks;
}

function notebookCall(argsText) {
  const strings = [...argsText.matchAll(/(?:(\w+)\s*=\s*)?'([^']*)'/g)].map(m => [m[1] || null, m[2]]);
  const chapter = strings[0][1];
  const named = Object.fromEntries(strings.filter(s => s[0]));
  const positional = strings.filter(s => !s[0]).map(s => s[1]);
  return { chapter, notebook: named.notebook || positional[1] || chapter, linkText: named.link_text || "" };
}

async function figure(chapter, src, used) {
  const url = new URL(src, BOOK + chapter + ".html");
  if (url.origin + "/" !== BOOK) return url.href;
  const name = chapter + "-" + basename(url.pathname).replace(/[^A-Za-z0-9._-]/g, "_");
  if (!used.has(name)) {
    used.add(name);
    const target = join(OUT, "figures", name);
    try { await access(target); } catch {
      const response = await fetch(url);
      if (!response.ok) throw Error("Figure missing: " + url);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, Buffer.from(await response.arrayBuffer()));
    }
  }
  return "figures/" + name;
}

async function exerciseHTML(chapter, body, anchors, used, notebooks) {
  let html = body.replace(/<!--[\s\S]*?-->/g, "");
  html = html.replace(/<script>\s*document\.write\(notebook_link\(([\s\S]*?)\)\)\s*;?\s*<\/script>/g, (_, call) => {
    const nb = notebookCall(call);
    const path = nb.chapter + "/" + nb.notebook;
    if (nb.notebook.startsWith("exercises/")) notebooks.add(path);
    return '<a href="' + colab(path) + '" target="_blank" rel="noopener">' + esc(nb.linkText || "Open in Colab") + "</a>";
  });
  if (/<script|<iframe|<video|<object|<embed/i.test(html)) throw Error("Unhandled embedded content in " + chapter);
  html = html.replace(/<drake>\s*<\/drake>/g, '<a href="https://drake.mit.edu" target="_blank" rel="noopener">Drake</a>');
  html = html.replace(/<elib>([\s\S]*?)<\/elib>/g, (_, key) =>
    '[<a href="' + BOOK + chapter + '.html" target="_blank" rel="noopener">' + esc(text(key)) + "</a>]");
  html = html.replace(/<pysrcinclude>([\s\S]*?)<\/pysrcinclude>/g, (_, file) =>
    '<p><a href="https://github.com/RussTedrake/manipulation/blob/' + NOTEBOOK_REF + "/book/" + esc(text(file)) + '" target="_blank" rel="noopener"><code>' + esc(text(file)) + "</code></a></p>");
  const imgs = [...html.matchAll(/<img\b([^>]*?)src="([^"]+)"([^>]*)>/g)];
  for (const m of imgs) {
    const local = await figure(chapter, m[2], used);
    html = html.replace(m[0], '<img' + m[1] + 'src="' + local + '"' + m[3] + ' alt="">');
  }
  html = html.replace(/<a\b([^>]*?)href="([^"]+)"([^>]*)>/g, (all, before, href, after) => {
    const absolute = href.startsWith("#") ? BOOK + chapter + ".html" + href : new URL(href, BOOK + chapter + ".html").href;
    const rest = (before + after).replace(/\s*target="[^"]*"/g, "").replace(/\s*rel="[^"]*"/g, "");
    return "<a" + rest + ' href="' + esc(decode(absolute)) + '" target="_blank" rel="noopener">';
  });
  if (/<(?!\/?(?:p|div|ol|ul|li|dl|dt|dd|a|b|i|u|em|strong|code|pre|br|figure|figcaption|img|sub|sup|span|table|tr|td|th|thead|tbody)\b)[a-z]/i.test(html))
    throw Error("Unhandled markup in " + chapter + ": " + /<(?!\/?(?:p|div|ol|ul|li|dl|dt|dd|a|b|i|u|em|strong|code|pre|br|figure|figcaption|img|sub|sup|span|table|tr|td|th|thead|tbody)\b)[a-z][a-z0-9]*/i.exec(html)[0]);
  return renderMath(html);
}

const PAGE_CSS = `:root{color-scheme:light dark;--ink:#1C1E2A;--muted:#58585F;--bg:#fff;--line:#DFCBB9;--accent:#4D418D}
@media (prefers-color-scheme:dark){:root{--ink:#EDD7C3;--muted:#ABA39F;--bg:#1C1E26;--line:#34353F;--accent:#B29FC8}}
*,*::before,*::after{box-sizing:border-box}
body{margin:0 auto;max-width:76ch;padding:clamp(1rem,4vw,28px);background:var(--bg);color:var(--ink);font:16px/1.65 system-ui,sans-serif;overflow-wrap:anywhere}
h1{font-size:1.35rem;line-height:1.3;margin:0 0 .3rem}.source{color:var(--muted);font-size:.9rem;margin:0 0 1.2rem}
.notebook{border:1px solid var(--line);border-radius:8px;padding:.6rem .8rem;margin:0 0 1.2rem;font-size:.95rem}
a{color:var(--accent)}figure{margin:1rem 0;text-align:center}img{max-width:100%!important;height:auto;background:#fff;border-radius:4px}
math[display=block]{margin:.8rem 0;overflow-x:auto;overflow-y:hidden;max-width:100%}
pre,table{max-width:100%;overflow-x:auto}code{font-family:ui-monospace,monospace;font-size:.92em}
ol[type=a]{list-style-type:lower-alpha}`;

function page({ number, title, chapterTitle, chapter, source, notebookPaths, content }) {
  const plainTitle = text(title);
  const nb = notebookPaths.length ? '<p class="notebook">Coding exercise. MIT starter notebook: ' +
    notebookPaths.map(p => '<a href="' + colab(p) + '" target="_blank" rel="noopener">' + esc(basename(p)) + "</a>").join(", ") +
    ". In Learn, <strong>Open my notebook in Colab</strong> opens your own copy after <strong>Set up my notebooks</strong>.</p>" : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Exercise ${number}: ${esc(plainTitle)}</title>
<style>${PAGE_CSS}</style>
</head>
<body>
<main>
<h1>Exercise ${number}: ${renderMath(title)}</h1>
<p class="source">From Russ Tedrake, <a href="${source}" target="_blank" rel="noopener"><cite>Robotic Manipulation</cite>, Chapter ${chapter}: ${esc(chapterTitle)}</a></p>
${nb}<article>
${content.trim()}
</article>
</main>
</body>
</html>
`;
}

export async function build() {
  await setupMath();
  await rm(join(OUT), { recursive: true, force: true });
  await mkdir(join(OUT, "figures"), { recursive: true });
  const chapters = {};
  const used = new Set();
  for (const [slug, number, title] of CHAPTERS) {
    const html = await fetchText(BOOK + slug + ".html", slug + ".html");
    const anchors = sectionAnchors(html);
    const exercisesAnchor = anchors.find(a => a.heading === "Exercises")?.id;
    const exercises = [];
    for (const [index, block] of exerciseBlocks(html).entries()) {
      const notebooks = new Set();
      const content = await exerciseHTML(slug, block.body, anchors, used, notebooks);
      const n = index + 1;
      const file = slug + "-" + pad(n) + ".html";
      const source = BOOK + slug + ".html#" + (block.mitId || exercisesAnchor || "");
      await writeFile(join(OUT, file), page({ number: number + "." + n, title: block.titleHTML, chapterTitle: title,
        chapter: number, source, notebookPaths: [...notebooks], content }));
      exercises.push({ id: slug + "-" + n, number: number + "." + n, title: text(block.titleHTML.replace(/\$([^$]+)\$/g, "$1")),
        url: PAGES + file, notebooks: [...notebooks] });
    }
    chapters[slug] = { number, title, anchors, exercises };
  }
  return chapters;
}

// The chapters as the committed exercise pages describe them, without the
// network. Section anchors are synthetic, so use this only to check and
// review the course map, never to publish.
export async function offlineChapters() {
  const files = (await readdir(OUT)).filter(f => /^[a-z_]+-\d+\.html$/.test(f)).sort();
  const chapters = Object.fromEntries(CHAPTERS.map(([slug, number, title]) => [slug, { number, title, exercises: [],
    anchors: LECTURES.filter(([, , r]) => r?.ch === slug && r.heading).map(([, , r], i) => ({ id: "s" + i, heading: r.heading })) }]));
  for (const file of files) {
    const html = await readFile(join(OUT, file), "utf8");
    const [, slug, n] = /^([a-z_]+)-(\d+)\.html$/.exec(file);
    const [, number, title] = /<title>Exercise ([\d.]+): ([^<]*)<\/title>/.exec(html);
    const notebooks = [...html.matchAll(/\/book\/([^"]+)\.ipynb/g)].map(m => decode(m[1]));
    chapters[slug].exercises.push({ id: slug + "-" + Number(n), number, title: decode(title), url: PAGES + file, notebooks: [...new Set(notebooks)] });
  }
  return chapters;
}

// The reviewed concept map. Publishing fails until it covers every item.
export const CONCEPT_MAP = JSON.parse(readFileSync(join(ROOT, "manipulation/concept-map.json"), "utf8"));

const link = (href, label) => '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(label) + "</a>";

// Shared with the database update that credits each hosted course (see README).
export const CREDITS = { title: "Credits", chips: [], items: [
  "Russ Tedrake, MIT 6.4210/6.4212 Robotic Manipulation, Fall 2023.",
  "Course site and notes: " + link(BOOK, "manipulation.csail.mit.edu") + ". Lectures: " +
    link("https://www.youtube.com/playlist?list=" + PLAYLIST, "Fall 2023 playlist") + ".",
  "Learn organizes the course's original material.",
] };

export function manifest(chapters) {
  return applyMap(plainManifest(chapters), CONCEPT_MAP);
}

// The course without its concept map, for tests and map drafts.
export function plainManifest(chapters) {
  const lastLecture = {};
  LECTURES.forEach(([, , reading], i) => { if (reading?.ch) lastLecture[reading.ch] = i; });
  const days = LECTURES.map(([video, title, reading, extra = []], i) => {
    const num = i + 1;
    const concept = {
      id: "manip-lecture-" + pad(num), title, fallback: null, fallbackTitle: null,
      readOptions: extra.map(([t, url]) => ({ title: t, url })),
      watch: "https://www.youtube.com/watch?v=" + video + "&list=" + PLAYLIST,
      watchTitle: "6.4210 Fall 2023 Lecture " + num + ": " + title,
    };
    if (reading?.ch) {
      const ch = chapters[reading.ch];
      const anchor = reading.heading && ch.anchors.find(a => a.heading === reading.heading);
      if (reading.heading && !anchor) throw Error("Missing section: " + reading.heading);
      concept.read = BOOK + reading.ch + ".html" + (anchor ? "#" + anchor.id : "");
      concept.readTitle = "Chapter " + ch.number + (anchor ? ": " + anchor.heading : ": " + ch.title);
    } else if (reading?.url) {
      concept.read = reading.url;
      concept.readTitle = reading.title;
    }
    const exercises = Object.entries(chapters).filter(([slug]) => lastLecture[slug] === i).flatMap(([, ch]) => ch.exercises);
    return {
      n: "manip-lecture-" + pad(num), num, theme: title, week: Math.floor(i / 2), label: "Lecture " + num, short: "L" + num,
      kind: "practice", concepts: [concept], topics: [], videos: [], vk: [], build: "", depth: "", refs: [],
      problems: exercises.map(ex => link(ex.url, ex.number + " " + ex.title) +
        (ex.notebooks.length ? " · " + ex.notebooks.map(p => link(colab(p), "MIT notebook")).join(" · ") : "")),
      done: "", slots: { problems: exercises.map(ex => ex.id) }, oldNoteKeys: [],
    };
  });
  const all = Object.values(chapters).flatMap(ch => ch.exercises);
  const notebooks = new Set(all.flatMap(ex => ex.notebooks));
  return {
    id: COURSE_ID, status: "available", mark: "RM", eyebrow: "MIT 6.4210 · Fall 2023 · Russ Tedrake",
    title: "Robotic Manipulation (MIT 6.4210)",
    tagline: "Russ Tedrake's MIT course, Fall 2023 lectures, with the live notes and every chapter exercise.",
    stats: [[String(LECTURES.length), "lectures"], [String(all.length), "exercises"], [String(notebooks.size), "notebooks"]],
    topics: ["Kinematics", "Geometric perception", "Grasping", "Motion planning", "Force control", "Deep perception", "Reinforcement learning"],
    code: "meshcat = StartMeshcat()\nsimulator.AdvanceTo(5.0)",
    path: "/" + COURSE_ID + "/", progressKey: "som-" + COURSE_ID + "-progress-v1",
    plan: {
      title: "Robotic Manipulation", lead: "MIT 6.4210/6.4212, Fall 2023, by Russ Tedrake.",
      days, legacy_start: "", booklist: [],
      showcase: { head: ["Lecture", "Topic", "Reading", "Problems"], intro: "",
        rows: [] },
      bank: { head: ["#", "Question", "Read"], rows: [] }, answers: {},
      leadList: ["Read the matching section of the live notes or watch the Fall 2023 lecture.", "Problems lists every exercise from the chapter, with MIT's full prompt. Each chapter's exercises appear with the last lecture that covers that chapter."],
      leadGroups: [{ title: "How to use this course", items: [
        "Learn concepts: Read opens the live MIT notes at the matching section; Watch plays the Fall 2023 lecture.",
        "Problems: every chapter exercise, in MIT's order, with its full original prompt.",
        "On the web, Set up my notebooks copies MIT's starter notebooks into your Google Drive once. Open my notebook in Colab then opens your copy.",
      ], chips: ["MIT 6.4210", "Fall 2023", "Colab"] }, CREDITS],
      books: { head: ["Reference", "Assignment"], rows: [[link(BOOK, "Robotic Manipulation (live notes)"), "Read sections linked from each lecture"]] },
      notes: "Note anything to revisit from the lecture or exercises.",
      migration: { version: "manipulation-v1", depth: {}, problems: {}, notes: {}, localProblems: {} },
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const chapters = await build();
  const course = manifest(chapters);
  const count = Object.values(chapters).reduce((n, ch) => n + ch.exercises.length, 0);
  console.log("Wrote " + count + " exercise pages to " + OUT);
  if (args.manifest) {
    await writeFile(args.manifest, JSON.stringify(course, null, 1) + "\n", { flag: "wx", mode: 0o600 });
    console.log("Wrote private manifest " + args.manifest);
  }
}
