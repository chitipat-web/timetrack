// Excel / CSV export: one row per day, hours as numbers (paid hours and OT by the salary formula), totals = SUM =
// the salary page, notes quoted, the CSV's UTF-8 byte-order mark. XLSX_JS=path serves SheetJS from a local copy.
'use strict';
const { ok, section, finish, crash, near, launch, openApp, ADMIN } = require('../lib/harness');

function records() {
  const r = [];
  for (let d = 1; d <= 27; d++) {
    const date = `2026-11-${String(d).padStart(2, '0')}`, dw = new Date(date + 'T12:00:00').getDay();
    if (dw === 6 || d === 23) continue;
    if (dw === 5) { r.push({ id: 'f' + d, empId: ADMIN.id, date, checkIn: '05:56', checkOut: '16:00', otMin: 84, isLate: false, note: '' }); continue; }
    r.push({ id: 'a' + d, empId: ADMIN.id, date, checkIn: d === 15 ? '06:01' : '05:52', checkOut: '12:20', otMin: 0, isLate: d === 15, note: d === 3 ? 'ไปหาหมอ, "ด่วน"' : '' });
    r.push({ id: 'b' + d, empId: ADMIN.id, date, checkIn: '12:57', checkOut: '19:07', otMin: 91, isLate: false, note: '' });
  }
  r.push({ id: 't28', empId: ADMIN.id, date: '2026-11-28', checkIn: '07:10', checkOut: null, otMin: 0, isLate: false, note: '' });
  return r;
}

