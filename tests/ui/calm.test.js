// v478: less work while nobody touches the app, with the same look. The team's weather sky is drawn 10 times a second
// instead of 25 once the phone's speed is known (rain keeps 25: the drops are drawn there); the fog bands move only in
// fog; after 20 s without a touch the small decorative animations finish their round and stop, and the first touch starts
// them again; the clock changes only the digits that changed. Also: names, departments and notes people typed always show
// as text in the edit history and in the @mention list.
'use strict';
const { ok, section, finish, crash, launch, openApp, ADMIN, WORKER, monthRecords } = require('../lib/harness');

const AT = '2026-12-21T12:00:05+02:00';
const TEAM = Object.assign({}, ADMIN, { teamLook: undefined });   // no exception: the team's look, the weather sky
const SKY = { rudy_team_look: 'sky', tt_ui: 'corp', rudy_ios: '0' };
const RECS = monthRecords('a1', '2026-12', 20, [['06:02', '17:30']]);
// The sky's draws are counted, not made: drawn in software they would take minutes.
const countDraws = () => { window.__draws = 0; const P = window.WebGLRenderingContext && WebGLRenderingContext.prototype; if (P) P.drawArrays = function () { window.__draws++; }; };
const sky = (ph, wx) => `(${countDraws})(); window.__skyForcePhase = '${ph}'; window.__skyForceWx = '${wx}';`;
const open = (b, wx) => openApp(b, { user: TEAM, employees: [TEAM, WORKER], records: RECS, time: AT, storage: SKY, init: { content: sky('day', wx) }, settle: 1500 });
const drawsIn = async (p, ms) => { const a = await p.evaluate(() => window.__draws); await p.clock.runFor(ms); return (await p.evaluate(() => window.__draws)) - a; };
const moving = p => p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && a.animationName && a.effect.getComputedTiming().iterations === Infinity).map(a => a.animationName));

