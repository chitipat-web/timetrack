// The top of home: the date line names Israel's time zone as it is that day — IST in winter (UTC+2), IDT in summer
// (UTC+3) — whatever zone the phone itself is set to (v445).
'use strict';
const { ok, section, finish, crash, launch, openApp, WORKER } = require('../lib/harness');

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
})().catch(crash).finally(async () => { if (b) await b.close().catch(() => {}); finish(); });
