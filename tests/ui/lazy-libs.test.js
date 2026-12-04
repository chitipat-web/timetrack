// The Excel and chart libraries load when first needed (v452), not on every open: the page loads neither; opening
// ตัวเลข loads xlsx (so its Excel button still saves the file straight from the tap) and draws its two charts once
// chart.js is here; Excel tapped before xlsx is ready asks for one more tap, then works; the team's month dashboard
// (admin) draws its two charts. Measured gain: about half the script work before the page is ready, ~10 MB less memory.
'use strict';
const fs = require('fs');
const { ok, section, finish, crash, launch, openApp, INDEX, ADMIN, WORKER, WORKER2, monthRecords } = require('../lib/harness');

const recs = [ADMIN, WORKER, WORKER2].flatMap(e => monthRecords(e.id, '2026-11', 27, [['05:52', '12:20'], ['12:57', '19:07']]));
const libs = p => p.evaluate(() => ({ chart: typeof Chart, xlsx: typeof XLSX }));
const drawn = (p, ids) => p.waitForFunction(ids => window.Chart && ids.every(id => Chart.getChart(document.getElementById(id))), ids, { timeout: 30000 }).then(() => true, () => false);
const hasXlsx = p => p.waitForFunction(() => typeof XLSX !== 'undefined', null, { timeout: 30000 }).then(() => true, () => false);
const toasts = p => p.evaluate(() => { window.__t = []; const st = showToast; window.showToast = showToast = function (m) { window.__t.push(String(m)); return st.apply(this, arguments); }; });
const openStats = p => p.evaluate(() => showPage('stats', document.querySelector('.nav-btn[data-page="stats"]')));

let b;
(async () => {
  b = await launch();

  section('opening the app');
  ok(!/<script[^>]+src="[^"]*(chart\.js|xlsx@)/.test(fs.readFileSync(INDEX, 'utf8')), 'the page itself has no <script> for chart.js or xlsx');
  let { ctx, p, errors } = await openApp(b, { user: ADMIN, records: recs, settle: 6000 });
  let l = await libs(p);
  ok(l.chart === 'undefined' && l.xlsx === 'undefined', `6 s after opening neither is loaded ${JSON.stringify(l)}`);

  section('ตัวเลข');
  await openStats(p);
  ok(await drawn(p, ['chart-hours', 'chart-ot']), 'its two charts are drawn once chart.js is here');
  ok(await hasXlsx(p), 'xlsx is loaded as the page opens');
  await p.evaluate(() => { window.__wb = null; XLSX.writeFile = (wb, fn) => { window.__wb = wb; window.__fn = fn; }; });
  await p.locator('#page-stats button[onclick="exportXLSX()"]').click();
  ok(await p.evaluate(() => !!window.__wb && /^RUDY_.*\.xlsx$/.test(window.__fn || '')), 'the Excel button saves the file at the first tap');
  await p.evaluate(() => { document.getElementById('stat-month').value = '9'; renderStats(); });
  ok(await p.waitForFunction(() => { const c = Chart.getChart(document.getElementById('chart-hours')); return c && c.data.labels.length === 31; }, null, { timeout: 10000 }).then(() => true, () => false),
    'another month: the charts are drawn again (October, 31 days)');
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();

  section('Excel tapped before xlsx is ready');
  ({ ctx, p, errors } = await openApp(b, { user: WORKER, records: recs, settle: 1500 }));
  await ctx.route(/xlsx@0\.18\.5/, async r => { await new Promise(res => setTimeout(res, 2500)); await r.fallback(); });   // a slow download
  await toasts(p);
  await openStats(p);
  await p.evaluate(() => { window.__wb = null; exportXLSX(); });
  let t = await p.evaluate(() => ({ t: window.__t.slice(), wb: !!window.__wb }));
  ok(!t.wb && t.t.length === 1 && /กำลังเตรียม Excel/.test(t.t[0]), `a tap before it is ready: no file yet, "${t.t[0]}"`);
  ok(await hasXlsx(p), 'xlsx arrives');
  await p.waitForTimeout(200);
  t = await p.evaluate(() => window.__t.slice());
  ok(t.some(x => /พร้อมแล้ว — แตะ Excel อีกครั้ง/.test(x)), 'then: "พร้อมแล้ว — แตะ Excel อีกครั้ง"');
  await p.evaluate(() => { XLSX.writeFile = (wb, fn) => { window.__wb = wb; window.__fn = fn; }; exportXLSX(); });
  ok(await p.evaluate(() => !!window.__wb), 'the next tap saves the file');
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();

  section("the team's month dashboard (admin)");
  ({ ctx, p, errors } = await openApp(b, { user: ADMIN, records: recs, settle: 1500 }));
  await p.evaluate(() => showPage('team', document.querySelector('.nav-btn[data-page="team"]')));
  await p.waitForTimeout(400);
  ok((await libs(p)).chart === 'undefined', 'chart.js not loaded yet when the dashboard is first drawn');
  await p.evaluate(() => switchTeamSub('monthly', document.querySelector('.team-subtab[onclick*="monthly"]')));
  ok(await drawn(p, ['dash-chart-attend', 'dash-chart-hours']), 'both of its charts are drawn once chart.js is here');
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();
})().catch(crash).finally(async () => { if (b) await b.close().catch(() => {}); finish(); });
