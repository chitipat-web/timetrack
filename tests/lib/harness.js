// Shared helpers for RUDY's tests — plain Node + Playwright, no test framework.
// Rules: made-up people and records only (never real names, emails or data); Firebase is never reached (its hosts and
// websockets are blocked and db.goOffline() is called), and neither is the AI or the weather service.
'use strict';
const fs = require('fs'), path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = process.env.RUDY_INDEX ? path.resolve(process.env.RUDY_INDEX) : path.join(ROOT, 'index.html');   // RUDY_INDEX: test a copy
const APP_URL = 'file://' + INDEX;

// ---- results -------------------------------------------------------------------------------------------------------
let passes = 0, fails = 0, crashed = false;
function ok(cond, msg) { if (cond) passes++; else fails++; console.log((cond ? '  ✓ ' : '  ✗ ') + msg); return !!cond; }
function section(t) { console.log('== ' + t); }
// A crash always fails the file (it used to pass when no check had failed yet), and ends the process at once: a browser
// left open by the crash would otherwise keep it — and the GitHub run — waiting until run-tests' 15-minute limit.
function finish() {
  const bad = fails > 0 || crashed;
  console.log(bad ? `FAIL ${fails} of ${fails + passes}${crashed ? ' + a crash' : ''}` : `ALL PASS (${passes})`);
  process.exitCode = bad ? 1 : 0;
  if (crashed) process.exit(1);
}
function crash(e) { crashed = true; console.log('CRASH ' + (e && e.stack || e)); process.exitCode = 1; }
const near = (a, b, eps = 0.005) => typeof a === 'number' && Math.abs(a - b) < eps;

// ---- code from index.html, for unit tests --------------------------------------------------------------------------
// The text of the "// @ts-region-start <name>" … "// @ts-region-end <name>" parts (the same markers the type check uses).
function regionSource(...names) {
  const html = fs.readFileSync(INDEX, 'utf8');
  return names.map(n => {
    const a = html.indexOf('// @ts-region-start ' + n), b = html.indexOf('// @ts-region-end ' + n);
    if (a < 0 || b < a) throw new Error('region not found in index.html: ' + n);
    return html.slice(a, b);
  }).join('\n');
}
// Runs those parts in a sandbox with a fake localStorage, a signed-in user and a records array the test can replace.
// Returns the named functions / constants plus setRecords(arr) and store (the fake localStorage contents).
function loadRegions(names, exportsList, opts = {}) {
  const store = Object.assign({}, opts.storage || {});
  const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const curUser = opts.user || { id: 'me', name: 'Test', role: 'employee' };
  const src = 'let records = [];\n' + regionSource(...names) +
    `\nreturn { ${exportsList.join(', ')}, setRecords: r => { records = r; } };`;
  const api = new Function('localStorage', 'curUser', src)(localStorage, curUser);
  api.store = store;
  return api;
}

// ---- the app in a browser, for UI tests ----------------------------------------------------------------------------
const BLOCK = /firebasedatabase\.app|firebaseio\.com|identitytoolkit\.googleapis|securetoken\.googleapis|firebaseinstallations\.googleapis|fcmregistrations\.googleapis|generativelanguage\.googleapis|api\.open-meteo\.com|three@0\.149\.0/;
const FB_WS = /firebasedatabase\.app|firebaseio\.com/;
// three.js (the 3D robot and the 3D icons it bakes) is blocked as well — drawn in software it would slow every UI test
// down; the test of the 3D icons lets it through: openApp(b, { three: true }).
const BLOCK_NO3D = new RegExp(BLOCK.source.replace('|three@0\\.149\\.0', ''));

