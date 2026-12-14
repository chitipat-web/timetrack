// The top of home.
//  - The date line names Israel's time zone as it is that day — IST in winter (UTC+2), IDT in summer (UTC+3) —
//    whatever zone the phone itself is set to (v445).
//  - The live weather sky behind it (v446, iPhone look, dark): drawn on home only, from the weather and the sun; stops
//    on another page, in the background or switched off (the still gradient returns); survives a lost WebGL context;
//    one still frame in battery-saver mode. Where the browser has no WebGL, the still gradient simply stays. Switched
//    off or in light mode from the start, no WebGL is made at all (v449).
'use strict';
const { ok, section, finish, crash, launch, openApp, WORKER } = require('../lib/harness');

const D = '2026-12-02', SUN = { sunrise: 378, sunset: 998 };   // Tsofar, early December: 06:18 / 16:38
const wx = (at, code, cloud) => JSON.stringify(Object.assign({ ts: Date.parse(at), date: D, code, isDay: 1, cloud, temp: 17, days: [] }, SUN));
const sky = (at, code, cloud, more) => Object.assign({ rudy_live_sky: '1', tt_sky_wx: wx(at, code, cloud) }, more || {});
const isClear = c => /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(c);

let b;
(async () => {
  b = await launch();

  section('the date line\'s time zone');
  for (const [when, tz, want, clock] of [
    ['2026-12-02T10:00:00+02:00', 'Asia/Jerusalem', 'IST', '10:00'],   // winter
    ['2026-07-15T10:00:00+03:00', 'Asia/Jerusalem', 'IDT', '10:00'],   // summer
    ['2026-12-02T10:00:00+02:00', 'Asia/Bangkok', 'IST', '10:00'],     // a phone set to Bangkok time: still Israel's
    ['2026-03-27T10:00:00+03:00', 'Asia/Jerusalem', 'IDT', '10:00'],   // the Friday summer time starts
    ['2026-10-25T10:00:00+02:00', 'Asia/Jerusalem', 'IST', '10:00'],   // the Sunday winter time starts
  ]) {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: when, tz, settle: 2500 });
    const txt = await p.evaluate(() => (document.getElementById('ha-greet-hi') || {}).textContent || '');
    ok(txt.endsWith(clock + ' ' + want) && !errors.length, `${when} (phone in ${tz}): "${txt}"`);
    await ctx.close();
  }

  section('legacy weather sky grading (Ultra)');
  {
    const at = `${D}T13:25:00+02:00`;
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: at, settle: 3000, storage: sky(at, 2, 55,
      { rudy_ios:'0', tt_ui:'glass', tt_sky:'1', tt_ultra:'1' }),
      init: () => {
        const gl = window.WebGLRenderingContext && WebGLRenderingContext.prototype;
        if (!gl) return;
        const draw = gl.drawArrays;
        gl.drawArrays = function(...args) {
          const out = draw.apply(this,args);
          if(this.canvas.id !== 'sky-gl') return out;
          const prog = this.getParameter(this.CURRENT_PROGRAM), u = this.getUniformLocation(prog,'uWeatherLook');
          if(!u) return out;
          const grade = this.getUniform(prog,u);
          if(grade === 1) window.__skyDraws = (window.__skyDraws || 0) + 1;
          if(grade === 1 && !window.__windMoved){
            const loc = this.getUniformLocation(prog,'uWind');
            if(loc){
              const wind = this.getUniform(prog,loc);
              if(!window.__windStart) window.__windStart = [...wind];
              else window.__windMoved = wind.some((v,i) => v !== window.__windStart[i]);
            }
          }
          if(!window.__weatherFrame || window.__weatherFrame.grade !== grade){
            const color = new Uint8Array(4);
            this.readPixels(Math.round(this.drawingBufferWidth*.44),Math.round(this.drawingBufferHeight*.68),1,1,this.RGBA,this.UNSIGNED_BYTE,color);
            const sun = this.getUniform(prog,this.getUniformLocation(prog,'uSunPos'));
            window.__weatherFrame = { grade, color:[...color], sun:[...sun] };
          }
          return out;
        };
      }
    });
    const classic = await p.evaluate(() => ({
      selected: document.querySelector('#theme-pick [data-t="sky"]').getAttribute('aria-checked'),
      gl: document.body.classList.contains('sky-gl'), scene: !!document.querySelector('#sky-scene'),
      weather: document.body.getAttribute('data-sky-wx'), frame: window.__weatherFrame || null,
      slide: document.querySelector('#slide-label').getBoundingClientRect().height > 0
    }));
    ok(classic.selected === 'true' && classic.scene && classic.weather === 'cloudy' && classic.slide, 'legacy cloudy weather keeps clock controls visible');
    const terrain = p.locator('#sky-scene > .sky-terrain');
    await p.waitForFunction(() => {
      const i = document.querySelector('#sky-scene > .sky-terrain');
      return i && i.complete && i.naturalWidth > 0;
    },null,{timeout:10000});
    const look = () => terrain.evaluate(e => {
      const cs = getComputedStyle(e);
      return { filter:cs.filter, opacity:cs.opacity, pointer:cs.pointerEvents, display:cs.display };
    });
    const haze = p.locator('#sky-scene > .sky-haze');
    const light = () => haze.evaluate(e => {
      const cs = getComputedStyle(e), slope = getComputedStyle(e,'::before');
      return { image:cs.backgroundImage, display:cs.display, pointer:cs.pointerEvents, lit:slope.content !== 'none',
        side:cs.getPropertyValue('--sun-side').trim(), glow:cs.getPropertyValue('--ridge-glow').trim() };
    });
    const day = await light();
    ok(day.display === 'block' && day.pointer === 'none' && day.image.includes('radial-gradient'),
      'atmospheric light is visible and lets taps through');
    if (classic.gl) {
      const [x,y] = await haze.evaluate(e => ['--ridge-x','--ridge-y'].map(k => Number(getComputedStyle(e).getPropertyValue(k))));
      const sun = classic.frame && classic.frame.sun;
      ok(x > .5 && x < .8 && y < .35 && sun && Math.abs(sun[0]-x) < .001 && Math.abs(sun[1]+y-1) < .001,
        'afternoon light and the WebGL sun agree above the right ridge');
      const pausedAt = await p.evaluate(() => {
        document.getElementById('slide-action').classList.add('is-dragging');
        return window.__skyDraws;
      });
      await p.waitForTimeout(300);
      const held = await p.evaluate(() => {
        document.getElementById('slide-action').classList.remove('is-dragging');
        return window.__skyDraws;
      });
      await p.waitForFunction(n => window.__skyDraws > n, held, {timeout:10000});
      ok(pausedAt > 0 && held === pausedAt, 'clouds pause while dragging the clock slider and resume after its return');
    }
    const clearLook = await look();
    for (const phase of ['dawn', 'dusk']) {
      await p.evaluate(ph => {
        window.__skyForcePhase = ph;
        document.dispatchEvent(new Event('visibilitychange'));
      }, phase);
      const low = await light();
      ok(low.side === (phase === 'dawn' ? '20%' : '80%') && low.image !== day.image && low.image !== 'none',
        phase + ' light follows the sun over the valley');
    }
    ok(clearLook.display === 'block' && clearLook.pointer === 'none', 'the landscape is present but never intercepts a tap');
    await p.evaluate(cached => {
      localStorage.setItem('tt_sky_wx',cached);
      document.dispatchEvent(new Event('visibilitychange'));
    },wx(at, 95, 100));
    const stormLook = await look();
    const storm = await light();
    ok(storm.glow === 'transparent' && !storm.lit, 'storm clouds suppress the sunset glow and direct light on the slopes');
    ok(await p.evaluate(() => document.body.dataset.skyWx === 'storm') && stormLook.filter !== clearLook.filter,
      'a new cached weather code changes the mountain lighting without a reload');
    await p.evaluate(cached => {
      localStorage.setItem('tt_sky_wx',cached);
      window.__skyForcePhase = 'night';
      document.dispatchEvent(new Event('visibilitychange'));
    },wx(at, 2, 55));
    const nightLook = await look();
    const night = await light();
    ok(night.glow === 'transparent' && !night.lit, 'night has no sunlight');
    ok(nightLook.filter !== stormLook.filter && Number(nightLook.opacity)<1, 'mountains dim at night');
    if(classic.gl){
      ok(classic.frame && classic.frame.grade === 1 && classic.frame.color.slice(0,3).some(x=>x>20), 'legacy mode draws the scoped new shader and non-empty pixels');
      ok(await p.evaluate(() => window.__windMoved), 'the cloud field advances while the weather sky is running');
      await p.evaluate(() => themePick('glass'));
      await p.waitForFunction(() => !!window.__weatherFrame && window.__weatherFrame.grade === 0,null,{timeout:10000});
      ok(await p.evaluate(() => document.body.classList.contains('lg')), 'switching to Liquid Glass opts out of the new grading immediately');
    }else{
      ok(!classic.frame && !errors.length, 'no WebGL here: the legacy CSS scenery remains available');
      await p.evaluate(() => themePick('glass'));
    }
    ok((await light()).display === 'none', 'switching to glass removes the ridge lighting');
    ok((await look()).display === 'none', 'the mountains are hidden outside the selected legacy theme');
    ok(!errors.length, 'no page errors from the legacy sky ' + JSON.stringify(errors.slice(0,2)));
    await ctx.close();

    if(classic.gl){
      section('a still valley during a busy first paint');
      const reduced = { newContext: opts => b.newContext({ ...opts, reducedMotion:'reduce' }) };
      const start = D+'T16:10:00+02:00';
      const still = await openApp(reduced, { user: WORKER, time: start,
        storage: sky(start, 0, 5, { rudy_ios:'0', tt_ui:'glass', tt_sky:'1' }),
        init: () => { window.__rudyBusyUntil = performance.now()+60000; }
      });
      const frame = await still.p.evaluate(() => {
        const gl = document.querySelector('#sky-gl')?.getContext('webgl');
        if(!gl) return false;
        const pixel = new Uint8Array(4);
        gl.readPixels(Math.floor(gl.drawingBufferWidth*.5),Math.floor(gl.drawingBufferHeight*.75),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        return performance.now() < window.__rudyBusyUntil && pixel.slice(0,3).some(v => v > 20);
      });
      ok(frame && !still.errors.length, 'reduced motion leaves a visible frame even while page transitions pause animation');
      await still.ctx.close();
    }
  }

  section('mountain daylight without WebGL, phone set to Bangkok');
  {
    const at = hm => new Date(D + 'T' + hm + ':00+02:00');
    const { ctx, p, errors } = await openApp(b, { user: WORKER, time: at('06:00'), tz:'Asia/Bangkok',
      storage: sky(at('06:00'), 0, 5, { rudy_ios:'0', tt_ui:'glass', tt_sky:'1' }),
      init: () => { window.__skyNoGL = true; }
    });
    const sample = async hm => {
      await ctx.clock.setFixedTime(at(hm));
      return p.evaluate(() => {
        document.dispatchEvent(new Event('visibilitychange'));
        const s = document.querySelector('#sky-scene .sky-sun'), r = s.getBoundingClientRect();
        const slope = getComputedStyle(document.querySelector('.sky-haze'),'::before');
        return { x:(r.left+r.width/2)/innerWidth, y:(r.top+r.height/2)/innerHeight,
          mask:slope.maskImage, light:slope.content === 'none' ? 0 : Number(slope.opacity),
          phase:document.body.dataset.sky, dim:Number(getComputedStyle(s).getPropertyValue('--ridge-dim')) };
      });
    };
    const early = await sample('06:00'), sunrise = await sample('06:18');
    ok(early.phase === 'dawn' && early.dim > 0 && sunrise.dim === 0 && sunrise.y < early.y && sunrise.x < .25,
      'the valley brightens at the cached Israel sunrise');
    const east = await sample('06:45'), before = await sample('07:02'), after = await sample('07:03');
    ok(early.light === 0 && east.light > .9 && before.phase === 'dawn' && after.phase === 'day' &&
      before.light > after.light && after.light > .5 && before.light-after.light < .03,
      'the sun reaches the opposite slope gradually and keeps lighting it across the dawn/day boundary');
    const morning = await sample('08:00'), noon = await sample('11:30'), afternoon = await sample('15:00');
    ok([morning,noon,afternoon].every(s => s.phase === 'day') && morning.x < noon.x && noon.x < afternoon.x &&
      morning.y > noon.y && noon.y < afternoon.y, 'the sun crosses the sky without a reload or phase change');
    const west = await sample('16:10'), sunset = await sample('16:38'), late = await sample('17:10');
    ok(east.mask !== 'none' && west.mask !== 'none' && east.mask !== west.mask &&
      noon.light === 0 && west.light > .5 && late.light === 0,
      'different slopes catch low morning and evening light, with no grazing light at noon or after sunset');
    ok(sunset.phase === 'dusk' && sunset.x > .75 && sunset.y < late.y && late.dim > sunset.dim,
      'the sun sets on the opposite ridge and the valley dims');
    ok(!errors.length && !await p.locator('#sky-gl').count(), 'CSS scenery works without a WebGL canvas or page errors');
    await ctx.close();
  }

  section('the live sky');
  const AM = `${D}T10:00:00+02:00`;
  let { ctx, p, errors } = await openApp(b, { user: WORKER, time: AM, settle: 3000, storage: sky(AM, 0, 4) });
  const S = () => p.evaluate(() => window.rudyLiveSky ? window.rudyLiveSky.state() : null);
  const liveClass = () => p.evaluate(() => document.documentElement.classList.contains('ios-live'));
  let st = await S();
  if (!st || !st.gl) {
    // this browser build has no WebGL: the module must leave the page exactly as before
    const bg = await p.evaluate(() => getComputedStyle(document.getElementById('app-shell')).backgroundImage);
    ok(!(await liveClass()) && /gradient/.test(bg) && !errors.length, `no WebGL here — the still gradient stays (${bg.slice(0, 40)}…), no page errors`);
    await ctx.close();
    return;
  }
  ok(st.live && st.running && !st.still && (await liveClass()), `home, iPhone look, dark: the live sky runs ${JSON.stringify(st)}`);
  const lay = await p.evaluate(() => { const c = document.getElementById('ios-live-sky'), r = c.getBoundingClientRect();
    return { d: getComputedStyle(c).display, top: r.top + document.body.scrollTop, h: r.height, w: r.width, vw: document.body.clientWidth, app: document.getElementById('app-shell').getBoundingClientRect().width, body: getComputedStyle(document.body).backgroundColor,
      shell: getComputedStyle(document.getElementById('app-shell')).backgroundColor, wide: document.documentElement.scrollWidth > innerWidth + 1 }; });
  // full width = the app's width: the body is the page's scroll box, and a desktop WebKit draws an 8 px scrollbar
  // inside it (an iPhone's floats over the page), so the app and the sky are both 8 px narrower there
  ok(lay.d === 'block' && lay.top === 0 && lay.h === 620 && lay.w === lay.vw && lay.w === lay.app && isClear(lay.body) && isClear(lay.shell) && !lay.wide,
    `behind the top of home: 620 px at the top, full width, the page lets it through, no sideways scroll ${JSON.stringify(lay)}`);
  const top = await p.evaluate(() => rudyLiveSky.sample(.5, .97)), foot = await p.evaluate(() => rudyLiveSky.sample(.5, .02));
  ok(top && top[2] > 120 && top[2] > top[0] + 40, `a clear morning: blue at the top ${JSON.stringify(top)}`);
  ok(foot && Math.max(...foot) < 14, `fades into the page's black at the bottom ${JSON.stringify(foot)}`);
  const hit = await p.evaluate(() => { const el = document.elementFromPoint(120, 360); return el && el.id !== 'ios-live-sky'; });
  ok(hit, 'taps go to the app, not to the sky');

  await p.evaluate(() => showPage('history', document.querySelector('.nav-btn[data-page="history"]')));
  await p.waitForFunction(() => !!document.querySelector('#page-history.active'), null, { timeout: 10000 });
  await p.waitForTimeout(300);
  st = await S();
  const bodyBg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(!st.live && !st.running && !(await liveClass()) && !isClear(bodyBg), `another page: stopped, hidden, the page background back (${bodyBg})`);
  await p.evaluate(() => showPage('home', document.querySelector('.nav-btn[data-page="home"]')));
  await p.waitForFunction(() => !!document.querySelector('#page-home.active'), null, { timeout: 10000 });
  await p.waitForTimeout(300);
  st = await S();
  ok(st.live && st.running, 'back on home: running again');

  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  st = await S();
  ok(!st.live && !st.running, 'the app in the background: stopped');
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  ok((await S()).running, 'back on screen: running');

  await p.evaluate(() => rudyToggleLiveSky());
  st = await S();
  const off = await p.evaluate(() => ({ k: localStorage.getItem('rudy_live_sky'), bg: getComputedStyle(document.getElementById('app-shell')).backgroundImage }));
  ok(!st.live && !st.running && off.k === '0' && /gradient/.test(off.bg), `switched off: the still gradient again (${off.bg.slice(0, 30)}…)`);
  await p.evaluate(() => showPage('settings', document.querySelector('.nav-btn[data-page="settings"]')));
  await p.waitForFunction(() => !!document.querySelector('#page-settings.active'), null, { timeout: 10000 });
  await p.waitForTimeout(400);
  const row = await p.evaluate(() => { const r = document.getElementById('livesky-btn'); return { shown: !!r && getComputedStyle(r).display !== 'none', label: r && r.getAttribute('data-label'), on: r && r.getAttribute('data-on') }; });
  ok(row.shown && row.label === 'ท้องฟ้าเคลื่อนไหว' && row.on === '0', `Settings › ธีม: the "ท้องฟ้าเคลื่อนไหว" switch, off ${JSON.stringify(row)}`);
  await p.locator('#livesky-btn').click();
  await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.getElementById('livesky-btn').getAttribute('data-on') === '1' && localStorage.getItem('rudy_live_sky') === '1'), 'tapping it switches it back on');
  await p.evaluate(() => showPage('home', document.querySelector('.nav-btn[data-page="home"]')));
  await p.waitForFunction(() => !!document.querySelector('#page-home.active'), null, { timeout: 10000 });
  await p.waitForTimeout(300);
  ok((await S()).running, 'and the sky runs on home again');

  const lostOk = await p.evaluate(async () => {
    const canvas = document.getElementById('ios-live-sky');
    const x = canvas.getContext('webgl').getExtension('WEBGL_lose_context');
    if (!x) return 'no extension';
    // A software renderer may take over a second to deliver the loss. Wait for
    // each event and let dispatch finish before asking the browser to restore.
    const change = (event, trigger) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No ' + event + ' event')), 5000);
      canvas.addEventListener(event, () => {
        clearTimeout(timer);
        setTimeout(resolve, 0);
      }, { once:true });
      trigger();
    });
    await change('webglcontextlost', () => x.loseContext());
    const a = window.rudyLiveSky.state(), cls = document.documentElement.classList.contains('ios-live');
    await change('webglcontextrestored', () => x.restoreContext());
    const c = window.rudyLiveSky.state();
    return { lostOff: a.lost && !a.live && !cls, back: !c.lost && c.live && c.running };
  });
  ok(lostOk === 'no extension' || (lostOk.lostOff && lostOk.back), `WebGL context lost → the gradient; restored → the sky again ${JSON.stringify(lostOk)}`);
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();

  // the scene follows the weather and the sun
  const PM = `${D}T20:30:00+02:00`, ST = `${D}T15:00:00+02:00`;
  ({ ctx, p, errors } = await openApp(b, { user: WORKER, time: PM, settle: 2500, storage: sky(PM, 0, 4) }));
  const night = await p.evaluate(() => [rudyLiveSky.sample(.5, .97), rudyLiveSky.scene()]);
  ok(night[0] && night[0][0] + night[0][1] + night[0][2] < 90 && night[1].elev < -.2, `20:30: a dark night sky ${JSON.stringify(night[0])} (sun ${night[1].elev.toFixed(2)})`);
  await ctx.close();
  ({ ctx, p, errors } = await openApp(b, { user: WORKER, time: ST, settle: 2500, storage: sky(ST, 95, 100) }));
  const storm = await p.evaluate(() => rudyLiveSky.scene());
  ok(storm.rain >= .8 && storm.bolt && storm.cover === 1, `a thunderstorm (code 95): rain ${storm.rain}, lightning ${storm.bolt}, cover ${storm.cover}`);
  await ctx.close();
  ({ ctx, p, errors } = await openApp(b, { user: WORKER, time: AM, settle: 2500, storage: sky(AM, 0, 4, { tt_lite: '1' }) }));
  st = await p.evaluate(() => rudyLiveSky.state());
  ok(st.live && st.still && !st.running, `battery saver: one still frame, nothing animates ${JSON.stringify(st)}`);
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();
  // switched off, the sky makes no WebGL at all — the switch is a real way out if the sky ever troubles a phone (v449)
  ({ ctx, p, errors } = await openApp(b, { user: WORKER, time: AM, settle: 2500, storage: sky(AM, 0, 4, { rudy_live_sky: '0' }) }));
  st = await S();
  ok(st && !st.live && !st.gl && !(await liveClass()), `switched off from the start: no WebGL made ${JSON.stringify(st)}`);
  await p.evaluate(() => rudyToggleLiveSky());
  await p.waitForTimeout(300);
  st = await S();
  ok(st.gl && st.live && st.running && (await liveClass()), `switched on later: WebGL made then, the sky runs ${JSON.stringify(st)}`);
  ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();
  ({ ctx, p, errors } = await openApp(b, { user: WORKER, time: AM, settle: 2500, storage: sky(AM, 0, 4, { tt_dark: 'light' }) }));
  st = await S();
  ok(st && !st.gl && !(await liveClass()), `light mode: the still sky as before, no WebGL made ${JSON.stringify(st)}`);
  await ctx.close();
  ({ ctx, p, errors } = await openApp(b, { user: WORKER, time: AM, settle: 2500, storage: sky(AM, 0, 4, { tt_ui: 'glass', rudy_ios: '0' }) }));
  const g = await p.evaluate(() => ({ cv: !!document.getElementById('ios-live-sky'), btn: getComputedStyle(document.getElementById('livesky-btn')).display }));
  ok(!g.cv && g.btn === 'none', `other looks: no live sky, no switch ${JSON.stringify(g)}`);
  await ctx.close();
})().catch(crash).finally(async () => { if (b) await b.close().catch(() => {}); finish(); });
