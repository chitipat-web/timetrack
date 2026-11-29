// Salary page: "🧾 รายการหักตามกฎหมาย" card (tax, National Insurance, health insurance, housing, the 25% cap, net pay)
// and the "🧾 รายการหัก (แก้ได้)" settings — dark 375 / light 320.
'use strict';
const { ok, section, finish, crash, launch, openApp, monthRecords, WORKER } = require('../lib/harness');

const card = p => p.evaluate(() => {
  const c = document.getElementById('sal-ded-card'); if (!c) return null;
  const rows = [...c.querySelectorAll('div[style*="justify-content:space-between"]')].map(r => ({
    k: (r.firstElementChild.firstChild && r.firstElementChild.firstChild.textContent || '').trim(), v: r.lastElementChild.textContent.trim() }));
  const W = document.documentElement.clientWidth;
  return { base: (c.querySelector('.section-title+div') || {}).textContent || '', rows, net: (document.getElementById('sal-net') || {}).textContent || '', text: c.textContent,
    over: document.documentElement.scrollWidth > W + 1 || [...c.querySelectorAll('*')].some(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > W + 0.5 || r.left < -0.5); }) };
});
const val = (c, k) => { const r = c && c.rows.find(r => r.k.startsWith(k)); return r ? r.v : null; };
const setGross = (p, v) => p.evaluate(v => { const i = document.getElementById('sal-input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const setDed = (p, id, v) => p.evaluate(([id, v]) => { document.getElementById('sal-ded').open = true; const i = document.getElementById(id); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]);
const month = (p, y, m) => p.evaluate(([y, m]) => { const ys = document.getElementById('sal-year'); if (![...ys.options].some(o => o.value === String(y))) ys.add(new Option(String(y + 543), String(y)));
  ys.value = String(y); document.getElementById('sal-month').value = String(m); onSalPeriodChange(); }, [y, m]);
const money = v => '₪' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

(async () => {
  const b = await launch();
  for (const [W, dark] of [[375, true], [320, false]]) {
    section(`${W} ${dark ? 'dark' : 'light'}`);
    const recs = monthRecords(WORKER.id, '2026-11', 27, [['05:50', '12:20'], ['12:57', '18:30']], { skip: [10], late: [4] });
    const { ctx, p, errors } = await openApp(b, { user: WORKER, records: recs, width: W, storage: dark ? {} : { tt_dark: 'light' } });
    await p.evaluate(() => showPage('salary')); await p.waitForTimeout(800);
    await month(p, 2026, 10); await p.waitForTimeout(400);
    let c = await card(p);
    const want = await p.evaluate(() => { const st = salMonthStats(curUser.id, 10, 2026); return { pay: st.pay, d: salDeductions(st.pay, 2026, 10) }; });
    ok(c && c.base === 'คิดจากรายได้ตามสูตร ' + money(want.pay) && c.net === money(want.d.net) && /รับสุทธิ \(ประมาณ\)/.test(c.text),
      `no gross typed: from the formula's pay ${money(want.pay)} → net ${c && c.net} (an estimate)`);
    await setGross(p, '8000'); await p.waitForTimeout(300); c = await card(p);
    ok(c.base === 'คิดจากยอดก่อนหักที่กรอก (ברוטו) ₪8,000.00', 'gross typed: ' + c.base);
    ok(val(c, 'ภาษีเงินได้') === '−₪597.60' && val(c, 'ประกันสังคม') === '−₪10.29' && val(c, 'ประกันสุขภาพ') === '−₪147.11' && val(c, 'ค่าที่พัก') === '−₪999.00'
      && val(c, 'รวมหัก') === '−₪1,754.00' && c.net === '₪6,246.00', 'Nov, 8,000: ' + c.rows.map(r => r.v).join(' ') + ' → net ' + c.net);
    ok(!c.over, 'nothing wider than the screen');
    await setDed(p, 'ded-cp', '1.5'); await p.waitForTimeout(300); c = await card(p);
    const kept = await p.evaluate(() => localStorage.getItem('tt_sal_ded_' + curUser.id));
    ok(val(c, 'ภาษีเงินได้') === '−₪476.60' && c.net === '₪6,367.00' && kept === '{"cp":1.5}', '1.5 credit points → tax 476.60, net 6,367.00; only that figure is kept ' + kept);
    await setDed(p, 'ded-house', '1100'); await p.waitForTimeout(300); c = await card(p);
    ok(val(c, 'ค่าที่พัก') === '−₪1,100.00' && /เกินยอดสูงสุดที่กรมกำหนด \(₪999\.00\)/.test(c.text), 'housing above the กรม maximum is flagged');
    await p.evaluate(() => resetDedCfg()); await p.waitForTimeout(300); c = await card(p);
    const f = await p.evaluate(() => ['ded-cp', 'ded-house', 'ded-hins'].map(id => document.getElementById(id).value).join('|'));
    ok(c.net === '₪6,246.00' && f === '1|999.00|147.11', '↺ back to the กรม figures (' + f + ')');
    await setGross(p, '3000'); await p.waitForTimeout(300); c = await card(p);
    ok(val(c, 'หักเกินเพดานไม่ได้') === '+₪396.11' && val(c, 'รวมหัก') === '−₪811.00' && c.net === '₪2,189.00', 'a low month: the 25% cap → net ' + c.net);
    await p.evaluate(() => localStorage.setItem('tt_sal_' + curUser.id + '_2026_7', '7000')); await month(p, 2026, 7); await p.waitForTimeout(300); c = await card(p);
    const lbl = await p.evaluate(() => document.getElementById('ded-house-lbl').textContent);
    ok(c && val(c, 'ค่าที่พัก') === '−₪648.73' && /ภาคเกษตร: ค่าที่พัก 286\.55/.test(c.text) && c.net === '₪5,739.16' && lbl === 'ค่าที่พัก/เดือน (₪) · สูงสุดตามกรม 648.73',
      'Aug 2026, 7,000: housing 648.73 (before 1 Sep) → net ' + (c && c.net) + '; label follows the month');
    await p.evaluate(() => localStorage.setItem('tt_sal_' + curUser.id + '_2025_11', '7000')); await month(p, 2025, 11); await p.waitForTimeout(300); c = await card(p);
    ok(c && /คิดรายการหักได้ตั้งแต่เดือน ม\.ค\. 2569/.test(c.text) && !c.net, 'Dec 2025: no table yet — says from Jan 2569');
    ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
  await b.close();
})().catch(crash).finally(finish);
