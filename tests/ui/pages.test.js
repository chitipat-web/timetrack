// Every page opens without a page error, sideways scroll, cut-off element or junk text (undefined / NaN / null /
// [object Object] / Invalid Date) — admin and employee, the owner's look (iOS dark) and the glass look (light).
'use strict';
const { ok, section, finish, crash, launch, openApp, ADMIN, WORKER, WORKER2 } = require('../lib/harness');

const PAGES = ['home', 'history', 'calendar', 'stats', 'summary', 'salary', 'team', 'more', 'settings', 'announce'];
const LOOKS = { 'iOS dark': {}, 'glass light': { tt_ui: 'glass', tt_dark: 'light', rudy_ios: '0' } };

// 45 days of made-up records up to "today" (28 Nov 2026) for the three people; the admin is at work now.
function records() {
  const out = [], base = Date.parse('2026-11-28T12:00:00+02:00');
  for (let o = 0; o < 45; o++) {
    const dt = new Date(base - o * 864e5).toISOString().slice(0, 10), dow = new Date(dt + 'T12:00:00').getDay();
    if (dow === 6) continue;
    for (const e of [ADMIN, WORKER, WORKER2]) {
      if (o === 0 && e.id === ADMIN.id) { out.push({ id: 't' + e.id, empId: e.id, date: dt, checkIn: '05:52', checkOut: null, otMin: 0, isLate: false }); continue; }
      if (dow === 5) { out.push({ id: 'f' + o + e.id, empId: e.id, date: dt, checkIn: '05:50', checkOut: '14:05', otMin: 0, isLate: false }); continue; }
      out.push({ id: 'a' + o + e.id, empId: e.id, date: dt, checkIn: '05:5' + (o % 10), checkOut: '12:2' + (o % 10), otMin: 0, isLate: o % 9 === 0 });
      out.push({ id: 'b' + o + e.id, empId: e.id, date: dt, checkIn: '12:58', checkOut: '19:1' + (o % 10), otMin: 0, isLate: false });
    }
  }
  return out;
}

(async () => {
  const b = await launch();
  for (const [look, storage] of Object.entries(LOOKS)) for (const user of [ADMIN, WORKER]) {
    section(`${look} · ${user.role}`);
    const { ctx, p, errors } = await openApp(b, { user, records: records(), storage, time: '2026-11-28T11:05:00+02:00', settle: 5000 });
    for (const pg of PAGES) {
      if (pg === 'team' && user.role !== 'admin') continue;
      const e0 = errors.length;
      const r = await p.evaluate(pg => {
        let threw = '';
        try { const el = document.querySelector('.nav-btn[data-page="' + pg + '"]'); showPage(pg, el); } catch (e) { threw = e.message; }
        return threw;
      }, pg);
      // the page swap runs inside a view transition (glass look: an animation); on a slow machine it can take a while
      // — wait for the page itself, and count it as broken only if it never opens. 30 s is a ceiling, not a wait: WebKit
      // on GitHub's machines takes 5–11 s for the first swap away from home in the glass look (the transition's
      // snapshot of that page; the app's own code takes a few ms, WebKit here ~0.6 s, Chromium 0.06 s), and failed
      // once at the old 10 s
      const opened = await p.waitForFunction(id => { const a = document.querySelector('.page.active'); return !!a && a.id === id; },
        'page-' + pg, { timeout: 30000 }).then(() => true, () => false);
      await p.waitForFunction(() => !document.querySelector('.sw-out'), null, { timeout: 15000 }).catch(() => {});   // v480: the page has slid in
      await p.waitForTimeout(500);   // let the page settle (charts, count-ups)
      const st = await p.evaluate(() => {
        const page = document.querySelector('.page.active'), W = innerWidth;
        const over = document.documentElement.scrollWidth > W + 1 || document.body.scrollWidth > W + 1;
        const wide = [...(page || document.body).querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > W + 2 && getComputedStyle(e).position !== 'fixed'; })
          .slice(0, 2).map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + '.' + String(e.className && e.className.baseVal === undefined ? e.className : '').split(' ')[0]);
        if (over && !wide.length) wide.push(...[...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > W + 2 && !e.closest('.sw-warm'); }).slice(0, 6)   // not in the page: name it wherever it is
          .map(e => `${e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + (e.getAttribute('class') || '')} ${getComputedStyle(e).position} to ${Math.round(e.getBoundingClientRect().right)} in ${(e.closest('.page') || document.body).id || 'body'}`), `html ${document.documentElement.scrollWidth} body ${document.body.scrollWidth} of ${W}`);
        const txt = page ? page.innerText : '';
        const junk = [...txt.matchAll(/.{0,25}(\bundefined\b|\bNaN\b|\bnull\b|\[object Object\]|Invalid Date).{0,15}/g)].slice(0, 2).map(m => m[0].replace(/\s+/g, ' '));
        return { id: page && page.id, over, wide, junk };
      });
      const errs = errors.slice(e0).filter(e => !/firebase|APP_VERSION|ServiceWorker/i.test(e));
      const bad = [r && 'showPage threw ' + r, !opened && 'did not open within 30 s', st.id !== 'page-' + pg && 'showing ' + st.id, st.over && 'sideways scroll',
        st.wide.length && 'wider than the screen: ' + st.wide.join(', '), st.junk.length && 'junk: ' + st.junk.join(' | '),
        errs.length && 'error: ' + errs[0]].filter(Boolean);
      ok(!bad.length, `${pg}: ${bad.length ? bad.join(' · ') : 'ok'}`);
    }
    await ctx.close();
  }
  await b.close();
})().catch(crash).finally(finish);
