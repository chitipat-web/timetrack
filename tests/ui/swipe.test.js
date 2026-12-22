// v479: swiping between the bottom tabs stays smooth. What made it stutter: (1) every glass card in a page asked for a
// live blur, which could not be seen (a page is its own backdrop, because of its view-transition-name) but was worked out
// again on every frame, and which did show on the page being dragged in, jumping to clear as it landed; (2) letting go
// restyled every element of both pages; (3) decorative animations ran on through the swipe, also on pages kept hidden;
// (4) charts were drawn while the page still slid. Speed itself is not measured here: test machines differ too much.
'use strict';
const { ok, section, finish, crash, launch, openApp, ADMIN, WORKER, WORKER2, monthRecords } = require('../lib/harness');

const TEAM = Object.assign({}, ADMIN, { teamLook: undefined });          // the team's look: the weather sky
const SKY = { rudy_team_look: 'sky', tt_ui: 'corp', rudy_ios: '0' };
const now = new Date(), YM = now.toISOString().slice(0, 7);
const RECS = monthRecords('a1', YM, Math.max(1, now.getDate() - 1), [['06:02', '17:30']]);
const open = (b, o) => openApp(b, Object.assign({ user: TEAM, employees: [TEAM, WORKER, WORKER2], records: RECS, storage: SKY, settle: 1500 }, o));
const DECOR = /^(wg|pl|slideArrow|hqColon|hwcGlow|haStreak|fillSheen|btnShine|blobFloat|livePulse|rg|aiFabBob|aiOrbWiggle|esFloat)/;
const active = p => p.evaluate(() => document.querySelector('#app-shell .page.active').id.slice(5));
const decor = (p, where) => p.evaluate(({ re, where }) => document.getAnimations().filter(a => a.playState === 'running' && new RegExp(re).test(a.animationName || '') && a.effect.getComputedTiming().iterations === Infinity &&
  (!where || (a.effect.target && a.effect.target.closest(where)))).map(a => a.animationName), { re: DECOR.source, where });
// a finger, as the page's own listeners see it (the same in both browsers); el: what it touches
const finger = (p, type, x, sel) => p.evaluate(({ type, x, sel }) => {
  const el = sel ? document.querySelector(sel) : document.querySelector('#app-shell .page.active .page-header, #app-shell .page.active');
  const e = new Event(type, { bubbles: true, cancelable: true }), t = [{ clientX: x, clientY: 120, target: el, identifier: 0 }];
  Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : t }); Object.defineProperty(e, 'changedTouches', { value: t }); el.dispatchEvent(e);
}, { type, x, sel });
const drag = async (p, from, to) => { await finger(p, 'touchstart', from); const n = 12; for (let i = 1; i <= n; i++) { await finger(p, 'touchmove', from + (to - from) * i / n); await p.waitForTimeout(16); } };
const warm = p => p.waitForFunction(() => document.querySelector('#page-history.sw-warm') || document.querySelector('.page.sw-warm'), null, { timeout: 15000 });