// The libraries the app loads from CDNs: Firebase's SDK (www.gstatic.com), chart.js and xlsx (cdn.jsdelivr.net), the
// fonts (Google). The page's load (DOMContentLoaded) waits for those scripts, so one slow CDN answer stalled a test past
// its limit (once on GitHub: the page still not loaded after 20 s, where it takes 1–2 s). So each file is downloaded once
// per test file and then served from memory, and a download that hangs is cut off after 15 s and tried again (3 tries).
const CDN = /^https:\/\/(www\.gstatic\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;
const cdnFiles = new Map();   // url → Promise of { status, headers, body }
async function cdnDownload(route) {
  let err;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await route.fetch({ timeout: 15000 });
      if (r.status() >= 500) throw new Error('HTTP ' + r.status());
      const headers = Object.assign({}, r.headers());
      ['content-encoding', 'content-length', 'transfer-encoding'].forEach(h => delete headers[h]);   // the body comes unpacked
      return { status: r.status(), headers, body: await r.body() };
    } catch (e) { err = e; }
  }
  throw err;
}
// Every test page goes through this: Firebase, the AI and the weather service blocked, the CDN files as above.
async function guardNetwork(ctx, o) {
  const block = o && o.three ? BLOCK_NO3D : BLOCK;
  await ctx.route(u => block.test(u.toString()), r => r.abort());
  await ctx.routeWebSocket(FB_WS, ws => ws.close());
  await ctx.route(u => { const s = u.toString(); return CDN.test(s) && !block.test(s); }, async route => {
    const url = route.request().url();
    if (route.request().method() !== 'GET') return route.fallback();
    if (!cdnFiles.has(url)) cdnFiles.set(url, cdnDownload(route));
    try { await route.fulfill(await cdnFiles.get(url)); }
    catch (e) {
      cdnFiles.delete(url);   // the next page tries again
      console.log(`  (could not download ${url}: ${String(e && e.message || e).split('\n')[0]})`);
      await route.abort().catch(() => {});
    }
  });
}

// RUDY_BROWSER=webkit runs the UI tests in WebKit — Safari's engine, the closest Playwright gets to the team's iPhones
// (not iOS itself). Default chromium; PW_CHROMIUM = a Chromium binary to use instead of Playwright's.
const BROWSER = (process.env.RUDY_BROWSER || 'chromium').toLowerCase();
async function launch() {
  const pw = require('playwright');
  if (BROWSER !== 'chromium' && BROWSER !== 'webkit') throw new Error('RUDY_BROWSER must be chromium or webkit, not ' + BROWSER);
  const b = BROWSER === 'webkit' ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  console.log(`(${BROWSER} ${b.version()})`);
  return b;
}

