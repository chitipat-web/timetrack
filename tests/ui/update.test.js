// The app must never reload itself after a deploy (v444) — an unexpected reload is a white screen and a second
// 3–8 s start on an iPhone. A local web server with a copy of the app and its real service worker (the other UI tests
// open index.html as a file, where no service worker runs); Firebase, the AI and the weather service blocked as always.
//  A: the app is opened after a deploy and gets the new index.html (the worker serves it network-first); then its own
//     update check finds the new worker: the worker takes over, and nothing else happens — one page load.
//  B: the app is open while the next deploy lands — no reload; the "มีเวอร์ชันใหม่" banner instead, and tapping it
//     loads the new version.
//  C (v453): a weak signal — the page takes 12 s to come: the worker opens the saved page after its 3 s wait instead
//     of a long blank screen, and the slow answer, when it arrives, refreshes the saved page for the next open. In a
//     fresh profile: B's banner tap ends with forceFullUpdate (all caches deleted, the worker unregistered), after
//     which whether a worker with a saved page is in place depends on timing.
// (Before v444 the app reloaded itself in both — in A for nothing, as it already ran the new version.)
// WebKit (Safari's engine) may keep a new worker waiting while the app is open — then nothing takes over and nothing
// can reload; the banner comes from the app's version.json check (every 5 min, and when the app comes back to the
// screen), which B also exercises. The takeover itself is required only in Chromium.
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { ok, section, finish, crash, launch, watchErrors, guardNetwork, INDEX, LOOK, BROWSER, BLOCK } = require('../lib/harness');

const SRC = path.dirname(INDEX), SITE = fs.mkdtempSync(path.join(os.tmpdir(), 'rudy-update-'));
// Serve the same sky image and precached sounds as the PWA, including on a slow reopen.
for (const f of ['index.html', 'sw.js', 'version.json', 'manifest.json', 'icon-192.png', 'icon-512.png', 'weather-terrain-v471.webp'])
  fs.copyFileSync(path.join(SRC, f), path.join(SITE, f));
fs.cpSync(path.join(SRC, 'sfx'), path.join(SITE, 'sfx'), { recursive: true });
const V0 = JSON.parse(fs.readFileSync(path.join(SITE, 'version.json'), 'utf8')).version;   // e.g. 'v444'
const next = v => 'v' + (parseInt(v.slice(1), 10) + 1);
function bump(files, from, to) {   // what a push to main does to these files: every place of the version → the new one
  const re = new RegExp('\\b' + from + '\\b', 'g');
  for (const f of files) { const p = path.join(SITE, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(re, to)); }
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
const SLOW = { page: 0 };   // C: ms the server waits before answering the page (a weak signal)
const server = http.createServer((req, res) => {
  const f = path.join(SITE, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  fs.readFile(f, (err, data) => {
    if (err || !f.startsWith(SITE)) { res.writeHead(404); return res.end(); }
    const send = () => { try { res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(data); } catch (_) {} };
    if (SLOW.page && f.endsWith('index.html')) setTimeout(send, SLOW.page); else send();
  });
});

// the version of the service worker in control (it answers GET_VERSION), '' when none
const workerVersion = p => p.evaluate(() => new Promise(res => {
  const c = navigator.serviceWorker && navigator.serviceWorker.controller; if (!c) return res('');
  const ch = new MessageChannel(); ch.port1.onmessage = e => res((e.data && e.data.version) || '');
  c.postMessage({ type: 'GET_VERSION' }, [ch.port2]); setTimeout(() => res(''), 2000);
})).catch(() => '');
async function waitWorker(p, v, ms = 25000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await p.waitForTimeout(500)) if (await workerVersion(p) === v) return true;
  return false;
}
const checkForUpdate = p => p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r && r.update())).catch(() => {});
async function takesOver(p, v) {
  const t = await waitWorker(p, v, BROWSER === 'webkit' ? 12000 : 25000);
  if (!t && BROWSER === 'webkit') console.log(`  · WebKit kept the new worker (${v}) waiting while the app is open — no takeover`);
  else ok(t, `the new service worker (${v}) takes over`);
}
// what iOS does when the app comes back to the screen (the app then checks version.json)
const backOnScreen = p => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))).catch(() => {});

