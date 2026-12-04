// The home clock card and the pull-to-refresh note (v454 → v455). In the glass + sky look the card's texts are larger —
// the date under the clock 14px (an older !important rule had kept it at 11px after v454 asked for 14px); in the iPhone
// look that date stays hidden. A pull-to-refresh shows one "รีเฟรชแล้ว ✓" note at the top of the screen, never over the
// check-in slider (the shared toast sits just above the tab bar), even though three pull-to-refresh handlers run.
'use strict';
const { ok, section, finish, crash, launch, openApp, BROWSER, WORKER } = require('../lib/harness');

const AT = '2026-12-04T06:22:00+02:00';
const GLASS = { tt_ui: 'glass', rudy_ios: '0', tt_sky: '1', tt_clock_face: 'analog' };
const card = p => p.evaluate(() => {
  const g = s => { const e = document.querySelector('#page-home #clock-hero ' + s); if (!e) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    return { fs: cs.fontSize, fw: cs.fontWeight, shown: r.height > 0, over: e.scrollWidth > e.clientWidth + 1 || r.right > innerWidth }; };
  return { date: g('.clock-date'), loc: g('.hq-clock-loc'), slide: g('#slide-label'), wide: document.documentElement.scrollWidth > innerWidth + 1 };
});
const note = p => p.evaluate(() => {
  const d = document.getElementById('ptr-done'), s = document.getElementById('slide-action'), t = document.getElementById('toast');
  const r = d && d.getBoundingClientRect(), sr = s && s.getBoundingClientRect();
  return { n: document.querySelectorAll('#ptr-done').length, show: !!d && d.classList.contains('show'), text: d ? d.textContent : '',
    top: r ? Math.round(r.top) : null, bottom: r ? Math.round(r.bottom) : null, slideTop: sr ? Math.round(sr.top) : null,
    toast: t && /\bshow\b/.test(t.className) ? t.textContent : '' };
});

let b;
(async () => {
  b = await launch();

  section('the clock card');
  for (const w of [390, 320]) {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, width: w, time: AT, storage: GLASS, settle: 2500 });
    const f = await card(p);
    ok(f.date && f.date.shown && f.date.fs === '14px' && !f.date.over && !f.wide, `glass + sky, ${w} wide: the date under the clock is 14px, on one line ${JSON.stringify(f.date)}`);
    ok(f.loc.fs === '14px' && +f.loc.fw >= 600 && f.slide.fs === '16px' && !f.loc.over, `the place line 14px bold, the slider label 16px ${JSON.stringify([f.loc, f.slide])}`);
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
  {
    const { ctx, p } = await openApp(b, { user: WORKER, time: AT, settle: 2500 });   // the iPhone look
    const f = await card(p);
    ok(f.date && !f.date.shown, 'the iPhone look: the date under the clock stays hidden, as before');
    await ctx.close();
  }

  section('the pull-to-refresh note');
  {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: AT, storage: GLASS, settle: 2500 });
    await p.evaluate(() => { rudyRefreshDone(); rudyRefreshDone(); });
    await p.waitForTimeout(450);
    let n = await note(p);
    ok(n.n === 1 && n.show && n.text === 'รีเฟรชแล้ว ✓' && n.top >= 0 && n.bottom < n.slideTop && !n.toast,
      `one note, at the top — above the check-in slider; the shared toast stays quiet ${JSON.stringify(n)}`);
    await p.waitForTimeout(1800);
    ok(!(await note(p)).show, 'it goes away after about 2 s');
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
  if (BROWSER === 'chromium') {   // a real pull with a finger (Chromium's touch input); WebKit here has none
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: AT, storage: GLASS, settle: 2500 });
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y }] });
    await touch('touchStart', 110);
    for (const y of [130, 160, 200, 240, 280, 320]) { await touch('touchMove', y); await p.waitForTimeout(30); }
    await touch('touchEnd', 320);
    await p.waitForTimeout(1500);   // the handlers report after 0.8 and 1.1 s
    const n = await note(p);
    ok(n.n === 1 && n.show && n.bottom < n.slideTop && !/รีเฟรชแล้ว/.test(n.toast), `a real pull: one "รีเฟรชแล้ว ✓" at the top, none over the slider ${JSON.stringify(n)}`);
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
})().catch(crash).finally(async () => { if (b) await b.close().catch(() => {}); finish(); });