(async () => {
  const b = await launch();
  const { ctx, p, errors } = await openApp(b, { user: ADMIN, employees: [ADMIN], records: records(), storage: { tt_sal_a1_2026_10: '12000' } });
  if (process.env.XLSX_JS) await p.route('**/xlsx@0.18.5/dist/xlsx.full.min.js', r => r.fulfill({ path: process.env.XLSX_JS, contentType: 'application/javascript' }));
  await p.evaluate(() => showPage('stats', document.querySelector('.nav-btn[data-page="stats"]')));   // v452: xlsx loads when ตัวเลข (its Excel button) opens
  await p.waitForFunction(() => typeof XLSX !== 'undefined', null, { timeout: 30000 });
  await p.evaluate(() => {
    document.getElementById('stat-month').value = '10'; document.getElementById('stat-year').value = '2026';
    window.__wb = null; XLSX.writeFile = (wb, fn) => { window.__wb = wb; window.__fn = fn; };
    const co = URL.createObjectURL; URL.createObjectURL = function (bl) {
      if (bl && bl.type && /csv/.test(bl.type)) { bl.text().then(t => window.__csv = t); bl.arrayBuffer().then(ab => window.__csvHead = Array.from(new Uint8Array(ab.slice(0, 4)))); }
      return co.apply(this, arguments); };
    HTMLAnchorElement.prototype.click = function () { window.__dl = this.download; };
  });

  section('Excel');
  await p.evaluate(() => exportXLSX()); await p.waitForTimeout(300);
  const x = await p.evaluate(() => {
    const wb = window.__wb; if (!wb) return null; const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }), cell = (r, c) => ws[XLSX.utils.encode_cell({ r, c })];
    const body = rows.slice(4).filter(r => r && r[0] && /^\d+\/\d+\/\d+$/.test(String(r[0])));
    const types = []; for (let R = 4; R < 4 + body.length; R++) for (let C = 4; C <= 7; C++) { const c = cell(R, C); types.push(c ? c.t + ':' + (c.z || '') : 'none'); }
    const st = salMonthStats(curUser.id, 10, 2026);
    return { fn: window.__fn, head: rows[3], n: body.length, first: body[0], d3: body.find(r => String(r[0]).startsWith('3/11')), d15: body.find(r => String(r[0]).startsWith('15/11')),
      d28: body.find(r => String(r[0]).startsWith('28/11')), tot: rows.find(r => r && r[0] === 'รวม'), sums: [4, 5, 6, 7].map(C => body.reduce((s, r) => s + (r[C] || 0), 0)),
      types: [...new Set(types)], paidH: st.paidH, otH: st.o125H + st.o150H, sal: rows.filter(r => r && /^(เงินเดือน|ค่าแรง)/.test(String(r[0]))).map(r => [r[0], r[4]]) };
  });
  ok(x && x.fn === `RUDY_${ADMIN.name}_พ.ย.2569.xlsx`, 'file name ' + (x && x.fn));
  ok(x && x.head.join('|') === 'วันที่|วัน|เข้า|ออก|ชม.ตามบัตร|ชม.คิดเงิน|ชม.ปกติ|OT (ชม.)|สถานะ|หมายเหตุ', 'columns');
  ok(x && x.n === 24, 'one row per day: 23 worked + today still at work (' + (x && x.n) + ')');
  ok(x && x.types.length === 1 && x.types[0] === 'n:0.00', 'hour cells are numbers shown with 2 decimals ' + JSON.stringify(x && x.types));
  ok(x && JSON.stringify(x.first.slice(0, 4)) === JSON.stringify(['1/11/2569', 'อาทิตย์', '05:52', '19:07']) && near(x.first[4], 758 / 60, 1e-9) && near(x.first[5], 607 / 60, 1e-9)
    && near(x.first[6], 8.6, 1e-9) && near(x.first[7], 91 / 60, 1e-9) && x.first[8] === 'ตรงเวลา', '1 Nov by hand: card 12:38, paid 06:00→19:07 − 3:00 = 10:07, regular 8:36, OT 1:31');
  ok(x && x.d15[8] === 'สาย' && near(x.d15[5], 547 / 60, 1e-9) && x.d3[9] === 'ไปหาหมอ, "ด่วน"' && x.d28[8] === 'ยังไม่ออก' && x.d28[5] === 0, 'late day (from 07:00: 9:07), a note with a comma and quotes, today still at work (0, "ยังไม่ออก")');
  ok(x && x.tot.slice(4, 8).every((v, i) => near(v, x.sums[i], 1e-9)) && x.tot[8] === '24 วัน', 'totals row = SUM of the cells above');
  ok(x && near(x.sums[1], x.paidH, 1e-9) && near(x.sums[3], x.otH, 1e-9), `paid ${x && x.sums[1].toFixed(2)} / OT ${x && x.sums[3].toFixed(2)} = the salary page exactly`);
  ok(x && JSON.stringify(x.sal) === JSON.stringify([['เงินเดือน (₪)', 12000], ['ค่าแรง/ชม. (₪)', 35]]), 'pay lines as numbers ' + JSON.stringify(x && x.sal));

  section('CSV');
  await p.evaluate(() => exportCSV()); await p.waitForTimeout(500);
  const c = await p.evaluate(() => window.__csv), hd = await p.evaluate(() => window.__csvHead);
  const L = (c || '').split('\n');
  ok(hd && hd[0] === 0xEF && hd[1] === 0xBB && hd[2] === 0xBF && hd[3] !== 0xEF, 'starts with one UTF-8 byte-order mark (Excel reads the Thai text) ' + JSON.stringify(hd));
  ok(L.find(l => l.startsWith('วันที่,')) === 'วันที่,วัน,เข้า,ออก,ชม.ตามบัตร,ชม.คิดเงิน,ชม.ปกติ,OT (ชม.),สถานะ,หมายเหตุ', 'columns');
  const d1 = L.find(l => l.startsWith('1/11/2569,')), d3 = L.find(l => l.startsWith('3/11/2569,')), tot = L.find(l => l.startsWith('รวม,'));
  ok(d1 === '1/11/2569,อาทิตย์,05:52,19:07,12.6333,10.1167,8.6000,1.5167,ตรงเวลา,""', '1 Nov: ' + d1);
  ok(d3 && d3.endsWith(',"ไปหาหมอ, ""ด่วน"""'), 'a note is quoted (comma and quotes) ' + (d3 || '').slice(-26));
  ok(tot === `รวม,,,,${x.sums.map(n => n.toFixed(4)).join(',')},24 วัน,`, 'totals = the salary page ' + tot);
  ok(L.filter(l => /^\d+\/11\/2569,/.test(l)).length === 24 && L.some(l => /^เงินเดือน \(₪\),,,,12000/.test(l)), '24 day rows and the salary line');
  ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
  await ctx.close(); await b.close();
})().catch(crash).finally(finish);