let b;
(async () => {
  b = await launch();

  section('the weather sky: 25 draws a second at first, then 10');
  {
    const { ctx, p, errors } = await open(b, 'few');
    const gl = await p.evaluate(() => document.body.classList.contains('sky-gl'));
    if (!gl) console.log('  · no WebGL here — the CSS sky; the draw rate is not checked');
    else {
      const first = await drawsIn(p, 2000); await p.clock.runFor(8000);
      const later = await drawsIn(p, 5000);
      ok(first >= 38 && first <= 52, `while the phone's speed is measured: ${first} draws in 2 s`);
      ok(later >= 40 && later <= 56, `after that: ${later} draws in 5 s (it was 125)`);
      ok(await p.evaluate(() => document.body.classList.contains('sky-gl')), 'the slower rate is not taken for a slow phone: the WebGL sky stays on');
    }
    const fog = await p.evaluate(() => [...document.querySelectorAll('.sky-fog')].map(e => e.getAnimations().filter(a => a.animationName).length + ' ' + e.style.opacity));
    ok(fog.length === 2 && fog.every(f => f === '0 0'), 'no fog: the two invisible fog bands have no animation at all, not even a paused one (v482: Safari works on that one too) ' + JSON.stringify(fog));

    section('rest: 20 s without a touch');
    const before = await moving(p);
    await p.mouse.move(200, 400); await p.mouse.down(); await p.mouse.up();
    await p.clock.runFor(14000);
    ok(await p.evaluate(() => rudyRest.held()) === 0, '14 s after a touch nothing is held yet');
    await p.clock.runFor(12000);
    const held = await p.evaluate(() => rudyRest.held());
    ok(held >= 5 && before.includes('wgNudge'), `after 20 s ${held} decorative animations are finishing (${before.length} were moving)`);
    await p.waitForTimeout(5500);                    // CSS animations run in real time: the longest icon round is 3.4 s
    const rest = (await moving(p)).filter(n => !/^skyFlap$/.test(n));
    ok(!rest.length, 'the icons, the arrow, the rings and the colon have stopped ' + JSON.stringify(rest));
    const pose = await p.evaluate(() => [...document.querySelectorAll('.nav-btn.active svg, .hq-pay-ic, #slide-thumb .thumb-arrow, #place-switch .place-ic svg')].map(e => getComputedStyle(e).transform));
    ok(pose.length >= 4 && pose.every(t => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'), 'each in its normal pose, not halfway ' + JSON.stringify([...new Set(pose)]));
    await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(200);
    const again = await moving(p), missing = [...new Set(before)].filter(n => !/^sky/.test(n) && !again.includes(n));
    ok(!missing.length && await p.evaluate(() => rudyRest.held()) === 0, 'the first touch starts them all again ' + JSON.stringify(missing));

    section('the clock changes only its digits');
    const c1 = await p.evaluate(() => { const d = document.getElementById('hq-digital'); window.__colon = d.querySelector('.hq-colon'); return d.textContent; });
    await p.clock.runFor(61000);
    const c2 = await p.evaluate(() => { const d = document.getElementById('hq-digital'); return { t: d.textContent, same: d.querySelector('.hq-colon') === window.__colon, want: (n => [n.getHours(), n.getMinutes()].map(x => String(x).padStart(2, '0')).join(':'))(_ilWall()) }; });
    ok(/^\d\d:\d\d:\d\d$/.test(c1) && /^\d\d:\d\d:\d\d$/.test(c2.t) && c2.t.startsWith(c2.want) && c1.slice(0, 5) !== c2.t.slice(0, 5), `a minute later it shows the right time (${c1} → ${c2.t})`);
    ok(c2.same, 'the same colon: the clock is not built again every second');
    await p.evaluate(() => hqToggleFace());
    await p.waitForTimeout(600);
    const hand = () => p.evaluate(() => document.getElementById('clock-hand-sec').getAttribute('transform'));
    const h1 = await hand(); await p.clock.runFor(200); const h2 = await hand();
    ok(h1 !== h2, `the analog face: the second hand still glides (${h1} → ${h2})`);
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('rain keeps the full rate, fog moves');
  {
    const { ctx, p, errors } = await open(b, 'rain');
    if (await p.evaluate(() => document.body.classList.contains('sky-gl'))) { await p.clock.runFor(9000); const n = await drawsIn(p, 3000); ok(n >= 55, `rain: ${n} draws in 3 s`); }
    await ctx.close();
    const f = await open(b, 'fog');
    const fog = await f.p.evaluate(() => [...document.querySelectorAll('.sky-fog')].map(e => e.getAnimations().filter(a => a.animationName === 'skyFog').map(a => a.playState).join()));
    ok(fog.length === 2 && fog.every(s => s === 'running'), 'fog: both bands move ' + JSON.stringify(fog));
    ok(!errors.length && !f.errors.length, 'no page errors');
    await f.ctx.close();
  }

  section('typed text is always shown as text');
  {
    const { ctx, p, errors } = await open(b, 'few');
    const r = await p.evaluate(() => {
      const bad = '<img src=x onerror="window.__hit=1">';
      localStorage.setItem('tt_editlog', JSON.stringify([{ empId: 'a1', editorName: bad, ts: Date.now(), before: { checkIn: '06:00', checkOut: '16:00' }, after: { date: '2026-12-01', checkIn: '06:00', checkOut: '17:00', note: bad } }]));
      openEditLog('a1');
      const log = document.getElementById('log-list');
      employees.push({ id: 'x9', name: `O'Neil "x" ${bad}`, email: 'x9@example.com', dept: bad });
      const ta = document.createElement('textarea'); document.body.append(ta); let got = null; const real = window.insertMention;
      showMentionSuggest(ta, 'neil'); window.insertMention = (id, name) => { got = [id, name]; };
      const it = document.querySelector('#mention-suggest-pop .mention-suggest-item'); if (it) it.click(); window.insertMention = real;
      return { log: log.querySelectorAll('img').length, note: log.textContent.includes('onerror='), pop: document.querySelectorAll('#mention-suggest-pop img').length, got, name: employees[employees.length - 1].name };
    });
    await p.waitForTimeout(300);
    ok(r.log === 0 && r.note, 'the edit history shows a note with markup as text');
    ok(r.pop === 0 && r.got && r.got[0] === 'x9' && r.got[1] === r.name, 'the @mention list too, and a name with quotes still works when tapped');
    ok(!(await p.evaluate(() => window.__hit)), 'nothing in it runs');
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
})().catch(crash).finally(async () => { try { await b.close(); } catch (e) {} finish(); });