let b;
(async () => {
  b = await launch();

  section('no live blur inside pages');
  for (const [name, o] of [['weather sky', {}], ['Liquid Glass', { user: ADMIN, employees: [ADMIN, WORKER, WORKER2], storage: { tt_ui: 'glass', rudy_ios: '0' } }], ['iPhone look', { user: ADMIN, employees: [ADMIN, WORKER, WORKER2], storage: { rudy_ios: '1' } }]]) {
    const { ctx, p, errors } = await open(b, o);
    const left = [];
    for (const id of ['home', 'history', 'stats', 'team', 'more', 'settings', 'salary']) {
      await p.evaluate(x => showPage(x), id); await p.waitForFunction(x => document.getElementById('page-' + x).classList.contains('active'), id); await p.waitForTimeout(150);
      left.push(...await p.evaluate(() => [...document.querySelectorAll('.page.active *')].filter(e => { const s = getComputedStyle(e), v = s.backdropFilter || s.webkitBackdropFilter; return v && v !== 'none'; }).map(e => e.id || e.className)));
    }
    ok(await p.evaluate(() => document.documentElement.classList.contains('vt-ok')) && left.every(x => x === 'team-subtabs' || (name === 'Liquid Glass' && x === 'slide-action')), `${name}: no card blurs what is behind it ` + JSON.stringify([...new Set(left)]));
    if (!left.includes('team-subtabs')) console.log(`  · ${name}: Team's filter bar has no blur of its own`);
    ok(!errors.length, `${name}: no page errors ` + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('nothing restyles whole pages');
  const { ctx, p, errors } = await open(b);
  const wide = await p.evaluate(() => { const bad = []; const walk = rs => { for (const r of rs) { if (!r.selectorText){ if (r.cssRules) walk(r.cssRules); continue; } for (const s of r.selectorText.split(/,(?![^(]*\))/)) if (/\.active(:[\w-]+)?\s*(>\s*)?\*\s*$/.test(s.trim()) || (/\.sw-(out|peek|warm)/.test(s) && r.style.pointerEvents)) bad.push(s.trim()); } }; for (const s of document.styleSheets) { try { walk(s.cssRules); } catch (e) {} } return bad; });
  ok(!wide.length, 'no rule that makes the browser restyle everything in a page when its tab changes ' + JSON.stringify(wide));
  ok(await p.evaluate(() => { const s = getComputedStyle(document.querySelector('.nav-btn.active svg')); return s.position + s.zIndex; }) === 'relative1', "the active tab's icon still sits above its highlight");

  section('a swipe: home → ย้อนหลัง');
  await warm(p); await p.waitForTimeout(400);
  ok((await decor(p, '.page.active')).length >= 3, 'at rest the home decorations move');
  ok(!(await decor(p, '.sw-warm')).length, 'the pages kept ready off screen do not animate ' + JSON.stringify(await decor(p, '.sw-warm')));
  await drag(p, 340, 120);
  const mid = await p.evaluate(() => { const q = document.getElementById('page-history'), r = q.getBoundingClientRect(); return { peek: q.classList.contains('sw-peek'), x: Math.round(r.left), w: innerWidth, stopped: rudyRest.stopped() }; });
  ok(mid.peek && mid.x > 100 && mid.x < mid.w, `the next page comes in beside the finger (at ${mid.x}px)`);
  ok(mid.stopped >= 3 && !(await decor(p)).length, `${mid.stopped} decorative animations hold still meanwhile ` + JSON.stringify(await decor(p)));

  section('a page in motion takes no taps');
  await p.evaluate(() => { window.__taps = []; ['home', 'history'].forEach(id => document.getElementById('page-' + id).addEventListener('click', () => window.__taps.push(id))); });
  await p.mouse.click(300, 125);                   // a real press, on the header of the page coming in
  ok(!(await p.evaluate(() => window.__taps)).length, 'a tap on the page being dragged in does nothing');
  const hit = await p.evaluate(() => document.elementFromPoint(300, 125).closest('.page').id); ok(hit === 'page-history', 'that press did land on it (' + hit + ')');
  await p.evaluate(() => document.querySelector('#page-history .page-title').click());
  ok((await p.evaluate(() => window.__taps.splice(0))).length === 1, 'a press the app makes itself goes through');
  await finger(p, 'touchend', 120);
  await p.waitForFunction(() => !document.querySelector('.sw-out, .sw-peek')); await p.waitForTimeout(700);
  ok(await active(p) === 'history', 'it lands on ย้อนหลัง');
  await p.mouse.click(300, 125);
  ok(JSON.stringify(await p.evaluate(() => window.__taps)) === '["history"]', 'once landed it takes taps again');
  const left = await p.evaluate(() => { const q = document.getElementById('page-history'); return q.style.transform + q.style.position + (document.getElementById('page-home').classList.contains('sw-out') ? 'out' : ''); });
  ok(left === '' && await p.evaluate(() => rudyRest.stopped()) === 0, 'nothing of the swipe is left on the pages ' + JSON.stringify(left));

  section('swiping back');
  await p.waitForFunction(() => document.querySelector('#page-home.sw-warm'), null, { timeout: 15000 }); await p.waitForTimeout(300);
  ok(!(await decor(p, '#page-home')).length, 'home, kept ready off screen, does not animate');
  await drag(p, 60, 290); await finger(p, 'touchend', 290); await p.waitForFunction(() => !document.querySelector('.sw-out, .sw-peek')); await p.waitForTimeout(900);
  const back = await decor(p, '.page.active');
  ok(await active(p) === 'home' && back.length >= 3, `home is back and its decorations move again (${back.length})`);

  section('a swipe that is let go');
  await warm(p); await p.waitForTimeout(400);
  await drag(p, 340, 300); await p.waitForTimeout(120); await finger(p, 'touchend', 300); await p.waitForTimeout(900);
  ok(await active(p) === 'home' && await p.evaluate(() => document.getElementById('page-home').style.transform) === '', 'a short one springs back to home');
  ok((await decor(p, '.page.active')).length >= 3 && !(await decor(p, '.sw-warm')).length, 'home moves again, the hidden page does not');
  await drag(p, 340, 150); await finger(p, 'touchstart', 200, '#page-history .page-title');      // a second finger, on the page coming in
  ok(await p.evaluate(() => !document.querySelector('.sw-peek') && document.getElementById('page-home').style.transform === ''), 'a second finger lets go of both pages');
  await p.waitForTimeout(700); ok(await active(p) === 'home', 'and home stays');

  section('charts wait until the page stands still');
  await p.evaluate(() => showPage('history')); await p.waitForFunction(() => document.querySelector('#page-history.active')); await p.waitForFunction(() => document.querySelector('#page-stats.sw-warm'), null, { timeout: 15000 });
  const charts = await p.waitForFunction(() => window.Chart && [...document.querySelectorAll('#page-stats canvas')].some(c => Chart.getChart(c)), null, { timeout: 15000 }).then(() => true, () => false);
  if (!charts) console.log('  · chart.js did not arrive — not checked');
  else {
    await p.waitForTimeout(500);
    await p.evaluate(() => { window.__grow = []; const c = [...document.querySelectorAll('#page-stats canvas')].map(x => Chart.getChart(x)).filter(Boolean); c.forEach(ch => { const r = ch.reset; ch.reset = function () { window.__grow.push(!!document.querySelector('.sw-out, .sw-peek')); return r.apply(this, arguments); }; }); });
    await drag(p, 340, 120); await finger(p, 'touchend', 120); await p.waitForFunction(() => window.__grow.length, null, { timeout: 5000 }); await p.waitForTimeout(600);
    const g = await p.evaluate(() => ({ grow: window.__grow, hidden: [...document.querySelectorAll('#page-stats canvas')].filter(c => c.style.visibility === 'hidden').length }));
    ok(g.grow.length && !g.grow.includes(true) && !g.hidden, `ตัวเลข: ${g.grow.length} charts grow after the slide, all shown`);
  }
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
})().catch(crash).finally(async () => { try { await b.close(); } catch (e) {} finish(); });
