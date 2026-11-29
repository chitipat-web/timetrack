// Legal deductions + net pay (index.html region "pay-month": DED_2026, getDedCfg, salDeductions), run in Node.
// Expected values worked out by hand from the 2026 figures the app cites (Tax Authority table, Bituach Leumi, PIBA).
'use strict';
const { ok, section, finish, crash, near, loadRegions } = require('../lib/harness');

try {
  const api = loadRegions(['pay-formula', 'pay-month'], ['salDeductions', 'getDedCfg', 'dedHouseMax', 'dedDefaults', 'DED_FROM'],
    { user: { id: 'me', name: 'Test', role: 'employee' } });
  const { salDeductions, getDedCfg, dedHouseMax } = api;
  const D = (g, y = 2026, m = 10, cfg) => salDeductions(g, y, m, cfg);

  section('Nov 2026 (housing 999)');
  let d = D(8000);
  ok(near(d.tax, 597.60) && near(d.ni, 10.29) && near(d.hins, 147.11) && near(d.house, 999) && d.over === 0 && near(d.total, 1754) && near(d.net, 6246),
    '8,000: tax 701 + 138.60 − 242 = 597.60 · NI 7.70 + 2.58 = 10.29 · health 147.11 · housing 999 → net 6,246.00');
  d = D(7010); ok(near(d.tax, 459) && near(d.ni, 7.01) && near(d.net, 5397.88), '7,010 (top of 10%): tax 459.00 · NI 7.01 · net 5,397.88');
  d = D(10060); ok(near(d.tax, 886) && near(d.ni, 28.21) && near(d.net, 7999.68), '10,060 (top of 14%): tax 886.00 · NI 28.21 · net 7,999.68');
  d = D(20000); ok(near(d.tax, 2984) && near(d.ni, 114.69), '20,000 (into 31%): tax 2,984.00 · NI 114.69');
  d = D(3000); ok(near(d.over, 396.11) && near(d.total, 811) && near(d.net, 2189), '3,000: housing + health capped at 25% (750) → 396.11 not deducted, net 2,189.00');
  d = D(2000); ok(d.tax === 0 && near(d.total, 502) && near(d.net, 1498), '2,000: under one credit point → no tax; net 1,498.00');
  d = D(0); ok(d.total === 0 && d.net === 0, 'nothing earned → nothing deducted');
  d = D(8000, 2026, 10, { cp: 1.5, house: 999, hins: 147.11 }); ok(near(d.tax, 476.60), '1.5 credit points (a woman): tax 476.60');

  section('Jan–Aug 2026 (agriculture housing 648.73)');
  d = D(8000, 2026, 7); ok(near(d.house, 648.73) && near(d.total, 1403.73) && near(d.net, 6596.27) && /286\.55/.test(d.houseNote), 'Aug 8,000: housing 286.55 + 362.18 = 648.73 → net 6,596.27');
  d = D(3000, 2026, 7); ok(near(d.over, 45.84) && near(d.total, 811), 'Aug 3,000: 648.73 + 147.11 = 795.84 > 750 → 45.84 not deducted');
  ok(dedHouseMax(2026, 0).amt === 648.73 && dedHouseMax(2026, 8).amt === 999 && dedHouseMax(2027, 3).amt === 999, 'housing max by month: Jan 648.73 · Sep 999 · 2027 999');

  section('limits and warnings');
  ok(D(8000, 2025, 11) === null && D(8000, 2026, 0) !== null, 'no table before Jan 2026');
  ok(D(8000, 2027, 0).later === true && D(8000, 2026, 11).later === false, '2027 is flagged (2026 rates used until updated)');
  d = D(8000, 2026, 10, { cp: 1, house: 1100, hins: 150 }); ok(d.warn.house && d.warn.hins, 'above the กรม maximum → warnings');
  d = D(8000, 2026, 7, { cp: 1, house: 999, hins: 147.11 }); ok(d.warn.house && !d.warn.hins, 'Aug: 999 is above that month\'s 648.73');
  ok(!D(8000).warn.house && !D(8000, 2026, 7).warn.house, 'each month\'s own maximum is not flagged');

  section('settings: only changed figures are kept');
  ok(getDedCfg(null, 2026, 7).house === 648.73 && getDedCfg(null, 2026, 10).house === 999, 'nothing saved → the กรม figure of each month');
  api.store['tt_sal_ded_me'] = JSON.stringify({ cp: 1.5 });
  ok(getDedCfg(null, 2026, 7).house === 648.73 && getDedCfg(null, 2026, 10).cp === 1.5, 'only credit points changed → housing still follows the month');
  api.store['tt_sal_ded_me'] = JSON.stringify({ house: 800 });
  ok(getDedCfg(null, 2026, 7).house === 800 && getDedCfg(null, 2026, 10).house === 800, 'a housing figure typed in applies to every month');
  api.store['tt_sal_ded_me'] = JSON.stringify({ cp: -2, house: 'x', hins: 120 });
  let c = getDedCfg(null, 2026, 10); ok(c.cp === 1 && c.house === 999 && c.hins === 120, 'bad saved values → the กรม figures; good ones kept');
  api.store['tt_sal_ded_me'] = '{broken'; c = getDedCfg(null, 2026, 10); ok(c.cp === 1 && c.house === 999 && c.hins === 147.11, 'unreadable → the กรม figures');
  api.store['tt_sal_ded_u9'] = JSON.stringify({ cp: 1.5 }); ok(getDedCfg('u9', 2026, 10).cp === 1.5, 'per person');
} catch (e) { crash(e); }
finish();
