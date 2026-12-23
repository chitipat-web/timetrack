// v479: swiping between the bottom tabs stays smooth. What made it stutter: (1) every glass card in a page asked for a
// live blur, which could not be seen (a page is its own backdrop, because of its view-transition-name) but was worked out
// again on every frame, and which did show on the page being dragged in, jumping to clear as it landed; (2) letting go
// restyled every element of both pages; (3) decorative animations ran on through the swipe, also on pages kept hidden;
// (4) charts were drawn while the page still slid. Speed itself is not measured here: test machines differ too much.
// v480, from the owner's phone: no page was ready when it was wanted, and taps waited for Safari's picture of the pages. Every
// tab is kept ready now, also the page just left (never with old data); a tap moves the pages themselves; a swipe or tap
// during a slide counts; Settings → สถานะระบบ → "วัดความลื่น" says what cost the frames.
'use strict';
const { ok, section, finish, crash, launch, openApp, ADMIN, WORKER, WORKER2, monthRecords } = require('../lib/harness');

const TEAM = Object.assign({}, ADMIN, { teamLook: undefined });          // the team's look: the weather sky
const SKY = { rudy_team_look: 'sky', tt_ui: 'corp', rudy_ios: '0' };
const now = new Date(), YM = now.toISOString().slice(0, 7);
const RECS = monthRecords('a1', YM, Math.max(1, now.getDate() - 1), [['06:02', '17:30']]);
// what the app does once a minute can be done at will: __min
const EVERY_MIN = () => { window.__min = []; let real = window.setInterval; const mine = g => function (f, ms) { if (ms === 60000 && typeof f === 'function') window.__min.push(f); return g.apply(window, arguments); };
  Object.defineProperty(window, 'setInterval', { configurable: true, get: () => real, set: g => { real = mine(g); } }); };
