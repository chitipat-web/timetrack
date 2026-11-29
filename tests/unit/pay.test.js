// The pay formula (index.html regions "pay-formula" and "pay-month"), run in Node. Expected values worked out by hand
// from the owner's employer rule: count from the next full hour after the first check-in, last out − that start − 3 h on
// a normal day (0 on a Friday or a day that ends by 14:00); OT = paid time above 8.6 h a day. From Nov 2026 ₪35 an hour
// and ₪44 per OT hour; before it ₪35.40 with OT ×125% for 2 h, then ×150%.
'use strict';
const { ok, section, finish, crash, near, loadRegions } = require('../lib/harness');

try {
  const api = loadRegions(['pay-formula', 'pay-month'],
    ['getPayCfg', '_parseBrk', '_hm', '_tm', '_dayPaidMin', '_isPackDay', 'dayOTMin', '_normDayOT', 'salMonthStats', 'PAY_DEFAULT'],
    { user: { id: 'u2', name: 'Test', role: 'employee' } });
  const { getPayCfg, _parseBrk, _hm, _tm, _dayPaidMin, dayOTMin, _normDayOT, salMonthStats } = api;
  const nov = getPayCfg(2026, 10), oct = getPayCfg(2026, 9);
  const day = (date, ss, c = nov) => _dayPaidMin(date, ss.map(([a, b]) => [_tm(a), _tm(b)]), c, false);

  section('times');
  ok(_tm('05:52') === 352 && _tm('18:32') === 1112 && _tm('') === 0 && _tm(null) === 0, '_tm: "05:52" → 352 min, empty → 0');
  ok(_hm(352) === '05:52' && _hm(1112) === '18:32', '_hm: 352 → "05:52"');
  ok(JSON.stringify(_parseBrk('09:00-09:20, 12:20-13:00')) === '[[540,560],[740,780]]' && JSON.stringify(_parseBrk('x, 10:00-09:00')) === '[]', '_parseBrk: two windows; bad and backwards parts ignored');

  section('the month\'s formula');
  ok(nov.rate === 35 && nov.otRate === 44 && nov.dN === 180 && nov.dF === 0 && nov.otAfter === 8.6 && nov.fromStart && !nov.old, 'Nov 2026: ₪35, OT ₪44, −3:00 a normal day, OT after 8.6 h, from the next full hour');
  ok(oct.rate === 35.40 && oct.otRate === 0 && oct.old, 'Oct 2026 (before Nov 2026): ₪35.40, OT ×125% / ×150%');
  ok(getPayCfg().old === false && getPayCfg().rate === 35, 'no month given → the current rates');
  api.store['tt_sal_cfg_u2'] = JSON.stringify({ v: 2, rate: 40, otAfter: 9 });
  ok(getPayCfg(2026, 10).rate === 40 && getPayCfg(2026, 10).otAfter === 9, 'own saved formula (v2): rate 40, OT after 9 h');
  api.store['tt_sal_cfg_u2'] = JSON.stringify({ rate: 40 });
  ok(getPayCfg(2026, 10).rate === 35, 'a rate saved before v2 (the old ₪35.40 era) is ignored → 35');
  api.store['tt_sal_cfg_u2'] = JSON.stringify({ v: 2, dN: -5, otAfter: 'x' });
  ok(getPayCfg(2026, 10).dN === 180 && getPayCfg(2026, 10).otAfter === 8.6, 'bad saved values → defaults');
  api.store['tt_sal_cfg_u2'] = '{broken';
  ok(getPayCfg(2026, 10).rate === 35, 'unreadable saved formula → defaults');
  delete api.store['tt_sal_cfg_u2'];
  ok(getPayCfg(2026, 10, 'u3').rate === 35, 'someone else\'s formula (not on this phone) → defaults');

  section('one day');
  let d = day('2026-11-08', [['05:52', '12:20'], ['12:57', '18:32']]);   // Sunday, out at lunch and back
  ok(d && d.min === 572 && d.raw === 723 && !d.fri && d.pack, 'Sun 05:52–12:20 + 12:57–18:32: from 06:00 to 18:32 − 3:00 = 9:32 (572 min); card 12:03');
  d = day('2026-11-13', [['05:50', '13:30']]);                            // Friday
  ok(d && d.min === 450 && d.fri, 'Fri 05:50–13:30: no deduction on a Friday → 7:30');
  d = day('2026-11-09', [['05:55', '13:55']]);                            // Monday, out by 14:00
  ok(d && d.min === 475 && !d.fri, 'Mon 05:55–13:55: a day that ends by 14:00 has no deduction → 7:55');
  d = day('2026-11-10', [['06:01', '16:30']]);
  ok(d && d.min === 390, 'Tue 06:01–16:30: counts from 07:00 → 16:30 − 07:00 − 3:00 = 6:30');
  d = day('2026-11-10', [['06:00', '16:30']]);
  ok(d && d.min === 450, 'Tue 06:00 sharp: counts from 06:00 → 7:30');
  d = day('2026-11-10', [['06:00', '10:00'], ['09:30', '12:00']]);
  ok(d && d.raw === 360 && d.min === 360, 'overlapping sessions are merged (06:00–12:00, ends by 14:00 → 6:00)');
  ok(day('2026-11-10', [['10:00', '09:00']]) === null && day('2026-11-10', []) === null, 'no valid session → null');
  d = _dayPaidMin('2026-11-10', [[_tm('06:00'), _tm('16:30')]], Object.assign({}, nov, { packBrk: true }), true);
  ok(d && d.pack && d.min === 630 - 20 - 40, 'old packing-house rule (opt-in): only the break windows come off (10:30 − 0:20 − 0:40)');

  section('OT of a day, and where it is stored');
  api.setRecords([
    { id: 'r1', empId: 'u2', date: '2026-11-08', checkIn: '05:52', checkOut: '12:20', otMin: 0 },
    { id: 'r2', empId: 'u2', date: '2026-11-08', checkIn: '12:57', checkOut: '18:32', otMin: 0 },
    { id: 'r3', empId: 'u2', date: '2026-11-09', checkIn: '05:55', checkOut: '13:55', otMin: 7 },
  ]);
  ok(dayOTMin('u2', '2026-11-08') === 56, 'OT 9:32 − 8:36 = 56 min');
  ok(dayOTMin('u2', '2026-11-09') === 0, 'a 7:55 day has no OT');
  const arr = [
    { id: 'r1', empId: 'u2', date: '2026-11-08', checkIn: '05:52', checkOut: '12:20', otMin: 0 },
    { id: 'r2', empId: 'u2', date: '2026-11-08', checkIn: '12:57', checkOut: '18:32', otMin: 0 },
    { id: 'r3', empId: 'u2', date: '2026-11-09', checkIn: '05:55', checkOut: '13:55', otMin: 7 },
  ];
  const n = _normDayOT(arr, 'u2');
  ok(n === 2 && arr[0].otMin === 0 && arr[1].otMin === 56 && arr[2].otMin === 0, 'the day\'s OT goes on its last session (56), wrong values fixed (7 → 0): 2 changed');
  ok(_normDayOT(arr, 'u2') === 0, 'running it again changes nothing');
  api.setRecords([{ id: 'o1', empId: 'u2', date: '2026-11-08', checkIn: '05:52', checkOut: null }]);
  ok(dayOTMin('u2', '2026-11-08', '18:32') === 56, 'still at work: the open session counts up to "now" (05:52 → 18:32: paid 9:32 → OT 56 min)');

  section('a month');
  api.setRecords([
    { id: 'r1', empId: 'u2', date: '2026-11-08', checkIn: '05:52', checkOut: '12:20', otMin: 0 },
    { id: 'r2', empId: 'u2', date: '2026-11-08', checkIn: '12:57', checkOut: '18:32', otMin: 56 },
    { id: 'r3', empId: 'u2', date: '2026-11-09', checkIn: '05:55', checkOut: '13:55', otMin: 0 },
    { id: 'x1', empId: 'u3', date: '2026-11-09', checkIn: '05:00', checkOut: '20:00', otMin: 0 },   // someone else
    { id: 'x2', empId: 'u2', date: '2026-11-10', checkIn: '06:00', checkOut: null, otMin: 0 },        // still open
  ]);
  let s = salMonthStats('u2', 10, 2026);
  ok(s.days === 2 && s.fridays === 0 && s.packDays === 1, '2 finished days (the open one and someone else\'s are not counted)');
  ok(near(s.rawH, 1203 / 60) && near(s.paidH, 1047 / 60) && near(s.regH, 991 / 60) && near(s.o125H, 56 / 60) && s.o150H === 0, 'card 20:03, paid 17:27, regular 16:31, OT 0:56');
  ok(near(s.pay, 37149 / 60) && near(s.pay, 619.15), 'pay = 35 × 991/60 + 44 × 56/60 = ₪619.15');
  api.setRecords([
    { id: 'o1', empId: 'u2', date: '2026-10-12', checkIn: '05:52', checkOut: '19:07' },   // 10:07 paid → OT 1:31
    { id: 'o2', empId: 'u2', date: '2026-10-13', checkIn: '06:00', checkOut: '21:00' },   // 12:00 paid → OT 3:24
  ]);
  s = salMonthStats('u2', 9, 2026);
  ok(near(s.o125H, (91 + 120) / 60) && near(s.o150H, 84 / 60), 'Oct: OT 1:31 all at ×125%; OT 3:24 = 2:00 at ×125% + 1:24 at ×150%');
  ok(near(s.pay, 35.40 * ((516 + 516) + 1.25 * (91 + 120) + 1.5 * 84) / 60), 'Oct pay = 35.40 × (17:12 + 1.25 × 3:31 + 1.5 × 1:24) = ₪' + s.pay.toFixed(2));
} catch (e) { crash(e); }
finish();