let b;
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const URL0 = `http://127.0.0.1:${server.address().port}/`;
  b = await launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Jerusalem' });
  await guardNetwork(ctx);
  await ctx.addInitScript(s => { Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)); }, LOOK);
  const open = async () => {   // a tab that records the version running at each page load
    const p = await ctx.newPage(), errors = watchErrors(p), loads = [], dropped = []; p.on('requestfailed', q => { if (/context closed/.test((q.failure() || {}).errorText || '')) dropped.push(q.url()); });
    p.on('load', () => { loads.push(p.evaluate(() => typeof APP_VERSION !== 'undefined' ? APP_VERSION : '?').catch(() => '?')); });
    return { p, errors, dropped, versions: () => Promise.all(loads) };
  };

  section(`first visit (${V0}): the service worker installs`);
  let s = await open();
  await s.p.goto(URL0);
  const controlled = await waitWorker(s.p, V0);
  if (!controlled && BROWSER === 'webkit') {
    // Playwright's WebKit on Linux may not run service workers; the update code is the same JavaScript in every
    // browser and is checked in the Chromium run.
    ok(true, 'no service worker in this WebKit build — the update test runs in the Chromium job');
    return;
  }
  ok(controlled, `the app's service worker is in control (${V0})`);
  await s.p.close();

  section('A: the app is opened after a deploy');
  const vA = next(V0);
  bump(['index.html', 'version.json'], V0, vA);   // the page arrives first…
  s = await open();
  await s.p.goto(URL0);
  await s.p.waitForTimeout(2000);
  bump(['sw.js'], V0, vA);                       // …then the app's own update check finds the new worker
  await checkForUpdate(s.p);
  await takesOver(s.p, vA);
  await s.p.waitForTimeout(4000);                 // the old code reloaded ~1 s after the takeover
  let v = await s.versions();
  ok(v.length === 1 && v[0] === vA, `runs ${vA}, one page load — no reload (${JSON.stringify(v)})`);

  section('B: the app is open while the next deploy lands');
  const vB = next(vA);
  bump(['index.html', 'version.json', 'sw.js'], vA, vB);
  await checkForUpdate(s.p);                      // its 30-minute check
  await takesOver(s.p, vB);
  await backOnScreen(s.p);                        // and its version.json check
  await s.p.waitForTimeout(4000);
  v = await s.versions();
  ok(v.length === 1, `no reload while the app is in use (${JSON.stringify(v)})`);
  const banner = await s.p.locator('#update-banner').textContent({ timeout: 5000 }).catch(() => '');
  ok(banner.includes('มีเวอร์ชันใหม่ ' + vB), `the update banner: "${banner.trim()}"`);
  if (banner) {
    await s.p.locator('#update-banner').click({ position: { x: 60, y: 20 } });   // the text, not the ✕
    for (const t0 = Date.now(); (await s.versions()).length < 2 && Date.now() - t0 < 20000;) await new Promise(r => setTimeout(r, 300));
    v = await s.versions();
    ok(v.length === 2 && v[1] === vB, `tapping it loads ${vB} (${JSON.stringify(v)})`);
    await s.p.waitForFunction(() => document.querySelector('.sky-terrain')?.naturalWidth > 0);
    ok(await s.p.evaluate(() => window.__rudyLock === 'sky' && document.body.matches('.sky:not(.lg):not(.corp)')),
      'the updated PWA shows the team sky on a device with an old iPhone preference');
  }

  // When the new worker takes over, WebKit drops what the old one was still passing on and reports it as two page errors
  // (about 1 run in 10 on a busy machine; on v479 as well). Left out only when every request dropped so was to a service
  // the tests block anyway — Firebase's own retry, seen in the failed requests; a file of the app still counts.
  const blockedOnly = s.dropped.length > 0 && s.dropped.every(u => BLOCK.test(u));
  const errs = s.errors.filter(m => !(blockedOnly && /^(Service Worker context closed|Cannot load \S*\.)$/.test(m)));
  ok(!errs.length, 'no page errors ' + JSON.stringify([errs.slice(0, 3), s.dropped.map(u => u.slice(0, 60))]));
  await ctx.close();  // stop drawing the first device's sky before timing a separate profile

  section('C: a weak signal — the page takes 12 s to come');
  const ctxC = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Jerusalem' });
  await guardNetwork(ctxC);
  await ctxC.addInitScript(st => { Object.entries(st).forEach(([k, v]) => localStorage.setItem(k, v)); }, LOOK);
  const c = await ctxC.newPage(), cErrors = watchErrors(c);
  await c.goto(URL0);
  const saved = (await waitWorker(c, vB)) && await c.reload({ waitUntil: 'load' }).then(() => c.waitForFunction(async () =>
    !!navigator.serviceWorker.controller && !!(await caches.match('./')), null, { timeout: 20000, polling: 500 })).then(() => true, () => false);
  if (!saved && BROWSER === 'webkit') console.log('  · the worker did not take control here — skipped');
  else if (!saved) ok(false, 'a fresh visit: the worker takes control and keeps the page');
  else {
    const vC = next(vB);
    bump(['index.html', 'version.json'], vB, vC);   // a newer page, slow to come
    SLOW.page = 12000;
    let t0 = Date.now();
    await c.reload({ waitUntil: 'domcontentloaded', timeout: 40000 });
    let took = Date.now() - t0, run = await c.evaluate(() => APP_VERSION);
    ok(took < 8000 && run === vB, `the saved page (${run}) opens in ${(took / 1000).toFixed(1)} s, not after the 12 s wait`);
    await c.waitForTimeout(12000);                  // meanwhile the slow answer arrives and refreshes the saved page
    t0 = Date.now();
    await c.reload({ waitUntil: 'domcontentloaded', timeout: 40000 });
    took = Date.now() - t0; run = await c.evaluate(() => APP_VERSION);
    ok(took < 8000 && run === vC, `the next open (still slow) gets ${run} in ${(took / 1000).toFixed(1)} s — the saved page was refreshed meanwhile`);
    SLOW.page = 0;
  }
  ok(!cErrors.length, 'no page errors ' + JSON.stringify(cErrors.slice(0, 3)));
  await ctxC.close();
})().catch(crash).finally(async () => {
  if (b) await b.close().catch(() => {});
  server.close(); fs.rmSync(SITE, { recursive: true, force: true });
  finish();
});
