// Work-time report (PDF sheet): the admin picks whose report, a teammate's report (default pay formula, no salary
// lines), their own (with salary lines), the month the AI asked for, and an employee going straight to their own.
'use strict';
const { ok, section, finish, crash, launch, openApp, monthRecords, ADMIN, WORKER, WORKER2 } = require('../lib/harness');

function team() {
  const r = [
    ...monthRecords(ADMIN.id, '2026-11', 27, [['05:52', '19:07']]),
    ...monthRecords(WORKER.id, '2026-11', 27, [['05:50', '12:20'], ['12:57', '18:30']], { skip: [10], late: [4] }),
  ];
  for (let d = 1; d <= 27; d += 2) { const date = `2026-11-${String(d).padStart(2, '0')}`; if (new Date(date + 'T12:00:00').getDay() !== 6) r.push({ id: 't' + d, empId: WORKER2.id, date, checkIn: '06:00', checkOut: '16:00', otMin: 0, isLate: false }); }
  ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08'].forEach((date, i) => {
    r.push({ id: 'ou' + i, empId: WORKER.id, date, checkIn: '06:00', checkOut: '17:00', otMin: 0, isLate: false });
    r.push({ id: 'oa' + i, empId: ADMIN.id, date, checkIn: '06:00', checkOut: '18:00', otMin: 0, isLate: false });
  });
  return r;
}
const read = p => p.evaluate(() => {
  const o = document.getElementById('rpt-ov'); if (!o) return { open: false };
  return { open: o.classList.contains('open'), choose: o.classList.contains('rpt-choose'), printShown: getComputedStyle(o.querySelector('.rpt-print')).display !== 'none', title: document.title,
    picks: [...o.querySelectorAll('.rpt-pick-btn')].map(x => ({ id: x.getAttribute('data-rpt-emp'), name: x.querySelector('b').textContent, markup: !!x.querySelector('b b'), dept: x.querySelector('span').textContent })),
    who: [...o.querySelectorAll('.rpt-who dt,.rpt-who dd')].map(x => x.textContent), kpi: [...o.querySelectorAll('.rpt-k b')].map(x => x.textContent),
    rows: o.querySelectorAll('table.rpt-t tbody tr').length, rule: ((o.querySelector('.rpt-calc small') || {}).textContent || ''), head: (o.querySelector('.rpt-period') || {}).textContent || '' };
});
const statsMonth = p => p.evaluate(() => document.getElementById('stat-month').value + '/' + document.getElementById('stat-year').value);
const hm = m => Math.floor(Math.round(m) / 60) + ':' + String(Math.round(m) % 60).padStart(2, '0');

async function onStats(p) {
  await p.evaluate(() => showPage('stats', document.querySelector('.nav-btn[data-page="stats"]'))); await p.waitForTimeout(800);
  await p.evaluate(() => { document.getElementById('stat-month').value = '10'; document.getElementById('stat-year').value = '2026'; renderStats(); }); await p.waitForTimeout(400);
}

