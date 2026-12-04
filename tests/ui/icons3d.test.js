// The 3D icons (v457). The robot module draws the app's 3D icons with three.js (WebGL) and reads each one back as a
// picture; on the owner's iPhone they came out empty, and the สวน / โรงแพ็ค buttons showed no icon at all — only the
// space kept for one. Now a bake is looked at before it is used: a good one replaces the flat icons; an empty one leaves
// the flat icons, is noted (Settings → สถานะระบบ → เวลาเปิดแอพ) and is not tried again in the same version — the next
// version tries once more. The empty case is made here the way the iPhone made it: WebGL pictures read back blank.
// three.js is blocked in every other UI test (drawn in software it is slow); here it is let through.
'use strict';
const { ok, section, finish, crash, launch, openApp, WORKER } = require('../lib/harness');

const AT = '2026-12-04T09:19:00+02:00';
const GLASS = { tt_ui: 'glass', rudy_ios: '0', tt_sky: '1', tt_clock_face: 'digital' };
// What the place buttons show — the 3D picture or the flat icon — and its size on screen.
const icons = p => p.evaluate(() => [...document.querySelectorAll('#place-switch .place-ic')].map(e => {
  const img = e.querySelector('img'), svg = e.querySelector('svg'), r = (img || svg || e).getBoundingClientRect();
  return { kind: img ? '3d' : svg ? 'flat' : 'none', w: Math.round(r.width), h: Math.round(r.height) };
}));
const noted = p => p.evaluate(() => JSON.parse(localStorage.getItem('rudy_ico3d') || 'null'));
const baked = (p, s) => p.waitForFunction(s => { const r = JSON.parse(localStorage.getItem('rudy_ico3d') || 'null'); return !!(r && r.s === s && window.RB_ICONS); }, s, { timeout: 90000 }).catch(() => {});
// The iPhone's failure: a WebGL canvas reads back as an empty picture of the same size. Counts the read-backs.
function blankWebGL() {
  const gl = new WeakSet(), get = HTMLCanvasElement.prototype.getContext, url = HTMLCanvasElement.prototype.toDataURL;
  window.__glReads = 0;
  HTMLCanvasElement.prototype.getContext = function (t) { const c = get.apply(this, arguments); if (c && /webgl/i.test(t)) gl.add(this); return c; };
  HTMLCanvasElement.prototype.toDataURL = function () {
    if (!gl.has(this)) return url.apply(this, arguments);
    window.__glReads++; const b = document.createElement('canvas'); b.width = this.width; b.height = this.height; return url.apply(b, arguments);
  };
}

let b;
(async () => {
  b = await launch();

  section('a good bake: the 3D icons on the buttons');
  let sig = '';
  {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: AT, storage: GLASS, three: true, settle: 1500 });
    await baked(p, 'ok');
    const n = await noted(p), ic = await icons(p);
    sig = n && n.sig || '';
    ok(n && n.s === 'ok' && /^rb-icons-/.test(n.sig) && /^v\d+$/.test(n.v), `the bake is looked at and noted as good ${JSON.stringify(n)}`);
    ok(ic.length === 2 && ic.every(i => i.kind === '3d' && i.w >= 30 && i.h >= 30), `both buttons show the 3D picture ${JSON.stringify(ic)}`);
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('an empty bake (as on the iPhone): the flat icons stay');
  let blank = null;
  {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: AT, storage: GLASS, three: true, init: blankWebGL, settle: 1500 });
    await baked(p, 'blank');
    blank = await noted(p);
    const ic = await icons(p), reads = await p.evaluate(() => window.__glReads), keys = await p.evaluate(() => Object.keys(window.RB_ICONS || {}));
    ok(reads > 0 && blank && blank.s === 'blank' && blank.sig === sig, `the bake ran (${reads} pictures read back empty) and is noted as empty ${JSON.stringify(blank)}`);
    ok(ic.length === 2 && ic.every(i => i.kind === 'flat' && i.w >= 16 && i.h >= 16), `both buttons keep their flat icon, visible ${JSON.stringify(ic)}`);
    ok(!keys.some(k => k !== 'robot'), `none of the empty pictures is used ${JSON.stringify(keys)}`);
    const html = await p.evaluate(() => window.rudyBootHtml());
    ok(/ไอคอน 3 มิติ \(ปุ่ม สวน \/ โรงแพ็ค\): เครื่องนี้วาดออกมาว่างเปล่า — ใช้ไอคอนแบนแทน \(v\d+\)/.test(html), 'Settings → สถานะระบบ → เวลาเปิดแอพ says so');
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('the next start, same version: not baked again');
  {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: AT, storage: Object.assign({ rudy_ico3d: JSON.stringify(blank) }, GLASS), three: true, init: blankWebGL, settle: 1500 });
    await p.waitForFunction(() => !!window.RB_ICONS, null, { timeout: 90000 }).catch(() => {});
    await p.waitForTimeout(3000);   // a bake, had one started, would be reading pictures back by now
    const ic = await icons(p), reads = await p.evaluate(() => window.__glReads);
    ok(reads === 0 && ic.every(i => i.kind === 'flat'), `no bake (${reads} pictures read back), the flat icons ${JSON.stringify(ic)}`);
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('a new version: tries once more');
  {
    const old = Object.assign({}, blank, { v: 'v400' });
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: AT, storage: Object.assign({ rudy_ico3d: JSON.stringify(old) }, GLASS), three: true, settle: 1500 });
    await baked(p, 'ok');
    const n = await noted(p), ic = await icons(p);
    ok(n && n.s === 'ok' && n.v !== 'v400' && ic.every(i => i.kind === '3d'), `baked again — good this time, the 3D icons ${JSON.stringify([n && n.s, n && n.v, ic.map(i => i.kind)])}`);
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
})().catch(crash).finally(async () => { if (b) await b.close().catch(() => {}); finish(); });
