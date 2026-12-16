// Check-in / check-out with the real buttons (Firebase offline: the app's own local writes stand in for the server).
// A split day with the slide-to-act thumb on a phone set to Bangkok time (times must still be Israel time), a double
// tap, late at 06:05 but not at 06:00, a tap while the data is still loading, and yesterday left open.
'use strict';
const { ok, section, finish, crash, launch, watchErrors, guardNetwork, APP_URL } = require('../lib/harness');

const U = { id: 'u1', name: 'สมชาย ทดลอง', email: 'worker@example.com', role: 'employee' };
const D = '2026-11-08', Y = '2026-11-07';   // Sun 8 Nov 2026 (Israel winter time, UTC+2); Sat 7 Nov

async function boot(b, at, seed, tz = 'Asia/Jerusalem') {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: tz, reducedMotion: seed ? 'no-preference' : 'reduce' });
  await guardNetwork(ctx);
  await ctx.addInitScript(() => { localStorage.setItem('tt_ui', 'corp'); localStorage.setItem('tt_sky', '0'); localStorage.setItem('tt_dark', 'light'); });
  const p = await ctx.newPage(), errors = watchErrors(p), toasts = [];
  await p.exposeFunction('__toast', t => toasts.push(t));
  if (seed) await p.clock.setFixedTime(new Date(at));
  else {
    // The app falls back to local records after 8 s offline. Keep the pending
    // tap inside that window even if software rendering stalls a test runner.
    await p.clock.install({ time: new Date(Date.parse(at) - 60000) });
    await p.clock.pauseAt(new Date(at));
  }
  // the readiness guard (Phase E) starts 0.8 s after the page loads; in real use sign-in takes longer, so the guard is
  // always up before the app starts — wait for it the same way
  // (ceilings, not waits: 3 tries of a hung CDN download — see guardNetwork; a page that never loads then fails here,
  // at "await guard", instead of ending the run as an unhandled rejection while goto is still waiting)
  const guard = p.waitForEvent('console', { predicate: m => /Readiness Guard active/.test(m.text()), timeout: 60000 });
  guard.catch(() => {});
  await p.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (!seed) await p.clock.fastForward(1000);  // install the guard
  await guard;
  await p.waitForFunction(() => typeof initApp === 'function' && typeof db !== 'undefined', null, { timeout: 30000 });
  await p.evaluate(([u, seed]) => {
    db.goOffline();
    const st = showToast; window.showToast = showToast = function (m) { try { window.__toast(String(m)); } catch (_) {} return st.apply(this, arguments); };
    employees = [u]; curUser = u;
    document.querySelectorAll('#init-overlay,#cinema-splash').forEach(e => e.remove());
    document.getElementById('login-screen').style.display = 'none'; document.getElementById('app-shell').style.display = 'block';
    initApp(); setupRealtimeListeners();
    const cs = document.createElement('style'); cs.textContent = '#login-screen{display:none!important}'; document.head.appendChild(cs);
    if (seed) db.ref('records').set(seed).catch(() => {});
  }, [U, seed]);
  if (seed) await p.waitForFunction(() => !document.body.classList.contains('ckg-not-ready'), null, { polling: 100 });
  return { ctx, p, errors, toasts };
}
const st = p => p.evaluate(() => ({
  recs: records.filter(r => r.empId === curUser.id).map(r => `${r.date} ${r.checkIn}-${r.checkOut || 'OPEN'}${r.isLate ? ' LATE' : ''}${r.otMin ? ' ot' + r.otMin : ''}`).sort(),
  inDis: document.getElementById('btn-in').disabled, outDis: document.getElementById('btn-out').disabled,
  slider: (document.getElementById('slide-label') || {}).textContent, ready: !document.body.classList.contains('ckg-not-ready'),
  hint: (document.getElementById('ckg-hint') || {}).textContent || '',
}));
const at = (p, iso) => p.clock.setFixedTime(new Date(iso));
async function slide(p) {   // a real pointer drag on the slide-to-act thumb
  // The classic sky and the returning thumb can share a slow software renderer.
  // Only measure once the thumb is back at the start and can receive the next drag.
  await p.waitForFunction(() => {
    const thumb = document.getElementById('slide-thumb'), track = document.getElementById('slide-action');
    const r = thumb.getBoundingClientRect();
    return Math.abs(r.left - track.getBoundingClientRect().left) < 7 &&
      !thumb.getAnimations().some(a => a.transitionProperty === 'transform' && a.playState === 'running') &&
      thumb.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }, null, { polling: 100 });
  const th = await p.locator('#slide-thumb').boundingBox(), tr = await p.locator('#slide-action').boundingBox();
  if (!th || !tr) return false;
  await p.mouse.move(th.x + th.width / 2, th.y + th.height / 2); await p.mouse.down();
  for (let i = 1; i <= 12; i++) { await p.mouse.move(th.x + th.width / 2 + tr.width * i / 12, th.y + th.height / 2); await p.waitForTimeout(16); }
  await p.mouse.up(); await p.waitForTimeout(500); return true;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const b = await launch();

  section('a split day with the slider, phone on Bangkok time');
  { const { ctx, p, errors, toasts } = await boot(b, D + 'T05:52:10+02:00', {}, 'Asia/Bangkok');
    ok(await p.evaluate(() => document.body.matches('.sky:not(.lg):not(.corp)') && window.__rudyLock === 'sky'),
      'the team sky is active despite an old corporate preference');
    let s = await st(p);
    ok(same(s.recs, []) && !s.inDis && s.outDis && s.slider === 'เลื่อนเพื่อเข้างาน' && s.ready, 'start: nothing yet, check-in ready');
    ok(await slide(p), 'slide → check in'); s = await st(p);
    ok(same(s.recs, [D + ' 05:52-OPEN']) && s.inDis && !s.outDis && s.slider === 'เลื่อนเพื่อออกงาน', 'in at 05:52 Israel time (the phone shows 10:52 Bangkok)');
    await at(p, D + 'T05:52:11+02:00'); await p.evaluate(() => { document.getElementById('btn-in').click(); document.getElementById('btn-in').click(); }); await p.waitForTimeout(400);
    ok(same((await st(p)).recs, [D + ' 05:52-OPEN']), 'a double tap does not add another session');
    await at(p, D + 'T12:20:00+02:00'); await slide(p); s = await st(p);
    ok(same(s.recs, [D + ' 05:52-12:20']) && !s.inDis && s.outDis, 'out for lunch at 12:20');
    await at(p, D + 'T12:57:00+02:00'); await slide(p); s = await st(p);
    ok(same(s.recs, [D + ' 05:52-12:20', D + ' 12:57-OPEN']), 'back at 12:57');
    await at(p, D + 'T18:32:00+02:00'); await slide(p); s = await st(p);
    ok(same(s.recs, [D + ' 05:52-12:20', D + ' 12:57-18:32 ot56']), 'out at 18:32: the day\'s OT (56 min) is stored on the last session');
    ok(toasts.length === 4 && /^เข้างาน 05:52/.test(toasts[0]) && /^ออกงาน 12:20/.test(toasts[1]) && /^เข้างาน 12:57/.test(toasts[2]) && /^ออกงาน 18:32/.test(toasts[3]) && /OT/.test(toasts[3]),
      'messages: ' + toasts.join(' | '));
    ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close(); }

  section('late or not');
  { let { ctx, p, errors } = await boot(b, D + 'T06:00:40+02:00', {});
    await p.evaluate(() => document.getElementById('btn-in').click()); await p.waitForTimeout(300);
    ok(same((await st(p)).recs, [D + ' 06:00-OPEN']), '06:00 is on time'); await ctx.close();
    ({ ctx, p, errors } = await boot(b, D + 'T06:05:00+02:00', {}));
    await p.evaluate(() => document.getElementById('btn-in').click()); await p.waitForTimeout(300);
    ok(same((await st(p)).recs, [D + ' 06:05-OPEN LATE']), '06:05 is late');
    ok(errors.length === 0, 'no page errors'); await ctx.close(); }

  section('a tap while the data is still loading');
  { const { ctx, p, errors, toasts } = await boot(b, D + 'T05:58:30+02:00', null);
    let s = await st(p); ok(!s.ready && same(s.recs, []), 'data not loaded yet: not ready');
    await p.evaluate(() => document.getElementById('btn-in').click()); await p.clock.fastForward(400); s = await st(p);
    ok(same(s.recs, []) && /กำลังบันทึกเข้างาน/.test(s.slider) && /อัตโนมัติ/.test(s.hint), 'the tap is kept: "จะเข้างานให้อัตโนมัติเมื่อข้อมูลโหลดเสร็จ"');
    await p.clock.fastForward(4600);  // 05:58:36 Israel time, 6 s after opening
    await p.evaluate(() => { db.ref('records').set({}).catch(() => {}); });
    await p.clock.runFor(1200); s = await st(p);
    ok(s.ready && same(s.recs, [D + ' 05:58-OPEN']) && toasts.length === 1, 'data arrives → checked in at 05:58, once');
    ok(errors.length === 0, 'no page errors'); await ctx.close(); }

  section('yesterday left open');
  { const T = Date.parse(Y + 'T05:50:00+02:00');
    const { ctx, p, errors } = await boot(b, D + 'T05:55:00+02:00', { R9: { id: 'R9', empId: U.id, date: Y, checkIn: '05:50', checkInTs: T, checkOut: null, checkOutTs: null, isLate: false, otMin: 0, note: '', lastEditedTs: T } });
    let s = await st(p); ok(same(s.recs, [Y + ' 05:50-OPEN']) && !s.inDis && s.outDis, 'yesterday still open: today can still check in');
    await p.evaluate(() => document.getElementById('btn-in').click()); await p.waitForTimeout(400); s = await st(p);
    ok(same(s.recs, [Y + ' 05:50-OPEN', D + ' 05:55-OPEN']) && s.inDis && !s.outDis, 'checked in today at 05:55');
    await at(p, D + 'T14:05:00+02:00'); await p.evaluate(() => document.getElementById('btn-out').click()); await p.waitForTimeout(400); s = await st(p);
    ok(same(s.recs, [Y + ' 05:50-OPEN', D + ' 05:55-14:05']), 'check-out closes today\'s session, not yesterday\'s');
    ok(errors.length === 0, 'no page errors'); await ctx.close(); }

  await b.close();
})().catch(crash).finally(finish);