const open = (b, o) => openApp(b, Object.assign({ user: TEAM, employees: [TEAM, WORKER, WORKER2], records: RECS, storage: SKY, settle: 1500, init: EVERY_MIN }, o));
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

  // v480: a box-shadow (or colour, size, place) that changes without end is drawn again 60 times a second, on every page
  const costly = await p.evaluate(async () => { const o = new Set(); for (const id of ['home', 'more', 'settings', 'home']) { const t = document.querySelector(`.nav-btn[data-page=${id}]`); if (t) t.click(); else showPage(id); await new Promise(r => setTimeout(r, 900)); document.getAnimations().filter(a => a.playState === 'running' && a.animationName && a.effect.getComputedTiming().iterations === Infinity).forEach(a => a.effect.getKeyframes().forEach(k => Object.keys(k).forEach(n => { if (!/^(transform|opacity|offset|computedOffset|easing|composite)$/.test(n)) o.add(a.animationName + ':' + n); }))); } return [...o]; });
  ok(!costly.length, 'every endless decorative animation is moved by the graphics chip (transform / opacity only) ' + JSON.stringify(costly));
  const dot = await p.evaluate(() => { const c = document.querySelector('.topbar .user-chip'), b = getComputedStyle(c, '::before'), a = getComputedStyle(c, '::after'); return [b.animationName, b.width, b.right, a.width, a.right, a.backgroundColor].join(); });
  ok(dot === 'wgDot,24px,-6px,10px,1px,rgb(48, 209, 88)', "the online dot keeps its ring, centred on it " + dot);

  // the notices ("late by … minutes", "don't forget to check out") come by themselves, stay 8-10 s and lie over the spots pressed below
  await p.addStyleTag({ content: '#late-stack, #remind-banner{ display:none !important; }' });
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
  const hm = await decor(p, '#page-home'); ok(!hm.length, 'home, kept ready off screen, does not animate ' + JSON.stringify(hm));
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
    await p.evaluate(() => { window.__grow = []; const r = Chart.prototype.reset; Chart.prototype.reset = function () { if (this.canvas.closest('#page-stats')) window.__grow.push(!!document.querySelector('.sw-out, .sw-peek')); return r.apply(this, arguments); }; });
    await drag(p, 340, 120); await finger(p, 'touchend', 120); await p.waitForFunction(() => window.__grow.length, null, { timeout: 5000 }); await p.waitForTimeout(600);
    const g = await p.evaluate(() => ({ grow: window.__grow, hidden: [...document.querySelectorAll('#page-stats canvas')].filter(c => c.style.visibility === 'hidden').length }));
    ok(g.grow.length && !g.grow.includes(true) && !g.hidden, `ตัวเลข: ${g.grow.length} charts grow after the slide, all shown`);
  }
  const still = () => p.waitForFunction(() => !document.querySelector('.sw-out, .sw-peek'));
  const tidyPage = () => p.evaluate(() => { const a = document.querySelector('.page.active'); return [a.style.transform, a.style.position, a.style.zIndex, a.style.top, a.style.transformOrigin].join('') + [...document.querySelectorAll('.page:not(.active)')].filter(e => { const c = getComputedStyle(e); return c.display !== 'none' && !(e.classList.contains('sw-warm') && (e.getBoundingClientRect().left > innerWidth - 1 || e.getBoundingClientRect().right < 1)); }).map(e => ' ' + e.id + ' shows'); });
  const tap = id => p.evaluate(id => document.querySelector(`.nav-btn[data-page=${id}]`).click(), id);

  section('every tab is ready');
  await tap('home'); await still();
  const all = await p.waitForFunction(() => ['history', 'stats', 'team', 'more'].every(x => document.querySelector(`#page-${x}.sw-warm`)), null, { timeout: 15000 }).then(() => true, () => false);
  ok(all, 'on home all four other tabs are kept ready off screen');
  ok(await p.evaluate(() => [...document.querySelectorAll('.sw-warm')].every(e => { const q = e.getBoundingClientRect(); return getComputedStyle(e).opacity === '1' && (Math.abs(q.left - innerWidth + .1) < .02 || Math.abs(q.right - .1) < .02); }) && document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), 'a tenth of a pixel of each lies at the screen\'s edge (Safari keeps it drawn; it covers no pixel), and the page does not scroll sideways');

  section('a tap moves the pages themselves');
  await p.evaluate(() => { window.__vt = 0; const v = document.startViewTransition; if (v) document.startViewTransition = function () { window.__vt++; return v.apply(this, arguments); }; window.__built = []; const b = window._renderPageContent; window._renderPageContent = function (id) { window.__built.push(id); return b.apply(this, arguments); }; localStorage.removeItem('tt_perf_log'); });
  await tap('team');
  const mv = await p.evaluate(() => ({ out: document.getElementById('page-home').hasAttribute('data-sw-go'), lit: document.querySelector('.nav-btn.active').dataset.page, run: document.getElementById('page-team').getAnimations().length, vt: window.__vt, built: window.__built.slice(), act: document.querySelector('.page.active').id }));
  ok(mv.act === 'page-home' && mv.lit === 'team' && mv.out && mv.run && !mv.vt && !mv.built.length, 'home slides out, ทีม comes in as it was kept, no picture of the pages is taken ' + JSON.stringify(mv));
  await still(); ok(await active(p) === 'team', 'once they stand, ทีม is the page'); await p.waitForTimeout(300);
  ok(await tidyPage() === '', 'nothing of the slide is left on the pages ' + JSON.stringify(await tidyPage()));
  ok(await p.evaluate(() => document.querySelector('#page-home').classList.contains('sw-warm')), 'home goes straight back to the ready ones');
  await tap('more'); await tap('history'); await tap('stats');
  await still(); ok(await active(p) === 'stats', 'three quick taps: the last one counts'); await p.waitForTimeout(500);
  ok(await active(p) === 'stats' && await tidyPage() === '', 'and nothing is left over ' + JSON.stringify(await tidyPage()));
  await tap('home'); await still(); await p.waitForTimeout(500); await tap('team'); await p.waitForTimeout(60); await tap('home'); await still(); await p.waitForTimeout(500);
  ok(await active(p) === 'home' && await p.evaluate(() => document.querySelector('.nav-btn.active').dataset.page) === 'home' && await tidyPage() === '', 'ทีม, then หน้าหลัก again before it has arrived: home');
  await tap('stats'); await still(); await p.waitForTimeout(300);
  await p.evaluate(() => { document.body.scrollTop = 300; }); await p.waitForTimeout(250);
  await p.evaluate(() => showPage('settings')); await still(); await p.waitForTimeout(500);
  ok(await active(p) === 'settings' && await tidyPage() === '' && await p.evaluate(() => document.body.scrollTop) === 0, 'from a scrolled page to ตั้งค่า (not a tab): opens at its top');

  await tap('home'); await still(); await p.waitForFunction(() => document.querySelector('#page-history.sw-warm'), null, { timeout: 15000 }); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__taps = []; }); await tap('history'); await p.waitForTimeout(60);
  ok(await active(p) === 'home' && await p.evaluate(() => !!document.querySelector('#page-history.sw-peek')), 'ย้อนหลัง is still on its way in');
  await p.mouse.click(300, 125);                   // a real press on it
  ok(await active(p) === 'history' && (await p.evaluate(() => window.__taps)).join() === 'history', 'a press on it: it stands at once and takes the press'); await still(); await p.waitForTimeout(700);
  const twice = () => p.evaluate(() => { const s = {}; return document.getAnimations().filter(a => a.animationName && a.playState !== 'finished').filter(a => { let t = a.effect.target; if (!t.__n) t.__n = Math.random(); const k = t.__n + a.animationName + (a.effect.pseudoElement || ''); return s[k] ? true : (s[k] = 1, false); }).map(a => a.animationName); });
  await p.evaluate(() => showPage('settings')); await still(); await p.waitForTimeout(900);
  ok(!(await decor(p, '.page:not(.active)')).length, 'nothing moves on the pages that are not seen ' + JSON.stringify(await decor(p, '.page:not(.active)')));
  await tap('home'); await still(); await p.waitForTimeout(900);
  ok((await decor(p, '.page.active')).length >= 3 && !(await twice()).length, 'back on home its decorations move, each once ' + JSON.stringify(await twice()));

  if (process.env.RUDY_BROWSER !== 'webkit') {       // needs real touches
    section('the ready pages at the edge of the screen do not get in the way');
    await p.waitForFunction(() => document.querySelector('#page-history.sw-warm'), null, { timeout: 15000 }); await p.waitForTimeout(300);
    const cdp = await p.context().newCDPSession(p), touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 500 }] }), W = await p.evaluate(() => innerWidth);
    ok(await p.evaluate(w => !!document.elementFromPoint(w - 1, 500).closest('.sw-warm'), W), 'one lies under a finger on the last pixel');
    await touch('touchStart', W - 1); for (let i = 1; i <= 12; i++) { await touch('touchMove', W - i * 16); await p.waitForTimeout(16); } await touch('touchEnd'); await still(); await p.waitForTimeout(700);
    ok(await active(p) === 'history', 'a swipe that starts there works'); await tap('home'); await still(); await p.waitForTimeout(500);
  }

  section('the home clock rests while nobody can read it');
  await tap('team'); await still(); await p.waitForFunction(() => document.querySelector('#page-home.sw-warm'), null, { timeout: 15000 }); await p.waitForTimeout(1200);
  const clk = await p.evaluate(async () => { const n = []; const o = new MutationObserver(l => l.forEach(m => n.push(m.type + ' ' + (m.target.id || m.target.className || m.target.parentNode.id || m.target.parentNode.className)))); o.observe(document.getElementById('clock-hero'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['transform'] }); await new Promise(r => setTimeout(r, 2600)); o.disconnect(); return n; });
  ok(clk.length < 13, 'kept ready beside the screen it is not written every second (every 5 s, or when the page is made ready again for a new minute) ' + JSON.stringify(clk));
  const wall = () => p.evaluate(() => { const n = _ilWall(), t = document.getElementById('hq-digital').textContent.replace(/\s/g, ''), s = t.split(':').reduce((a, x) => a * 60 + +x, 0), w = n.getHours() * 3600 + n.getMinutes() * 60 + n.getSeconds(); return [t, Math.abs(w - s)]; });
  await tap('home'); await still(); const w1 = await wall(); ok(w1[1] <= 1, 'as Home stands it is right ' + JSON.stringify(w1)); await p.waitForTimeout(2500); const w2 = await wall(); ok(w2[1] <= 1 && w2[0] !== w1[0], 'and goes on ' + JSON.stringify(w2));

  section('a page kept from before never shows old data');
  await tap('home'); await still(); await p.waitForTimeout(900); await tap('more'); await still(); await p.waitForTimeout(300);
  await p.evaluate(() => { const n = todayStr(); records = records.concat([{ id: 'new1', empId: curUser.id, date: n, checkIn: '03:21', checkOut: '', checkInTs: Date.now() - 3600000, otMin: 0, isLate: false, note: '' }]); });
  ok(await p.evaluate(() => document.querySelector('#page-home.sw-warm') && !document.getElementById('page-home').textContent.includes('03:21')), 'home was kept without the check-in made meanwhile');
  await tap('home');
  ok(await p.evaluate(() => document.getElementById('page-home').textContent.includes('03:21')), 'opened again, it shows it from the first frame'); await still(); await p.waitForTimeout(500);
  await p.waitForFunction(() => document.querySelector('#page-history.sw-warm'), null, { timeout: 15000 });
  await tap('history'); await still(); await p.waitForTimeout(300); await p.evaluate(() => { document.querySelector('#page-history .page-title').click(); window.__built.length = 0; });   // on the page itself: a notice card can lie over its top
  await tap('home'); await still(); await p.waitForFunction(() => document.querySelector('#page-history.sw-warm'), null, { timeout: 15000 });
  ok(await p.evaluate(() => window.__built.includes('history')), 'a page something was pressed on is built again');

  await tap('more'); await still(); await p.waitForFunction(() => document.querySelector('#page-home.sw-warm'), null, { timeout: 15000 }); await p.waitForTimeout(300);
  await tap('home'); await p.waitForTimeout(80);
  const midway = await p.evaluate(() => { const on = !!document.querySelector('#page-home.sw-peek'); records = records.map(r => r.id === 'new1' ? { ...r, checkIn: '03:22' } : r); return on; }); await still();
  ok(midway && await p.evaluate(() => document.getElementById('page-home').textContent.includes('03:22')), 'data that comes in while it slides is on it when it stands'); await p.waitForTimeout(500);

  const built = async (id, change) => {              // is the ready copy of a page built again after a change made elsewhere?
    await tap('home'); await still(); await p.waitForFunction(x => document.querySelector(`#page-${x}.sw-warm`), id, { timeout: 15000 }); await p.waitForTimeout(1200);
    await p.evaluate(c => { window.__built.length = 0; (0, eval)(c); }, change); await tap(id); const r = await p.evaluate(() => window.__built.slice()); await still(); await p.waitForTimeout(700);
    why = await p.evaluate(() => { const e = rudyPerfLog()[0]; return `${e.from} → ${e.to}, ready ${e.ready} ${e.why}`; }); return r.includes(id);
  };
  let why = '';
  ok(!await built('stats', '0'), 'nothing changed: used as it is' + ' (' + why + ')');
  ok(await built('stats', "localStorage.setItem('tt_goal_a1', '" + '{"h":123}' + "')"), 'a value kept on the phone changed (a goal): built again' + ' (' + why + ')');
  ok(await built('stats', "localStorage.removeItem('tt_goal_a1')"), 'and when it is taken away' + ' (' + why + ')');
  ok(!await built('stats', "document.body.classList.toggle('ckg-not-ready'); localStorage.setItem('tt_perf_log', '[]'); localStorage.setItem('firebase:host:x', String(Math.random()))"), 'the check-in button getting ready, the timing log, Firebase notes: no reason to' + ' (' + why + ')');
  await p.evaluate(() => { document.body.classList.remove('ckg-not-ready'); localStorage.removeItem('firebase:host:x'); });
  ok(await p.evaluate(() => Storage.prototype.getItem.call(localStorage, 'removeItem') === null), 'Safari: no function left behind as a stored value by this');

  section('quick swipes all count');
  await tap('home'); await still(); await p.waitForFunction(() => ['history', 'stats', 'team', 'more'].every(x => document.querySelector(`#page-${x}.sw-warm`)), null, { timeout: 15000 }); await p.waitForTimeout(300);
  const path = [], lit = () => p.evaluate(() => document.querySelector('.nav-btn.active').dataset.page);
  for (let k = 0; k < 4; k++) { await drag(p, 340, 150); await finger(p, 'touchend', 150); path.push(await lit()); await p.waitForTimeout(60); }   // the next finger is down long before the slide ends
  ok(path.join() === 'history,stats,team,more', 'four swipes 60 ms apart: ' + path.join(' → ')); await still(); await p.waitForTimeout(700);
  ok(await active(p) === 'more' && await tidyPage() === '', 'nothing is left over ' + JSON.stringify(await tidyPage()));
  const V = await p.evaluate(() => APP_VERSION), log = await p.evaluate(() => rudyPerfLog().slice(0, 4));
  ok(log.length === 4 && log.map(e => e.from).join() === 'team,stats,history,home' && log.map(e => e.to).join() === 'more,team,stats,history' && log.every(e => (e.ready || /นาที$/.test(e.why)) && e.v === V && e.end > e.rel), 'the timing log has a line for each, every page was ready (or the minute had just changed: Home and Team show the time) ' + JSON.stringify(log.map(e => [e.from, e.to, e.ready, e.why])));

  await p.waitForFunction(() => !rudySwipeTry.moving() && rudySwipeTry.ready('team'), null, { timeout: 20000 });
  await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); rudySwipeTry.down(90, 300); for (const x of [110, 150, 190]) { rudySwipeTry.move(x, 300); await w(30); } await w(900); for (const x of [230, 280]) { rudySwipeTry.move(x, 300); await w(30); } rudySwipeTry.up(); }); await still(); await p.waitForTimeout(900);
  const held = await p.evaluate(() => rudyPerfLog()[0]);
  ok(held.from === 'more' && held.to === 'team' && held.end > held.rel && held.rel > 900, 'a finger that rests halfway: still one line, up to where the page lands ' + JSON.stringify([held.from, held.to, held.rel, held.end]));

  section('nothing else is worked out while a page slides');
  await tap('home'); await still(); await p.waitForFunction(() => rudySwipeTry.ready('history'), null, { timeout: 20000 }); await p.waitForTimeout(800);
  const busy = await p.evaluate(async () => {        // the parts of the app that measure pages (auto layout, title bar) and the size of the circle on the tab bar
    const out = { read: 0, size: [] }, G = document.getElementById('ng-glider'), d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight'), g = Element.prototype.getBoundingClientRect; let on = true;
    Object.defineProperty(Element.prototype, 'scrollHeight', { configurable: true, get() { if (on && this.classList.contains('page')) out.read++; return d.get.call(this); } });
    Element.prototype.getBoundingClientRect = function () { if (on && this.closest && this.closest('.page-title, .ha-greet-name')) out.read++; return g.call(this); };
    const mo = new MutationObserver(() => out.size.push(G.style.width + ' ' + G.style.height)); out.size.push(G.style.width + ' ' + G.style.height); mo.observe(G, { attributes: true, attributeFilter: ['style'] });
    const t0 = performance.now(); rudySwipeTry.down(300, 300); await new Promise(ok => (function step() { const k = Math.min(1, (performance.now() - t0) / 500); rudySwipeTry.move(300 - 200 * k, 300); k < 1 ? requestAnimationFrame(step) : ok(); })()); await new Promise(r => setTimeout(r, 700)); out.drag = out.read; rudySwipeTry.up();
    while (rudySwipeTry.moving()) await new Promise(r => setTimeout(r, 4)); on = false; mo.disconnect(); Object.defineProperty(Element.prototype, 'scrollHeight', d); Element.prototype.getBoundingClientRect = g; out.size = [...new Set(out.size)]; return out; });
  ok(busy.read <= 1, 'no page is measured during a swipe of 0.5 s, 0.7 s of the finger resting, and the slide (once at most, by the page that is made ready) ' + JSON.stringify(busy));
  ok(busy.size.length === 1, 'the circle on the tab bar keeps its size and only moves');
  await still(); await p.waitForTimeout(700); ok(await p.evaluate(() => { const a = document.querySelector('.nav-btn.active').getBoundingClientRect(), c = document.getElementById('ng-glider').getBoundingClientRect(); return Math.abs(a.left - c.left) < 2 && Math.abs(a.width - c.width) < 2; }), 'and lies on the tab');

  section('what the app does every so often waits while a page slides');
  await tap('home'); await still(); await p.waitForFunction(() => rudySwipeTry.ready('history'), null, { timeout: 20000 }); await p.waitForTimeout(500);
  const timers = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), T = rudySwipeTry, out = { during: 0, after: 0, off: 0, args: '', quick: 0 };
    const id = setInterval((x, y) => { if (T.moving()) out.during++; else out.after++; out.args = x + y; }, 1000, 'a', 'b'), gone = setInterval(() => out.off++, 1000), quick = setInterval(() => { if (T.moving()) out.quick++; }, 100);
    await w(300); T.down(300, 300); T.move(260, 300); await w(1500); clearInterval(gone); T.move(120, 300); T.up(); while (T.moving()) await w(5); await w(400); out.soon = out.after; clearInterval(id); clearInterval(quick); await w(1300); out.end = out.after - out.soon; return out; });
  ok(!timers.during && timers.soon === 1 && timers.args === 'ab', 'one that comes due under the finger runs once, right after the page stands ' + JSON.stringify(timers));
  ok(!timers.off && !timers.end && timers.quick > 5, 'one switched off meanwhile does not run any more; timers under a second are not touched');
  await still(); await p.waitForTimeout(400); await tap('home'); await still(); await p.waitForFunction(() => rudySwipeTry.ready('history'), null, { timeout: 20000 });
  const lost = await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), T = rudySwipeTry; let n = 0; const id = setInterval(() => n++, 1000); T.down(300, 300); T.move(260, 300); await w(3000); const held = n; await w(4300); const ran = n; clearInterval(id); T.move(299, 300); T.up(); return [held, ran]; });
  ok(lost[0] === 0 && lost[1] >= 1, 'a finger the phone never says was lifted does not hold them for ever (5 s) ' + JSON.stringify(lost)); await still(); await p.waitForTimeout(600);

  section('nothing on the pages starts, ends or counts while one slides');
  await p.evaluate(more => { records = records.concat(more); }, monthRecords('a1', '2026-11', 27, [['06:02', '17:30']]));   // the bars are the last 7 days (it is 28 Nov here)
  await tap('team'); await still(); await tap('home'); await still(); await p.waitForFunction(() => rudySwipeTry.ready('history') && document.querySelectorAll('#page-history .mc2-bar').length > 1, null, { timeout: 25000 }); await p.waitForTimeout(800);
  const quiet = await p.evaluate(async () => {        // home → ย้อนหลัง → หน้าหลัก → ย้อนหลัง → ตัวเลข, one after the other
    const w = ms => new Promise(r => setTimeout(r, ms)), T = rudySwipeTry, out = { during: [], bars: 0, after: 0, hidden: 0 }; let on = '', t0 = 0; const sliding = () => on && !(T.stood() > t0);
    const page = n => (n.nodeType === 1 ? n : n.parentElement || document.body).closest('.page');
    ['animationstart', 'animationend', 'transitionstart', 'transitionend'].forEach(k => document.addEventListener(k, e => { const pg = page(e.target); if (!pg || e.target.closest('#clock-hero, #hw-container, [id^=hw-]')) return;
      if (sliding()) { const a = e.target.getAnimations().find(a => a.animationName === e.animationName); if (e.animationName && (!a || a.playState !== 'running')) return;   // news of one that is held still or over
        out.during.push(on + ' ' + k + ' ' + (e.animationName || e.propertyName) + ' ' + (e.target.id || String(e.target.className.baseVal ?? e.target.className))); } else if (e.animationName === 'mc2Grow' && k === 'animationstart') out.bars++; }, true));
    const last = new Map(); new MutationObserver(l => { const seen = new Set(); l.forEach(m => { const pg = page(m.target), el = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (!pg || !el || el.closest('#clock-hero, #hw-container, [id^=hwb-], [id^=hw-]')) return;   // (the clock, and Home's widgets, once a minute)
      if (sliding()) out.during.push(on + ' text ' + (m.target.id || (m.target.parentElement || {}).id || m.target.className)); else if (pg.classList.contains('sw-warm')) seen.add(m.target); }); seen.forEach(t => { const n = (last.get(t) || 0) + 1; last.set(t, n); out.hidden = Math.max(out.hidden, n); }); }).observe(document.getElementById('app-shell'), { subtree: true, childList: true, characterData: true });
    for (const [d, to] of [[-1, 'history'], [1, 'home'], [-1, 'history'], [-1, 'stats']]) { for (let i = 0; i < 300 && (T.moving() || !T.ready(to)); i++) await w(40); await w(250); const x0 = d < 0 ? 300 : 90; t0 = performance.now(); T.down(x0, 300); T.move(x0 + d * 12, 300); for (let i = 0; i < 3; i++) await new Promise(ok => requestAnimationFrame(ok)); on = '→' + to;   // (news of what ended just before still comes in the first frames)
      await new Promise(ok => requestAnimationFrame(function step() { const k = Math.min(1, (performance.now() - t0) / 300); T.move(x0 + d * 200 * k, 300); k < 1 ? requestAnimationFrame(step) : ok(); })); T.up(); while (T.moving()) await w(2); on = ''; await w(700); }
    return out; });
  ok(!quiet.during.length, 'four swipes in a row: no animation starts or ends on a page and no number counts in between ' + JSON.stringify(quiet.during.slice(0, 6)));
  ok(quiet.bars >= 2, 'the bars of the last 7 days grow once ย้อนหลัง stands (' + quiet.bars + ')');
  ok(quiet.hidden < 12, 'numbers on a page nobody sees are written at once, not on every frame (' + quiet.hidden + ')');
  await still(); await p.waitForTimeout(500);

  section('nothing is painted again to start a swipe');
  await tap('history'); await still(); await p.waitForFunction(() => rudySwipeTry.ready('home') && rudySwipeTry.ready('stats'), null, { timeout: 20000 }); await p.waitForTimeout(600);
  const css = await p.evaluate(() => { const g = e => getComputedStyle(e), h = document.getElementById('page-home'), a = document.querySelector('.page.active'); return { on: [g(a).transform !== 'none', g(a).willChange], warm: [g(h).opacity, g(h).willChange], parts: [...h.querySelectorAll('#slide-fill, #slide-thumb, .place-ic svg')].map(e => g(e).willChange) }; });
  ok(css.on[0] && css.on[1] === 'transform' && css.warm.join() === '1,transform', 'the page on screen and the ready ones have a transform all the time, none is see-through ' + JSON.stringify(css));
  ok(css.parts.length >= 4 && css.parts.every(x => x === 'auto'), 'Home, while it waits, is one picture: no part of it asks for a layer of its own');
  const impl = process.env.RUDY_BROWSER === 'webkit' && p._connection && p._connection.toImpl && p._connection.toImpl(p), ses = impl && (impl.delegate || impl._delegate || {})._session;
  if (!ses) console.log('  · WebKit only: what it paints — not checked here');
  else {                                            // its own timeline: the area painted while the finger drags the page (v482: 4-5 screens)
    const area = [], rec = []; ses.on('Timeline.eventRecorded', e => rec.push(e.record)); await ses.send('Timeline.enable', {});
    for (const [d, id] of [[1, 'home'], [-1, 'history'], [1, 'home']]) {
      await p.waitForFunction(x => !rudySwipeTry.moving() && rudySwipeTry.ready(x), id, { timeout: 20000 }); await p.waitForTimeout(area.length ? 2200 : 4500); rec.length = 0;   // (this WebKit paints pages just made ready bit by bit in the background, for about 3 s)
      await ses.send('Timeline.start', { maxCallStackDepth: 1 });
      await p.evaluate(d => new Promise(done => { const x0 = d < 0 ? 300 : 90, t0 = performance.now(); rudySwipeTry.down(x0, 300); requestAnimationFrame(function step() { const k = Math.min(1, (performance.now() - t0) / 300); rudySwipeTry.move(x0 + d * 200 * k, 300); k < 1 ? requestAnimationFrame(step) : done(); }); }), d);
      await ses.send('Timeline.stop', {}); let a = 0; const walk = x => { if (x.type === 'Paint') { const c = x.data.clip; a += Math.abs((c[2] - c[0]) * (c[5] - c[1])); } (x.children || []).forEach(walk); }; rec.forEach(walk); area.push(+(a / (375 * 812)).toFixed(1));
      await p.evaluate(() => rudySwipeTry.up()); await still();
    }
    ok(area.slice().sort((a, b) => a - b)[1] < 1.5, 'WebKit paints next to nothing while the finger drags (screens, three swipes) ' + JSON.stringify(area));
  }

  section('the analog clock does not hold up the way to Home');
  await tap('home'); await still(); await p.evaluate(() => _applyRemoteToLocal('tt_clock_face', 'analog')); await p.waitForFunction(() => { const s = window.rudyDialBake && rudyDialBake.state(); return s && s.baked && !s.busy; }, null, { timeout: 20000 });
  ok(await p.evaluate(() => { const i = document.querySelector('#clock-analog > .lw2-bake'); return i.tagName === 'IMG' && i.naturalWidth > 200 && !document.querySelector('#clock-hero canvas'); }), 'the dial behind the hands is a picture, not a canvas (always a layer of its own)');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('#clock-analog > svg.clock-svg')).willChange) === 'transform', 'the hands have a layer while Home is on the screen');
  await tap('history'); await still(); await p.waitForFunction(() => rudySwipeTry.ready('home'), null, { timeout: 20000 }); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('#clock-analog > svg.clock-svg')).willChange) === 'auto', '… and none while it waits');
  const any = await p.evaluate(() => [!!document.querySelector('#page-home .rec-now'), document.getAnimations().filter(a => { try { return a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity && a.effect.target.closest('.sw-warm'); } catch (e) { return false; } }).map(a => a.animationName)]);
  ok(any[0] && !any[1].length, 'somebody is at work: no endless animation of any name runs on a waiting page, not the green dot of today\'s list either ' + JSON.stringify(any));
  if (ses) {
    await ses.send('DOM.getDocument', {}); await ses.send('LayerTree.enable', {}); const doc = await ses.send('Runtime.evaluate', { expression: 'document.documentElement' }), root = (await ses.send('DOM.requestNode', { objectId: doc.result.objectId })).nodeId;
    const big = [], { layers } = await ses.send('LayerTree.layersForNode', { nodeId: root });
    for (const l of layers) { try { const n = await ses.send('DOM.resolveNode', { nodeId: l.nodeId }), v = (await ses.send('Runtime.callFunctionOn', { objectId: n.object.objectId, functionDeclaration: 'function(){return this.closest && this.closest("#page-home") ? this.id || String(this.className.baseVal || this.className) : ""}', returnByValue: true })).result.value; if (v && l.memory > 20000) big.push(v + ' ' + Math.round(l.memory / 1024) + 'K'); } catch (e) {} }
    ok(big.length === 1 && /^page-home/.test(big[0]), 'WebKit keeps the waiting Home as one picture ' + JSON.stringify(big));
  }
  const hands = await p.evaluate(async () => { const s = document.getElementById('clock-hand-sec'), T = rudySwipeTry, t0 = performance.now(); let n = 0; const mo = new MutationObserver(l => { if (!(T.stood() > t0)) n += l.length; }); mo.observe(s, { attributes: true }); T.down(90, 300); await new Promise(ok => (function step() { const k = Math.min(1, (performance.now() - t0) / 400); T.move(90 + 200 * k, 300); k < 1 ? requestAnimationFrame(step) : ok(); })()); T.up(); while (T.moving()) await new Promise(r => setTimeout(r, 4)); await new Promise(r => setTimeout(r, 900)); mo.disconnect(); const a = +s.getAttribute('transform').match(/rotate\(([\d.]+)/)[1] / 6, w = _ilWall(), d = Math.abs(a - w.getSeconds() - w.getMilliseconds() / 1000); return [n, +Math.min(d, 60 - d).toFixed(1)]; });
  ok(hands[0] === 0 && hands[1] < 2.5, 'the hands stand still while Home comes in, and are right once it stands ' + JSON.stringify(hands));
  await p.evaluate(() => _applyRemoteToLocal('tt_clock_face', 'digital')); await p.waitForTimeout(500);

  section('วัดความลื่น says what costs the frames');
  await p.evaluate(() => { showPage('settings'); }); await still(); await p.waitForTimeout(300); await p.evaluate(() => onMeasureFps());
  await p.waitForFunction(() => !document.getElementById('fps-run-btn').disabled, null, { timeout: 40000 });
  const fps = await p.evaluate(() => ({ t: document.getElementById('fps-out').innerText, sky: !!rudySkyInfo(), hold: window.__skyHold }));
  ok(/fps/.test(fps.t) && /หยุดตุ๊กตาและไอคอน: \d+ fps|หยุดท้องฟ้า ตุ๊กตา และไอคอน: \d+ fps/.test(fps.t) && (!fps.sky || /หยุดท้องฟ้า: \d+ fps/.test(fps.t)) && !fps.hold, 'normal, with the sky held, with everything held ' + JSON.stringify(fps.t.slice(0, 200)));
  ok(new RegExp('แอพ ' + V).test(fps.t) && /เตรียมไว้แล้ว/.test(fps.t) && /ตอนลาก|ตอนเลื่อนเข้าที่|หลังเข้าที่/.test(fps.t), 'the app version, ready pages and the moment are in the list');
  await p.waitForFunction(() => document.querySelector('#page-home.sw-warm'), null, { timeout: 20000 }); await p.waitForTimeout(700);
  const ring = await p.evaluate(() => { const f = window.__min.filter(f => /countdown-update/.test(String(f))), old = document.querySelector('#hw-countdown .hwc-ring'); f.forEach(f => f()); const now = document.querySelector('#hw-countdown .hwc-ring'); return [f.length, now !== old, now.className, !!now.closest('.sw-warm')]; });
  ok(ring[0] === 1 && ring[1] && /ot/.test(ring[2]) && ring[3] && !(await decor(p, '.page:not(.active)')).length, 'a minute passes, the overtime ring on the hidden Home is drawn anew: it does not glow there either ' + JSON.stringify([ring, await decor(p, '.page:not(.active)')]));

  section('ทดสอบละเอียด takes the app apart and puts it back');
  const state = () => p.evaluate(() => JSON.stringify({ html: document.documentElement.className, body: document.body.className, act: document.querySelector('.page.active').id, on: [window.__skyHold, window.__smoothTest, window.__swNone, window.__swOld].some(Boolean), left: document.querySelectorAll('#pt-cover, #pt-pill').length, log: localStorage.getItem('tt_perf_log'), nav: getComputedStyle(document.getElementById('main-nav')).display, robot: getComputedStyle(document.getElementById('ai-fab')).display }));
  const moves = () => p.evaluate(() => document.getAnimations().filter(a => { try { return a.playState === 'running' && a.effect.getComputedTiming().iterations === Infinity && !a.effect.target.closest('.sw-warm, #sky-scene, #remind-banner'); } catch (e) { return false; } }).map(a => a.animationName).sort());   // (the sky's birds and the "don't forget to check out" notice, 10 s, come and go)
  await p.waitForTimeout(700); const s0 = await state(), m0 = await moves(); await p.evaluate(() => onSmoothTest(true));
  await p.waitForFunction(() => !document.getElementById('fps2-run-btn').disabled, null, { timeout: 60000 }); await still(); await p.waitForTimeout(1200);
  const t2 = await p.evaluate(() => document.getElementById('fps2-out').innerText), m1 = await moves();
  ok(/ใช้งานปกติ/.test(t2) && /จอเปล่า/.test(t2) && /ช้าที่/.test(t2) && /แบบเดิม ×2/.test(t2) && /ใหม่ ปัดติดกัน ×2/.test(t2) && /ใหม่ เว้น 2 วิ ×2/.test(t2), 'every step and both ways of swiping are in the result ' + JSON.stringify(t2.slice(0, 160)));
  ok(await state() === s0 && m0.every(x => m1.includes(x)) && !(await twice()).length, 'afterwards the app is as it was, on ตั้งค่า, and the timing log has none of its swipes ' + JSON.stringify([m0, m1]));
  ok(!(await decor(p, '.page:not(.active)')).length, 'and nothing moves on the pages that are not seen ' + JSON.stringify(await decor(p, '.page:not(.active)')));
  await p.evaluate(() => onSmoothTest(true)); await p.waitForTimeout(1500); await p.mouse.click(200, 400); await p.waitForFunction(() => !document.getElementById('fps2-run-btn').disabled, null, { timeout: 20000 }); await p.waitForTimeout(900);
  ok(await state() === s0 && /แตะจอ/.test(await p.evaluate(() => document.getElementById('fps2-out').innerText)), 'a touch stops it, and everything is back');
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
})().catch(crash).finally(async () => { try { await b.close(); } catch (e) {} finish(); });
