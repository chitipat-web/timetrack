#!/usr/bin/env node
// Runs RUDY's test suite: tests/unit/*.test.js (Node only), then tests/ui/*.test.js (the real app in Chromium, or WebKit).
//   cd scripts && node run-tests.js [part-of-a-file-name]      e.g.  node run-tests.js salary
// The UI tests need the playwright package (require('playwright'); NODE_PATH works) and its Chromium, or PW_CHROMIUM =
// a Chromium binary to use instead. RUDY_BROWSER=webkit runs them in WebKit (Safari's engine; `playwright install
// webkit`). Made-up data only; Firebase / the AI / the weather service are never reached.
// Exit code 1 if any test file fails (each failing file is marked on GitHub).
'use strict';
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = path.join(__dirname, '..'), filter = process.argv[2] || '';

const files = ['unit', 'ui'].flatMap(d => {
  const dir = path.join(root, 'tests', d);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.test.js')).sort().map(f => path.join('tests', d, f)) : [];
}).filter(f => f.includes(filter));
if (!files.length) { console.error('❌ no test files' + (filter ? ' matching "' + filter + '"' : '')); process.exit(1); }

const browser = (process.env.RUDY_BROWSER || 'chromium').toLowerCase();
console.log(`UI tests in ${browser}${browser === 'webkit' ? ' (Safari\'s engine)' : ''}`);
const results = [];
for (const f of files) {
  console.log(`\n▶ ${f}`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(root, f)], { cwd: root, stdio: 'inherit', env: process.env, timeout: 15 * 60 * 1000 });
  const okRun = r.status === 0;
  results.push({ f, ok: okRun, s: Math.round((Date.now() - t0) / 1000), why: r.error ? r.error.message : (r.signal ? 'killed (' + r.signal + ')' : '') });
  if (!okRun && process.env.GITHUB_ACTIONS) console.log(`::error file=${f}::${f} failed — see its ✗ lines above`);
}
console.log('\n== results');
results.forEach(x => console.log(`${x.ok ? '✅' : '❌'} ${x.f} (${x.s} s)${x.why ? ' ' + x.why : ''}`));
const bad = results.filter(x => !x.ok).length;
console.log((bad ? `❌ ${bad} of ${results.length} test files failed` : `✅ all ${results.length} test files passed`) + ` (UI in ${browser})`);
process.exit(bad ? 1 : 0);
