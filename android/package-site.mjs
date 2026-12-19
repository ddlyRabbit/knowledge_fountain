// Bundle only public course files. Never embed Worker code or repository metadata.
import { mkdirSync, cpSync, writeFileSync, readFileSync } from 'node:fs';
import { homePage } from '../worker/src/home.js';
const assets = 'app/build/site/';
const root = assets + 'public/';
const course = root + 'c++/';
mkdirSync(course, { recursive: true });
for (const file of ['app.js','learn-web-session.js','progress-sync.mjs','books.js','data.js','annotate.mjs','style.css','learn.css','vendor','observatory.webp','alpine.webp','layers.svg']) {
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
function bundle(html) {
  return html.replaceAll('/c++/#','/c++/index.html#').replaceAll('href="/c++/"','href="/c++/index.html"')
    .replace('</head>','<link rel="stylesheet" href="/tablet.css"><script src="/tablet.js"></script></head>');
}
writeFileSync(root+'index.html',bundle(homePage()));
writeFileSync(course+'index.html',bundle(readFileSync('../index.html','utf8')));
