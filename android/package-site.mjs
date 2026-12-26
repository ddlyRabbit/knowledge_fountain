// Bundle the app shell and reader only. Content is hosted and cached after validation.
import { mkdirSync, cpSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { homePage } from '../worker/src/home.js';
const assets = 'app/build/site/';
const root = assets + 'public/';
const course = root + 'c++/';
rmSync(assets,{recursive:true,force:true});
mkdirSync(course, { recursive: true });
for (const file of ['app.js','learn-release-policy.mjs','tour.mjs','sign-in.mjs','tour.css','membership-client.mjs','membership-key.mjs','membership-learn.mjs','study-mode.mjs','study-mode.css','drive-session.mjs','course-notebook-setup.mjs','private-course-validate-worker.mjs','private-course-zip.mjs','private-course-format.mjs','private-course-store.mjs','private-course-picker.mjs','private-course-template.mjs','private-course-ui.mjs','private-course-progress.mjs','private-course-pdf.mjs','private-course.css','course-catalog.mjs','notebooks','daily-quiz.mjs','quiz.mjs','notebook-copies.mjs','learn-web-session.js','progress-sync.mjs','books.js','annotate.mjs','ink-layer.mjs','ink-codec.mjs','ink-codec-worker.mjs','ink-wire.mjs','handwriting-recognition.mjs','handwriting-cleanup.mjs','style.css','learn.css','vendor','observatory.webp','alpine.webp','layers.svg','page-cleanup.mjs','trocr.mjs','trocr-assets.mjs','trocr-worker.mjs','local-ocr.mjs','local-ocr-assets.mjs','local-ocr-worker.mjs','local-ocr-ctc.mjs']) {
  cpSync('../' + file, course + file, { recursive: true });
}
writeFileSync(assets+'capacitor.plugins.json','[]');
writeFileSync(assets+'capacitor.config.json', JSON.stringify({
  appId:'co.societyofmind.learn.preview',appName:'SoM',webDir:'public',
  server:{hostname:'learn.societyofmind.co',androidScheme:'https'},
  // MainActivity is the single owner of safe-area insets for the WebView and native reader.
  android:{allowMixedContent:false,webContentsDebuggingEnabled:false},
  plugins:{SystemBars:{insetsHandling:'disable'}},
  loggingBehavior:'none'
}));
cpSync('tablet.js',root+'tablet.js');
cpSync('annotations.mjs',root+'annotations.mjs');
cpSync('offline-progress.mjs',root+'offline-progress.mjs');
cpSync('updates.mjs',root+'updates.mjs');
cpSync('tablet.css',root+'tablet.css');
for(const file of ['study.mjs','concept-mind.mjs','concept-layout.mjs','concept-graph.mjs','concept-registry.mjs','concept-mind.css'])cpSync('../'+file,root+file);
cpSync('../course-catalog.mjs',root+'course-catalog.mjs');
cpSync('../private-course-client.mjs',root+'private-course-client.mjs');
for(const file of ['course-cache.mjs','course-shell.mjs','course-library.mjs'])cpSync(file,root+file);
function bundle(html) {
  return html.replaceAll('/c++/#','/c++/index.html#').replaceAll('href="/c++/"','href="/c++/index.html"')
    .replace('</head>','<meta name="color-scheme" content="light dark"><link rel="stylesheet" href="/tablet.css"><script src="/tablet.js"></script></head>');
}
writeFileSync(root+'index.html',bundle(homePage([],{authProvider:'pending'})).replace('</head>','<link rel="stylesheet" href="/concept-mind.css"><script type="module" src="/course-library.mjs"></script></head>'));
writeFileSync(course+'index.html',bundle(readFileSync('../index.html','utf8'))
  .replace(/<script src="data\.js[^"]*"><\/script>\n?/,'')
  .replace(/<title>[^<]*<\/title>/,'<title>Course · Learn</title>')
  .replace(/<meta name="description"[^>]*>\n?/,'')
  .replace(/>C\+\+ refresh <span>[^<]*<\/span><\/a>/,'>Course</a>')
  .replace(/<script src="app\.js[^\"]*"><\/script>/,'<script type="module" src="/course-shell.mjs"></script>'));
