// Builds _site/ — the files the web hosts serve (GitHub Pages and Firebase Hosting) — with index.html made smaller:
// comments and spare spaces taken out of its scripts and styles (esbuild), comments out of its markup. Nothing is
// renamed (the scripts share top-level names with each other and with onclick="…"), nothing is dropped as unused, Thai
// text stays as is. The repository's index.html stays the readable source: edit that, never _site (it is rebuilt on
// every deploy and is not committed).
//
//   NODE_PATH=…/node_modules node scripts/build-site.js [outDir]     (needs esbuild@0.24.2 — CI installs it)
//
// Checks the result and stops with an error if anything is off: the same <script> / <style> elements in the same order
// with the same tags, the version still there and equal to version.json's.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const htmlBlocks = require('./lib/html-blocks.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(ROOT, process.argv[2] || '_site');
const ESBUILD = '0.24.2';
const fail = m => { console.error('❌ ' + m); process.exit(1); };

let esbuild;
try { esbuild = require('esbuild'); } catch (e) { fail(`esbuild not found — npm install esbuild@${ESBUILD} and put its node_modules on NODE_PATH`); }
if (esbuild.version !== ESBUILD) fail(`esbuild ${esbuild.version} — this build is checked with ${ESBUILD} (the same input must give the same file)`);

// ---- 1. the files the hosts serve (what the Firebase workflow has always published) ----------------------------------
const FILES = ['index.html', 'sw.js', 'version.json', 'manifest.json', 'splash.mp4', 'privacy.html', 'cache-clear.html', 'force-resubscribe.html', 'weather-terrain-v471.webp']
  .concat(fs.readdirSync(ROOT).filter(f => /^icon-.*\.png$/.test(f)));
const REQUIRED = ['index.html', 'sw.js', 'version.json', 'manifest.json', 'weather-terrain-v471.webp'];
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const f of FILES) {
  if (!fs.existsSync(path.join(ROOT, f))) { if (REQUIRED.includes(f)) fail('missing ' + f); continue; }
  fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
}
if (fs.existsSync(path.join(ROOT, 'sfx'))) fs.cpSync(path.join(ROOT, 'sfx'), path.join(OUT, 'sfx'), { recursive: true });   // the app's sounds

// ---- 2. index.html, smaller ------------------------------------------------------------------------------------------
const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const blocks = htmlBlocks(src);
const JS = { loader: 'js', minifyWhitespace: true, minifySyntax: true, minifyIdentifiers: false, treeShaking: false, legalComments: 'none', charset: 'utf8' };
const CSS = { loader: 'css', minify: true, legalComments: 'none', charset: 'utf8' };
let out = '', at = 0, n = { js: 0, css: 0 };
const markup = s => s.replace(/<!--(?!\[)[\s\S]*?-->/g, '');   // comments in the markup between elements ([if …] kept)
for (const b of blocks) {
  let body = src.slice(b.start, b.end);
  const isJs = b.kind === 'script' && !/\bsrc\s*=/.test(b.open) && !/\btype\s*=\s*["']?(?!text\/javascript|application\/javascript)[^"'\s>]/i.test(b.open);
  try {
    if (isJs && body.trim()) { body = esbuild.transformSync(body, JS).code.trimEnd(); n.js++; }
    else if (b.kind === 'style' && body.trim()) { body = esbuild.transformSync(body, CSS).code.trimEnd(); n.css++; }
  } catch (e) { fail(`index.html line ${src.slice(0, b.start).split('\n').length}: ${b.kind} would not minify — ${String(e.message).split('\n')[0]}`); }
  out += markup(src.slice(at, b.start)) + body;
  at = b.end;
}
out += markup(src.slice(at));

// ---- 3. checks ---------------------------------------------------------------------------------------------------------
const after = htmlBlocks(out);
if (after.length !== blocks.length) fail(`index.html: ${blocks.length} <script>/<style> elements before, ${after.length} after`);
after.forEach((b, i) => { if (b.kind !== blocks[i].kind || b.open !== blocks[i].open) fail(`index.html: element ${i + 1} changed (${blocks[i].open} → ${b.open})`); });
const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).version;
const am = /(?:\bconst\s+|,)APP_VERSION\s*=\s*["'](v\d+)["']/.exec(out);   // esbuild joins neighbouring consts: const a=…,APP_VERSION="vN"
if (!am) fail('index.html: APP_VERSION not found after the build');
if (am[1] !== ver) fail(`index.html: APP_VERSION ${am[1]}, version.json ${ver}`);
fs.writeFileSync(path.join(OUT, 'index.html'), out);

const kb = x => (x / 1024).toFixed(0) + ' KB', gz = s => zlib.gzipSync(s, { level: 9 }).length;
console.log(`✅ ${path.relative(ROOT, OUT) || OUT}/ ${ver}: index.html ${kb(Buffer.byteLength(src))} → ${kb(Buffer.byteLength(out))} ` +
  `(gzip ${kb(gz(src))} → ${kb(gz(out))}) · ${n.js} scripts, ${n.css} styles · ${fs.readdirSync(OUT).length} entries`);
