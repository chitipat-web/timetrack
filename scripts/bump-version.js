#!/usr/bin/env node
// Sets the new version in every place CLAUDE.md §3.1 lists, in one go, then runs check-version.js:
//   cd scripts && node bump-version.js v443 "what this version changes (one line, for the sw.js Build comment)"
// sw.js: every occurrence of the current version (the three cache names, version: 'vN', the comments, the [SW vN] logs)
// and the Build line (today's date, Israel); version.json: version + updated; index.html: const APP_VERSION.
// Older version numbers mentioned in sw.js comments are left as they are. Nothing is committed.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const fail = m => { console.error('❌ ' + m); process.exit(1); };

const next = process.argv[2], note = (process.argv[3] || '').trim();
if (!/^v\d+$/.test(next || '')) fail('usage: node bump-version.js v443 "what changed"');
if (!note) fail('add a one-line note for the sw.js Build comment: node bump-version.js ' + next + ' "what changed"');
if (/[\r\n]/.test(note)) fail('the note must be one line');

const p = f => path.join(root, f);
const vj = JSON.parse(fs.readFileSync(p('version.json'), 'utf8'));
const cur = vj.version;
if (!/^v\d+$/.test(cur || '')) fail('version.json "version" is not like v442: ' + JSON.stringify(cur));
if (+next.slice(1) <= +cur.slice(1)) fail(`${next} is not above the current ${cur} (never reuse a version)`);

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());   // YYYY-MM-DD
const curRe = new RegExp('\\b' + cur + '\\b', 'g');

let sw = fs.readFileSync(p('sw.js'), 'utf8');
const nSw = (sw.match(curRe) || []).length;
if (!nSw) fail(`sw.js has no ${cur} — run check-version.js and fix it by hand first`);
sw = sw.replace(curRe, next);
const buildRe = /^\/\/ Build: .*$/m;
if (!buildRe.test(sw)) fail('sw.js has no "// Build: …" line');
sw = sw.replace(buildRe, `// Build: ${today} · ${next} — ${note}`);

let html = fs.readFileSync(p('index.html'), 'utf8');
const appRe = /const APP_VERSION = '(v\d+)';/;
const am = html.match(appRe);
if (!am) fail("index.html has no const APP_VERSION = 'vN';");
if (am[1] !== cur) fail(`index.html APP_VERSION is ${am[1]}, version.json ${cur} — fix by hand first`);
html = html.replace(appRe, `const APP_VERSION = '${next}';`);

const vjText = `{\n  "version": "${next}",\n  "updated":"${today}"\n}\n`;

fs.writeFileSync(p('sw.js'), sw);
fs.writeFileSync(p('index.html'), html);
fs.writeFileSync(p('version.json'), vjText);
console.log(`${cur} → ${next}: sw.js (${nSw} places + Build line), version.json, index.html APP_VERSION`);
try { execFileSync(process.execPath, [path.join(__dirname, 'check-version.js')], { stdio: 'inherit' }); }
catch (e) { fail('check-version.js failed after the bump — look at the lines above'); }