(async () => {
  const b = await launch();
  section('admin');
  let { ctx, p, errors } = await openApp(b, { user: ADMIN, records: team(), storage: { tt_sal_a1_2026_10: '12000' } });
  await onStats(p);
  const title0 = await p.evaluate(() => document.title);
  await p.click('#page-stats .btn-pdf'); await p.waitForTimeout(500);
  let s = await read(p);
  ok(s.open && s.choose && !s.printShown && s.title === 'เลือกรายงาน', 'PDF opens "ออกรายงานของใคร" (no print button while picking)');
  ok(s.picks.length === 3 && s.picks[0].id === ADMIN.id && s.picks[0].name === ADMIN.name + ' (ฉัน)' && s.head === 'ประจำเดือน พฤศจิกายน 2569', 'the team, me first: ' + s.picks.map(x => x.name).join(' | '));
  ok(s.picks.find(x => x.id === WORKER.id).name === WORKER.name && !s.picks.some(x => x.markup), 'names show as text (markup escaped)');
  await p.click(`#rpt-ov [data-rpt-emp="${WORKER.id}"]`); await p.waitForTimeout(500); s = await read(p);
  const want = await p.evaluate(id => { const st = salMonthStats(id, 10, 2026); return { paid: st.paidH * 60, ot: (st.o125H + st.o150H) * 60, days: st.days }; }, WORKER.id);
  ok(s.open && !s.choose && s.printShown && s.title === `รายงาน ${WORKER.name} พฤศจิกายน 2569`, 'teammate report in the same sheet: ' + s.title);
  ok(s.who.join('|') === `ชื่อ|${WORKER.name}|แผนก|Farm|หน่วยเวลา|ชั่วโมง:นาที`, 'their name and department, no salary lines ' + JSON.stringify(s.who));
  ok(s.kpi[0] === hm(want.paid) && s.kpi[1] === hm(want.ot) && s.kpi[2] === String(want.days) && s.kpi[3] === '1', `totals = the salary formula: paid ${s.kpi[0]} OT ${s.kpi[1]} days ${s.kpi[2]} late ${s.kpi[3]}`);
  ok(s.kpi[4] === '1' && /^สูตรคิดเงินมาตรฐานของแอป: /.test(s.rule) && s.rows === 28, 'the missed day 10 Nov is counted; "สูตรคิดเงินมาตรฐานของแอป"; 28 rows');
  await p.click('#rpt-ov .rpt-close'); await p.waitForTimeout(300); s = await read(p);
  ok(!s.open && s.title === title0, '✕ closes, page title back');
  await p.click('#page-stats .btn-pdf'); await p.waitForTimeout(400); await p.click(`#rpt-ov [data-rpt-emp="${ADMIN.id}"]`); await p.waitForTimeout(500); s = await read(p);
  ok(s.who.slice(0, 6).join('|') === `ชื่อ|${ADMIN.name}|แผนก|ทั่วไป|เงินเดือน|₪12,000` && /^สูตรเดียวกับหน้าเงินเดือน: /.test(s.rule), 'own report: salary lines, "สูตรเดียวกับหน้าเงินเดือน"');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); s = await read(p); ok(!s.open, 'Esc closes');
  await p.evaluate(id => exportPDF(id), WORKER2.id); await p.waitForTimeout(400); s = await read(p);
  ok(s.open && !s.choose && s.who[1] === WORKER2.name && s.who[3] === '—', 'exportPDF(id) opens that person straight away; no department → "—"');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  section('the month the AI asked for');
  await p.evaluate(() => _aiExport('pdf', 2026, 9)); await p.waitForTimeout(500); s = await read(p);
  ok(s.choose && s.head === 'ประจำเดือน ตุลาคม 2569' && await statsMonth(p) === '10/2026', 'AI "PDF ตุลาคม": the picker says October, the stats page stays on November');
  await p.click(`#rpt-ov [data-rpt-emp="${WORKER.id}"]`); await p.waitForTimeout(500); s = await read(p);
  ok(s.head === 'ประจำเดือน ตุลาคม 2569' && s.kpi[2] === '4' && await statsMonth(p) === '10/2026', 'the pick is October (4 days), stats page still November');
  ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close();

  section('employee');
  ({ ctx, p, errors } = await openApp(b, { user: WORKER, records: team(), storage: { tt_sal_u2_2026_10: '9999' } }));
  await onStats(p);
  await p.click('#page-stats .btn-pdf'); await p.waitForTimeout(500); s = await read(p);
  ok(s.open && !s.choose && !s.picks.length && s.who[1] === WORKER.name && s.who.includes('เงินเดือน') && /^สูตรเดียวกับหน้าเงินเดือน: /.test(s.rule), 'straight to their own report, with their own salary line');
  ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close(); await b.close();
})().catch(crash).finally(finish);
