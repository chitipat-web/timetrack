#!/usr/bin/env node
// Version check (CLAUDE.md §3.1): index.html, sw.js and version.json must all carry the same version, or the auto-update
// breaks — phones stay on an old cached app (version.json not bumped) or reload without getting the new files (sw.js
// caches not bumped).
//   cd scripts && node check-version.js
// Exit code 1 and a list of what differs; on GitHub Actions each wrong place is also shown on its line.
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');

function read(f) {
  try { return fs.readFileSync(path.join(root, f), 'utf8'); }
  catch (e) { console.error(`❌ cannot read ${f}: ${e.message}`); process.exit(1); }
}
const sw = read('sw.js'), vjText = read('version.json'), html = read('index.html');
let vj; try { vj = JSON.parse(vjText); } catch (e) { console.error('❌ version.json is not valid JSON: ' + e.message); process.exit(1); }

// [file, what, regex with the version in group 1 (global: every match is checked)]
const places = [
  ['version.json', '"version"', /"version"\s*:\s*"(v\d+)"/g, vjText],
  ['index.html', "const APP_VERSION = 'vN'", /const APP_VERSION\s*=\s*'(v\d+)'/g, html],
  ['sw.js', "STATIC_CACHE 'rudy-static-vN'", /const STATIC_CACHE\s*=\s*'rudy-static-(v\d+)'/g, sw],
  ['sw.js', "FIREBASE_CACHE 'firebase-vN'", /const FIREBASE_CACHE\s*=\s*'firebase-(v\d+)'/g, sw],
  ['sw.js', "RUNTIME_CACHE 'rudy-runtime-vN'", /const RUNTIME_CACHE\s*=\s*'rudy-runtime-(v\d+)'/g, sw],
  ['sw.js', "version: 'vN' (reply to the page)", /version:\s*'(v\d+)'/g, sw],
  ['sw.js', 'comment "Service Worker vN"', /Service Worker (v\d+)/g, sw],
  ['sw.js', 'comment "Cache: rudy-static-vN, firebase-vN"', /^\/\/ Cache: .*?(v\d+)/gm, sw],
  ['sw.js', 'comment "Cache: …, firebase-vN"', /^\/\/ Cache: .*firebase-(v\d+)/gm, sw],
  ['sw.js', 'comment "Build: … · vN"', /^\/\/ Build: .*?·\s*(v\d+)/gm, sw],
  ['sw.js', 'log "[SW vN]"', /\[SW (v\d+)\]/g, sw],
];
const want = vj.version;
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;
let bad = 0;
console.log(`version.json says ${want}`);
places.forEach(([file, what, re, text]) => {
  const hits = [...text.matchAll(re)];
  if (!hits.length) { bad++; console.log(`❌ ${file}: ${what} — not found`); if (process.env.GITHUB_ACTIONS) console.log(`::error file=${file}::${what} not found (expected ${want})`); return; }
  const wrong = hits.filter(h => h[1] !== want);
  if (!wrong.length) { console.log(`✅ ${file}: ${what} = ${want}${hits.length > 1 ? ` (${hits.length}×)` : ''}`); return; }
  wrong.forEach(h => {
    bad++; const line = lineOf(text, h.index);
    console.log(`❌ ${file}:${line}: ${what} = ${h[1]}, expected ${want}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::error file=${file},line=${line}::${what} is ${h[1]} but version.json is ${want}`);
  });
});
if (!/^\d{4}-\d{2}-\d{2}$/.test(String(vj.updated || ''))) { bad++; console.log(`❌ version.json: "updated" should be a date YYYY-MM-DD (is ${JSON.stringify(vj.updated)})`); }
if (!/^v\d+$/.test(String(want || ''))) { bad++; console.log(`❌ version.json: "version" should look like v442 (is ${JSON.stringify(want)})`); }
if (bad) { console.log(`❌ ${bad} place(s) out of step — see CLAUDE.md §3.1 (scripts/bump-version.js sets all of them)`); process.exit(1); }
console.log(`✅ every place says ${want}`);
