// The home clock card and the pull-to-refresh note (v454 → v456). In the glass + sky look the card's texts are larger —
// the date under the clock 14px (an older !important rule had kept it at 11px after v454 asked for 14px); in the iPhone
// look that date stays hidden. In dark mode the card is glass — the sky shows through it (v456: v454 had made it a solid
// navy; the owner chose the clear glass back). The chosen clock face is kept with the account (v458), so clearing the
// phone's cache no longer brings back the digital face. A pull-to-refresh shows one "รีเฟรชแล้ว ✓" note at the top of the screen, never over the
// check-in slider (the shared toast sits just above the tab bar), even though three pull-to-refresh handlers run, and
// the note goes about 1.8 s after the last of them.
'use strict';
const { ok, section, finish, crash, launch, openApp, BROWSER, WORKER } = require('../lib/harness');

const AT = '2026-12-04T06:22:00+02:00';
const GLASS = { tt_ui: 'glass', rudy_ios: '0', tt_sky: '1', tt_clock_face: 'analog' };
// The card's own background: how opaque it is at most (its colour and any gradient in it), and how much of what is behind
// it comes through: a red, then a blue sheet put behind the page, and the card's own pixels read near its left edge (0 = a
// solid card, 1 = no card). Until v479 this looked for a backdrop blur in the CSS instead; that blur could never be seen.
const through = async p => {
  const seen = [];
  for (const c of ['#ff0000', '#0000ff']) {
    const at = await p.evaluate(c => {
      let d = document.getElementById('t-sheet'); if (!d) { d = document.createElement('div'); d.id = 't-sheet'; d.style.cssText = 'position:fixed;inset:0;z-index:0'; const pg = document.getElementById('page-home'); pg.parentNode.insertBefore(d, pg); }
      d.style.background = c; const r = document.querySelector('#page-home #clock-hero').getBoundingClientRect(); return { x: Math.round(r.left) + 6, y: Math.round(r.top + r.height / 2) };
    }, c);
    await p.waitForTimeout(120);
    const png = (await p.screenshot({ clip: { x: at.x, y: at.y, width: 2, height: 2 } })).toString('base64');
    seen.push(await p.evaluate(async b64 => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const k = document.createElement('canvas'); k.width = k.height = 2; const x = k.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(0, 0, 1, 1).data]; }, png));
  }
  await p.evaluate(() => document.getElementById('t-sheet').remove());
  return Math.round(Math.min(seen[0][0] - seen[1][0], seen[1][2] - seen[0][2]) / 2.55) / 100;
};
const glass = async p => Object.assign(await p.evaluate(() => {
  const cs = getComputedStyle(document.querySelector('#page-home #clock-hero'));
  const alphas = (cs.backgroundColor + ' ' + cs.backgroundImage).match(/rgba?\([^)]*\)/g) || [];
  const most = Math.max(0, ...alphas.map(c => { const v = c.match(/[\d.]+/g).map(Number); return c.startsWith('rgba') ? v[3] : 1; }));
  return { most, color: cs.backgroundColor, image: cs.backgroundImage.slice(0, 90) };
}), { through: await through(p) });
const card = p => p.evaluate(() => {
  const g = s => { const e = document.querySelector('#page-home #clock-hero ' + s); if (!e) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    return { fs: cs.fontSize, fw: cs.fontWeight, shown: r.height > 0, over: e.scrollWidth > e.clientWidth + 1 || r.right > innerWidth }; };
  return { date: g('.clock-date'), loc: g('.hq-clock-loc'), slide: g('#slide-label'), wide: document.documentElement.scrollWidth > innerWidth + 1 };
});
// The note is recorded inside the page as it happens, not looked at a moment later: on a busy CI runner more than 1.8 s
// once passed between a call and the look (meant to be 0.45 s), and the note had already gone. Each time it comes up:
// how many notes there are, its text, and where it rests (offsetTop leaves out its slide-in) against the check-in
// slider; when it goes (on the page's clock); and any shared toast saying "รีเฟรชแล้ว".
const watchNote = p => p.evaluate(() => {
  const rec = window.__ptrNote = { shows: [], calls: 0, at: null, hiddenAt: null, toasts: [] };   // calls: shown or re-shown (calls in one go count once)
  let shown = false;
  new MutationObserver(ms => {
    const d = document.getElementById('ptr-done'), t = document.getElementById('toast'), s = document.getElementById('slide-action');
    const hit = el => !!el && ms.some(m => { const e = m.target.nodeType === 1 ? m.target : m.target.parentNode;
      return e === el || el.contains(e) || [...m.addedNodes].includes(el); });
    if (hit(d)) {
      if (d.classList.contains('show')) {
        rec.calls++;
        if (!shown) rec.shows.push({ n: document.querySelectorAll('#ptr-done').length, text: d.textContent, top: d.offsetTop,
          bottom: d.offsetTop + d.offsetHeight, slideTop: s ? Math.round(s.getBoundingClientRect().top) : null });
        shown = true;
      } else if (shown) { shown = false; rec.hiddenAt = performance.now(); }
    }
    if (hit(t) && /\bshow\b/.test(t.className) && /รีเฟรชแล้ว/.test(t.textContent)) rec.toasts.push(t.textContent);
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
});
const noteGone = p => p.waitForFunction(() => window.__ptrNote.hiddenAt !== null, null, { timeout: 20000 }).catch(() => {});
const noteRec = p => p.evaluate(() => window.__ptrNote);
const atTop = s => s.n === 1 && s.text === 'รีเฟรชแล้ว ✓' && s.top >= 0 && s.bottom < s.slideTop;

let b;
(async () => {
  b = await launch();

  section('the clock card');
  for (const w of [390, 320]) {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, width: w, time: AT, storage: GLASS, settle: 2500 });
    const f = await card(p);
    ok(f.date && f.date.shown && f.date.fs === '14px' && !f.date.over && !f.wide, `glass + sky, ${w} wide: the date under the clock is 14px, on one line ${JSON.stringify(f.date)}`);
    ok(f.loc.fs === '14px' && +f.loc.fw >= 600 && f.slide.fs === '16px' && !f.loc.over, `the place line 14px bold, the slider label 16px ${JSON.stringify([f.loc, f.slide])}`);
    if (w === 390) {
      const g = await glass(p);
      ok(g.most <= 0.5 && g.through >= 0.4, `glass + sky, dark: the card is glass — the sky shows through (at most ${g.most} opaque; ${Math.round(g.through * 100)}% of what is behind it is seen) ${JSON.stringify(g)}`);
    }
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
  {
    const { ctx, p } = await openApp(b, { user: WORKER, time: AT, storage: Object.assign({}, GLASS, { tt_sky: '0' }), settle: 2500 });   // the glass look, no sky
    const g = await glass(p);
    ok(g.most <= 0.5 && g.through >= 0.4, `the glass look (no sky), dark: the card is glass too ${JSON.stringify(g)}`);
    await ctx.close();
  }
  {
    const { ctx, p } = await openApp(b, { user: WORKER, time: AT, settle: 2500 });   // the iPhone look
    const f = await card(p);
    ok(f.date && !f.date.shown, 'the iPhone look: the date under the clock stays hidden, as before');
    await ctx.close();
  }

  section('the clock face, kept with the account (v458)');
  {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: AT, storage: Object.assign({}, GLASS, { tt_clock_face: 'digital' }), settle: 2500 });
    const face = () => p.evaluate(() => document.getElementById('clock-hero').classList.contains('hq-face-analog') ? 'analog' : 'digital');
    const path = await p.evaluate(() => _isPersonalKey('tt_clock_face') ? _firebasePath('tt_clock_face') : null);
    ok(path === `userdata/${WORKER.id}/tt_clock_face`, `a chosen face is saved with the account, at ${path}`);
    await p.evaluate(() => _applyRemoteToLocal('tt_clock_face', 'analog'));   // what the cloud sync does when it arrives
    const a = await face();
    await p.evaluate(() => _applyRemoteToLocal('tt_clock_face', 'digital'));
    const d = await face();
    ok(a === 'analog' && d === 'digital', `the face kept with the account comes back on its own — after clearing the cache, on a new phone (${a}, then ${d})`);
    await p.evaluate(() => hqToggleFace());
    ok(await face() === 'analog' && await p.evaluate(() => localStorage.getItem('tt_clock_face')) === 'analog', 'สลับหน้าปัด still switches it');
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('the pull-to-refresh note');
  {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: AT, storage: GLASS, settle: 2500 });
    await watchNote(p);
    // `at` is read just before the calls: reading the page's (Playwright) clock also brings it up to date, so the note's
    // 1.8 s timer counts from the same moment (a timer set on a clock not read for a while would start a little early).
    await p.evaluate(() => { window.__ptrNote.at = performance.now(); rudyRefreshDone(); rudyRefreshDone(); });
    let r = await noteRec(p);
    ok(r.shows.length === 1 && atTop(r.shows[0]) && !r.toasts.length,
      `one note, at the top — above the check-in slider; the shared toast stays quiet ${JSON.stringify(r)}`);
    await noteGone(p);
    r = await noteRec(p);
    const gone = r.hiddenAt === null ? null : Math.round(r.hiddenAt - r.at);
    ok(gone >= 1700 && gone < 10000, `it goes away about 1.8 s after the call (${gone} ms on the page's clock)`);
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
  if (BROWSER === 'chromium') {   // a real pull with a finger (Chromium's touch input); WebKit here has none
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: AT, storage: GLASS, settle: 2500 });
    await watchNote(p);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 200, y }] });
    await touch('touchStart', 110);
    for (const y of [130, 160, 200, 240, 280, 320]) { await touch('touchMove', y); await p.waitForTimeout(30); }
    await touch('touchEnd', 320);
    await noteGone(p);   // the handlers report 0.8 and 1.1 s after the finger lifts; the note goes 1.8 s after the last
    const r = Object.assign({ notes: await p.evaluate(() => document.querySelectorAll('#ptr-done').length) }, await noteRec(p));
    ok(r.shows.length >= 1 && r.shows.every(atTop) && r.notes === 1 && !r.toasts.length && r.hiddenAt !== null,
      `a real pull: one "รีเฟรชแล้ว ✓" at the top, none over the slider, then gone ${JSON.stringify(r)}`);
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
})().catch(crash).finally(async () => { if (b) await b.close().catch(() => {}); finish(); });