// Collects a page's errors (uncaught exceptions). One notice is left out: the tests open index.html as a file, from
// which no browser lets a page fetch its own files (version.json) — the app catches that, and on the real site (https)
// the request works — but WebKit still reports it as a page error ("…/version.json?_=… due to access control checks.").
// Only that notice, and only for a file next to the index.html under test; everything else counts. WebKit gives the
// same notice for a request the tests block on purpose (Firebase, the AI, the weather service — BLOCK above) when the
// page runs from a web server with the service worker (update.test.js); that notice is left out too.
const OWN_FILE_NOTICE = new RegExp(path.dirname(INDEX).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/\\S* due to access control checks\\.$');
const BLOCKED_NOTICE = m => / due to access control checks\.$/.test(m) && BLOCK.test(m);
function watchErrors(p) {
  const errors = [];
  p.on('pageerror', e => { if (!OWN_FILE_NOTICE.test(e.message) && !BLOCKED_NOTICE(e.message)) errors.push(e.message); });
  return errors;
}

// Made-up team. The worker's name has markup in it on purpose: it must always show as text.
// These fixtures may choose their own look so the tests for other themes stay meaningful.
const ADMIN = { id: 'a1', name: 'แอดมิน ทดสอบ', email: 'admin@example.com', role: 'admin', dept: 'ทั่วไป', teamLook: 'self' };
const WORKER = { id: 'u2', name: 'สมชาย <b>ทดลอง</b>', email: 'worker@example.com', role: 'employee', dept: 'Farm', teamLook: 'self' };
const WORKER2 = { id: 'u3', name: 'Test Three', email: 'three@example.com', role: 'employee', dept: '', teamLook: 'self' };

// Personal settings on a device before the team switched to the classic sky.
// Startup and update tests use these preferences without an admin exception.
// The iPhone look's live sky has its own checks in ui/home-header.test.js.
const LOOK = { tt_ui: 'corp', tt_sky: '0', tt_dark: 'dark', rudy_ios: '1', rudy_fab_hint: '1', rudy_live_sky: '0' };

// Opens index.html signed in as `user` with `records` and `employees`, Firebase offline. Returns { ctx, p, errors }.
async function openApp(browser, o) {
  o = Object.assign({ width: 375, height: 812, time: '2026-11-28T19:19:00+02:00', user: WORKER,
    employees: [ADMIN, WORKER, WORKER2], records: [], storage: {}, settle: 4000 }, o || {});
  const ctx = await browser.newContext({ viewport: { width: o.width, height: o.height }, deviceScaleFactor: o.dpr || 1, timezoneId: o.tz || 'Asia/Jerusalem' });
  await guardNetwork(ctx, { three: o.three });
  await ctx.clock.install({ time: new Date(o.time) });
  if (!o.fixedClock) await ctx.clock.resume();
  const p = await ctx.newPage(); const errors = watchErrors(p);
  const device = o.fresh ? {} : { ...LOOK };
  if (!o.fresh && o.user.teamLook) device.rudy_team_look = o.user.teamLook;
  Object.assign(device, o.storage);
  await p.addInitScript(s => { Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)); }, device);
  if (o.init) await p.addInitScript(o.init);   // a test's own script, run before the app's
  await p.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });   // a ceiling: 3 tries of a hung CDN download
  await p.waitForFunction(() => typeof initApp === 'function' && typeof db !== 'undefined', null, { timeout: 30000 });
  await p.evaluate(({ emps, uid, recs }) => {
    try { db.goOffline(); } catch (_) {}
    employees = emps; curUser = emps.find(e => e.id === uid); records = recs;
    document.querySelectorAll('#init-overlay,#cinema-splash').forEach(e => e.remove());
    document.getElementById('login-screen').style.display = 'none'; document.getElementById('app-shell').style.display = 'block';
    const cs = document.createElement('style');
    cs.textContent = '#login-screen,#ai-fab,#rb-mic,#rb-bubble,#rudy-offline-banner,#toast-container,.toast{display:none!important}';
    document.head.appendChild(cs);
    initApp();
  }, { emps: o.employees, uid: o.user.id, recs: o.records });
  await p.waitForTimeout(o.settle);
  return { ctx, p, errors };
}

// A month of made-up sessions for one person: every day but Saturday up to `toDay`, `sessions` like [['05:52','12:20'],
// ['12:57','19:07']]; `skip` days missing; `late` days flagged late.
function monthRecords(empId, ym, toDay, sessions, opt = {}) {
  const out = []; const skip = new Set(opt.skip || []), late = new Set(opt.late || []);
  for (let d = 1; d <= toDay; d++) {
    const date = `${ym}-${String(d).padStart(2, '0')}`;
    if (new Date(date + 'T12:00:00').getDay() === 6 || skip.has(d)) continue;
    sessions.forEach(([a, b], i) => out.push({ id: `${empId}-${d}-${i}`, empId, date, checkIn: a, checkOut: b, otMin: 0, isLate: i === 0 && late.has(d), note: '' }));
  }
  return out;
}

module.exports = { ROOT, INDEX, APP_URL, BROWSER, watchErrors, guardNetwork, ok, section, finish, crash, near, regionSource, loadRegions, launch,
  openApp, monthRecords, ADMIN, WORKER, WORKER2, LOOK, BLOCK, FB_WS };
