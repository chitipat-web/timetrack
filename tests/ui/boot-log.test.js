// The open-time log (v451): each page load (a cold open) keeps one line — when the page had arrived, was ready, sign-in
// was restored, the app came on screen and the data had arrived — last 10, on this phone only, listed under
// Settings → สถานะระบบ → "เวลาเปิดแอพ". It only listens. In the tests Firebase is never reached, so the user is signed
// out: the line is kept once the app is on screen, without data. The recording is checked with the real clock (the
// harness's fake clock empties the browser's own timing entries); the list in Settings from a stored line.
// These opens come from a small web server, as on the real site: for a page opened as a file, Chromium gives a reload an
// older copy of localStorage about one time in four (a bare test page, Dec 2026: 162 of 735 as a file, 0 of 1,306 over
// http), and the log then lost its first line — on GitHub on 4 and 22 Dec.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { ok, section, finish, crash, launch, openApp, guardNetwork, watchErrors, INDEX, LOOK, WORKER } = require('../lib/harness');

const SITE = path.dirname(INDEX), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = u === '/' ? INDEX : path.join(SITE, u);
  fs.readFile(f, (err, data) => {
    if (err || !f.startsWith(SITE)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(data);
  });
});

const LOG = p => p.evaluate(() => (window.rudyBootLog ? rudyBootLog() : []));
const waitLen = (p, n, ms) => p.waitForFunction(n => (window.rudyBootLog ? rudyBootLog() : []).length >= n, n, { timeout: ms }).then(() => true, () => false);
async function rawOpen(b) {   // the app as it starts on a phone: no fake clock, the loading screen runs its course
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Jerusalem', serviceWorkers: 'block' });
  await guardNetwork(ctx);
  await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)); } }, LOOK);
  const p = await ctx.newPage(), errors = watchErrors(p);
  await p.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForFunction(() => !!window.rudyBootLog, null, { timeout: 30000 });
  return { ctx, p, errors };
}
// Reload. WebKit refuses every file the old page asks for between the reload being sent and the new page arriving, and
// reports it as a page error ("…/sfx/checkin.mp3 due to access control checks."): the app loads its sounds 4 s after a
// load, about when these reloads come. Only that notice, for a file of this server, and only from that moment is left out.
async function reload(p, errors) {
  const n = errors.length; await p.reload({ waitUntil: 'domcontentloaded' });
  const own = new RegExp(`127\\.0\\.0\\.1:${server.address().port}/\\S* due to access control checks\\.$`);
  errors.push(...errors.splice(n).filter(m => !own.test(m)));
}

let b;
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  b = await launch();

  section('a cold open is recorded');
  let { ctx, p, errors } = await rawOpen(b);
  const V = await p.evaluate(() => APP_VERSION);
  ok(await waitLen(p, 1, 35000), 'one line kept for this open');
  let log = await LOG(p), e = log[0] || {};
  ok(log.length === 1 && e.v === V && e.html > 0 && e.dcl >= e.html && e.auth > 0 && e.user === 0 && e.shown > 3000 && e.shown >= e.dcl && e.data == null,
    `the page arrived, was ready, sign-in answered (signed out), the app came on screen after the loading screen; no data while signed out ${JSON.stringify(e)}`);

  // the next open goes on top; the stored list survives
  await reload(p, errors);
  ok(await waitLen(p, 2, 35000), 'the next open adds a second line');
  log = await LOG(p);
  ok(log.length === 2 && log[0].t > log[1].t && log[0].html > 0 && log[0].shown > 3000, `newest first ${JSON.stringify(log[0])}`);

  // only the last 10 are kept
  await p.evaluate(() => { const l = JSON.parse(localStorage.getItem('tt_boot_log')); for (let i = 0; i < 12; i++) l.push(Object.assign({}, l[1], { t: l[1].t - (i + 1) * 60000 })); localStorage.setItem('tt_boot_log', JSON.stringify(l)); });
  const before = await p.evaluate(() => JSON.parse(localStorage.getItem('tt_boot_log'))[0].t);
  await reload(p, errors);
  await p.waitForFunction(t => window.rudyBootLog && rudyBootLog()[0] && rudyBootLog()[0].t > t, before, { timeout: 35000 }).catch(() => {});
  log = await LOG(p);
  ok(log.length === 10 && log[0].t > before && log.slice(1).every(x => x.t <= before), `with 14 stored, the new open is on top and 10 are kept (${log.length})`);
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();

  section('Settings → สถานะระบบ → เวลาเปิดแอพ');
  const T = Date.parse('2026-12-05T06:01:00+02:00');
  const stored = [{ t: T, v: 'v451', html: 412, dcl: 1230, auth: 2104, user: 1, shown: 4630, data: 2980 },
    { t: T - 3600000, v: 'v451', html: 390, dcl: 1190, auth: 960, user: 0, shown: 4510 }];
  ({ ctx, p, errors } = await openApp(b, { user: WORKER, settle: 1500, storage: { tt_boot_log: JSON.stringify(stored) } }));
  await p.evaluate(() => showPage('settings', document.querySelector('.nav-btn[data-page="settings"]')));
  await p.waitForFunction(() => !!document.querySelector('#page-settings.active'), null, { timeout: 30000 });
  await p.waitForTimeout(400);
  const row = await p.evaluate(() => { const b = document.getElementById('boot-log-btn'); return { ios: b.classList.contains('ios-act'), text: b.textContent.trim(), shown: getComputedStyle(b).display !== 'none' }; });
  ok(row.shown && row.ios && row.text === 'เวลาเปิดแอพ', `an iPhone-style row like the ones beside it ${JSON.stringify(row)}`);
  await p.locator('#boot-log-btn').click();
  const out = await p.evaluate(() => { const o = document.getElementById('boot-log-out'); return { on: getComputedStyle(o).display !== 'none', text: o.innerText.replace(/\s+/g, ' ') }; });
  ok(out.on && /เปิดแอพ \d+ ครั้งล่าสุด \(เครื่องนี้\)/.test(out.text) &&
    out.text.includes('06:01 · v451 · หน้าโหลดมา 0.4 · พร้อม 1.2 · ล็อกอิน 2.1 · เห็นแอพ 4.6 · ข้อมูลมา 3.0') &&
    out.text.includes('05:01 · v451 · หน้าโหลดมา 0.4 · พร้อม 1.2 · ล็อกอิน ไม่ได้ล็อกอิน · เห็นแอพ 4.5 · ข้อมูลมา –') &&
    !/undefined|NaN|null/.test(out.text), `tapping it lists the opens in Israel time, in seconds: "${out.text.slice(0, 230)}"`);
  await p.locator('#boot-log-btn').click();
  ok(await p.evaluate(() => getComputedStyle(document.getElementById('boot-log-out')).display === 'none'), 'tapping again hides it');
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();

  section('leaving the app before it is on screen');
  ({ ctx, p, errors } = await rawOpen(b));
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  log = await LOG(p);
  ok(log.length === 1 && log[0].dcl > 0 && log[0].shown == null, `what there is, is kept (not on screen yet) ${JSON.stringify(log[0])}`);
  await p.waitForTimeout(6500);   // the loading screen fades later: still one line for this open
  ok((await LOG(p)).length === 1, 'and only once for this open');
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();
})().catch(crash).finally(async () => { if (b) await b.close().catch(() => {}); server.close(); finish(); });
