#!/usr/bin/env node
// Runs RUDY's test suite: tests/unit/*.test.js (Node only), then tests/ui/*.test.js (the real app in Chromium, or WebKit).
//   cd scripts && node run-tests.js [part-of-a-file-name]      e.g.  node run-tests.js salary
// The UI tests need the playwright package (require('playwright'); NODE_PATH works) and its Chromium, or PW_CHROMIUM =
// a Chromium binary to use instead. RUDY_BROWSER=webkit runs them in WebKit (Safari's engine; `playwright install
// webkit`). Made-up data only; Firebase / the AI / the weather service are never reached.
// Exit code 1 if any test file fails (each failing file is marked on GitHub).
// --jobs=2       two files at a time, the longest first; each file's output is then printed when it is done
// --shard=1/2    only this part of the files (GitHub runs the parts on several machines at once). Together the parts are
//                always all files: they are dealt out here, longest first, each to the part with the least to do.
// --list         only print the files that would run
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const args = process.argv.slice(2), opt = n => (args.find(a => a.startsWith('--' + n + '=')) || '').split('=')[1] || '';
const root = path.join(__dirname, '..'), filter = args.find(a => !a.startsWith('--')) || '';

const all = ['unit', 'ui'].flatMap(d => {
  const dir = path.join(root, 'tests', d);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).sort().map(f => path.join('tests', d, f)) : [];
}).filter(f => f.includes(filter));
// Seconds a file takes, roughly — only to share the work out evenly; a file not named here counts as 30.
const SECONDS = { swipe: 170, pages: 90, 'home-header': 85, 'clock-card': 55, update: 50, calm: 50, icons3d: 45, 'ai-chat': 40, checkin: 40, sync: 35, 'boot-log': 25, report: 20, salary: 20, 'lazy-libs': 20, 'team-look': 17, exports: 10, pay: 1, deductions: 1 };
const secs = f => SECONDS[path.basename(f, '.test.js')] || 30;
const [part, parts] = (opt('shard') || '1/1').split('/').map(Number), jobs = Math.max(1, +opt('jobs') || 1);
if (!(parts >= 1 && part >= 1 && part <= parts)) { console.error('❌ --shard is 1/2, 2/2 …'); process.exit(1); }
const longest = [...all].sort((a, b) => secs(b) - secs(a) || (a < b ? -1 : 1)), hands = Array.from({ length: parts }, () => ({ s: 0, files: [] }));
longest.forEach(f => { const h = hands.reduce((a, b) => (b.s < a.s ? b : a)); h.s += secs(f); h.files.push(f); });
const files = parts === 1 && jobs === 1 ? all : hands[part - 1].files;
if (args.includes('--list')) { console.log(files.join('\n')); process.exit(0); }
if (!files.length) { console.error('❌ no test files' + (filter ? ' matching "' + filter + '"' : '')); process.exit(1); }

const browser = (process.env.RUDY_BROWSER || 'chromium').toLowerCase();
console.log(`UI tests in ${browser}${browser === 'webkit' ? ' (Safari\'s engine)' : ''}`);
if (parts > 1) console.log(`part ${part} of ${parts}: ${files.length} of ${all.length} files`);
const results = [];
const run = f => new Promise(done => {
  const t0 = Date.now(), side = jobs > 1, out = [];
  if (!side) console.log(`\n▶ ${f}`);
  const p = spawn(process.execPath, [path.join(root, f)], { cwd: root, stdio: side ? ['ignore', 'pipe', 'pipe'] : 'inherit', env: process.env, timeout: 15 * 60 * 1000 });
  if (side) [p.stdout, p.stderr].forEach(s => s.on('data', d => out.push(d)));
  let why = ''; p.on('error', e => { why = e.message; });
  p.on('close', (code, signal) => {
    const okRun = code === 0 && !why;
    if (side) process.stdout.write(`\n▶ ${f}\n` + Buffer.concat(out).toString('utf8'));
    results.push({ f, ok: okRun, s: Math.round((Date.now() - t0) / 1000), why: why || (signal ? 'killed (' + signal + ')' : '') });
    if (!okRun && process.env.GITHUB_ACTIONS) console.log(`::error file=${f}::${f} failed — see its ✗ lines above`);
    done();
  });
});
(async () => {
  const todo = [...files], worker = async () => { while (todo.length) await run(todo.shift()); };
  await Promise.all(Array.from({ length: jobs }, worker));
  console.log('\n== results');
  results.forEach(x => console.log(`${x.ok ? '✅' : '❌'} ${x.f} (${x.s} s)${x.why ? ' ' + x.why : ''}`));
  const bad = results.filter(x => !x.ok).length, short = results.length !== files.length;
  console.log((bad || short ? `❌ ${bad} of ${results.length} test files failed` : `✅ all ${results.length} test files passed`) + ` (UI in ${browser})`);
  process.exitCode = bad || short ? 1 : 0;
})();
