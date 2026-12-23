// v481: values kept with the account (goal, notes, pay formula, clock face…) and the team's settings (holidays, work and
// OT start) get from a phone to the cloud and back. Until then an iPhone never sent a change (Safari keeps no function put
// on localStorage), every open sent up everything it had whether or not the cloud had something newer, and a change made
// offline was lost. The cloud here is a stand-in inside the page: Firebase is never reached.
'use strict';
const { ok, section, finish, crash, launch, openApp, ADMIN, WORKER, WORKER2, BROWSER } = require('../lib/harness');

// A small Firebase: a tree, listeners, answers after a moment, writes seen by the page at once and taken back when refused.
const cloud = () => {
  const C = window.__C = { data: {}, writes: [], deny: null, hold: false, wait: [], subs: [] }, clone = v => v === undefined || v === null ? null : JSON.parse(JSON.stringify(v));
  const at = p => p.split('/').reduce((o, k) => (o && typeof o === 'object' && k in o ? o[k] : null), C.data);
  const put = (p, v) => { const k = p.split('/'), l = k.pop(); let o = C.data; k.forEach(x => { o = o[x] = o[x] && typeof o[x] === 'object' ? o[x] : {}; }); if (v === null) delete o[l]; else o[l] = clone(v); };
  const tell = p => C.subs.filter(s => p.startsWith(s.p) || s.p.startsWith(p)).forEach(s => { if (s.live) s.cb({ val: () => clone(at(s.p)) }); });
  C.sent = () => C.writes.filter(w => /^(userdata|shared)\//.test(w[0])).length;      // values only: an error log (the 3D library, blocked here) is sent whenever it comes
  C.at = at; C.other = (p, v) => { put(p, v); tell(p); };      // another device writes
  C.open = () => { C.hold = false; C.wait.splice(0).forEach(f => f()); };
  const later = f => { const go = () => setTimeout(f, 60); if (C.hold) C.wait.push(go); else go(); };
  const write = (p, v) => new Promise((done, no) => { const old = clone(at(p)); put(p, v); tell(p); later(() => { if (C.deny && C.deny.test(p)) { put(p, old); tell(p); no(Object.assign(new Error('PERMISSION_DENIED: Permission denied'), { code: 'PERMISSION_DENIED' })); } else { C.writes.push([p, v]); done(); } }); });
  db.ref = p => ({ on: (e, cb) => { const s = { p, cb, live: false }; C.subs.push(s); later(() => { s.live = true; cb({ val: () => clone(at(p)) }); }); return cb; }, off: () => { C.subs = C.subs.filter(s => s.p !== p); },
    set: v => write(p, v), remove: () => write(p, null), update: o => Promise.all(Object.entries(o).map(([k, v]) => write((p === '/' ? '' : p + '/') + k, v))),
    once: () => new Promise(r => later(() => r({ val: () => clone(at(p)), exists: () => at(p) !== null }))), transaction: f => { const v = f(clone(at(p))); return v === undefined ? Promise.resolve({ snapshot: { val: () => at(p) } }) : write(p, v).then(() => ({ snapshot: { val: () => at(p) } })); } });
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
// The app opened by `user` on a phone holding `storage`, with `data` in the cloud. early: runs before the cloud's first answer.
async function open(b, { user = ADMIN, storage = {}, data = {}, deny = '', early = '' }) {
  const o = await openApp(b, { user, employees: [ADMIN, WORKER, WORKER2], storage, settle: 1200 });
  await o.p.evaluate(({ src, data, deny, early }) => { (0, eval)('(' + src + ')')(); __C.data = data; if (deny) __C.deny = new RegExp(deny); __C.hold = !!early; fbConn = true; setupRealtimeCloudSync(); if (early) { (0, eval)(early); __C.open(); } }, { src: cloud.toString(), data, deny, early });
  await sleep(900);
  return Object.assign(o, { at: p => o.p.evaluate(p => __C.at(p), p), here: k => o.p.evaluate(k => localStorage.getItem(k), k), run: f => o.p.evaluate(f), marks: () => o.p.evaluate(() => { const m = JSON.parse(localStorage.getItem('rudy_sync_v1')); return Object.keys(m.dirty); }) });
}
const MARKS = (dirty = {}, base = {}) => JSON.stringify({ dirty, base, seen: {} });      // a phone that has run v481 before
const notes = o => JSON.stringify(o);

let b;
(async () => {
  b = await launch();

  section('a change made on the phone reaches the cloud');
  {
    const a = await open(b, { storage: { rudy_sync_v1: MARKS() }, data: { shared: { tt_work_start: '06:00', tt_holidays: '{"2026-12-01":"x"}' }, userdata: { a1: { tt_clock_face: 'digital' } } } });
    await a.run(() => { localStorage.setItem('tt_goal_a1', 180); saveDailyNote('2026-11-28', 'ฝนตก'); localStorage.setItem('tt_clock_face', 'analog'); localStorage.setItem('tt_work_start', '06:30'); const h = getHolidays(); h['2026-12-25'] = 'หยุด'; saveHolidays(h); });
    await sleep(900);
    const u = await a.at('userdata/a1'), s = await a.at('shared');
    ok(u.tt_goal_a1 === '180' && u.tt_notes_a1 === notes({ '2026-11-28': 'ฝนตก' }) && u.tt_clock_face === 'analog', 'the goal, a note and the clock face ' + JSON.stringify(u));
    ok(s.tt_work_start === '06:30' && s.tt_holidays === '{"2026-12-01":"x","2026-12-25":"หยุด"}', "the admin's work start and a holiday " + JSON.stringify(s));
    ok(!(await a.marks()).length, 'nothing is left waiting');
    const n = await a.run(() => __C.sent()); await a.run(() => { localStorage.setItem('tt_goal_a1', '180'); sessionStorage.setItem('tt_goal_a1', '1'); localStorage.setItem('rudy_x', '1'); localStorage.setItem('tt_photo_a_b', 'data:,x'); }); await sleep(700);
    ok(await a.run(() => __C.sent()) === n, 'the same value again, session storage, other values and photos send nothing');
    await a.run(() => { resetPayCfg(); localStorage.setItem('tt_sal_cfg_a1', '{"v":2,"rate":40}'); }); await sleep(700); const had = await a.at('userdata/a1/tt_sal_cfg_a1');
    await a.run(() => resetPayCfg()); await sleep(700); await a.run(() => __C.other('userdata/a1/tt_dark', 'light')); await sleep(200);
    ok(had && await a.at('userdata/a1/tt_sal_cfg_a1') === null && await a.here('tt_sal_cfg_a1') === null, 'the pay formula put back to the standard one is taken out of the cloud, and does not come back');
    await a.run(() => __C.other('userdata/a1/tt_goal_a1', '150'));
    ok(await a.here('tt_goal_a1') === '150' && await a.here('tt_dark') === 'light', 'and what another device changes arrives here');
    ok(await a.run(() => localStorage.getItem('setItem') === null && localStorage.getItem('removeItem') === null), 'no function is left behind as a stored value');
    ok(!a.errors.length, 'no page errors ' + JSON.stringify(a.errors.slice(0, 2))); await a.ctx.close();
  }

  section('an open does not put old values over newer ones');
  {
    const a = await open(b, { storage: { rudy_sync_v1: MARKS(), tt_work_start: '06:00', tt_holidays: '{}', tt_goal_a1: '160', tt_notes_a1: notes({ d: 'เก่า' }) },
      data: { shared: { tt_work_start: '07:00', tt_holidays: '{"2026-12-25":"หยุด"}' }, userdata: { a1: { tt_goal_a1: '200', tt_notes_a1: notes({ d: 'ใหม่' }), tt_photo_admin_example_com: 'data:,old' } } } });
    ok(await a.here('tt_work_start') === '07:00' && await a.here('tt_holidays') === '{"2026-12-25":"หยุด"}' && await a.here('tt_goal_a1') === '200' && await a.here('tt_notes_a1') === notes({ d: 'ใหม่' }), 'the newer values from the cloud arrive on the phone');
    ok(!(await a.run(() => __C.writes.filter(w => /work_start|holidays|goal|notes/.test(w[0])))).length && await a.here('tt_photo_admin_example_com') !== 'data:,old', "nothing old is sent up, and the account's old copy of a photo is left alone");
    await a.ctx.close();
  }

  section('offline, or closed before it was sent');
  {
    const a = await open(b, { storage: { rudy_sync_v1: MARKS() }, data: { userdata: { a1: { tt_goal_a1: '160' } } } });
    await a.run(() => { fbConn = false; localStorage.setItem('tt_goal_a1', '175'); }); await sleep(700);
    ok(await a.at('userdata/a1/tt_goal_a1') === '160' && (await a.marks()).join() === 'tt_goal_a1', 'offline: not sent, but remembered');
    await a.run(() => __C.other('userdata/a1/tt_dark', 'dark'));                       // the cloud's copy comes by, still with the old goal
    ok(await a.here('tt_goal_a1') === '175', 'the old value from the cloud does not replace it');
    await a.run(() => { fbConn = true; _sendMarked(); }); await sleep(300);
    ok(await a.at('userdata/a1/tt_goal_a1') === '175' && !(await a.marks()).length, 'connected again: sent');
    await a.ctx.close();
    const c = await open(b, { storage: { rudy_sync_v1: MARKS({ tt_goal_a1: 'a1', tt_sal_cfg_a1: 'a1' }), tt_goal_a1: '190' }, data: { userdata: { a1: { tt_goal_a1: '160', tt_sal_cfg_a1: '{"rate":1}' } } } });
    ok(await c.at('userdata/a1/tt_goal_a1') === '190' && await c.here('tt_goal_a1') === '190', 'closed before it was sent: the next open sends it');
    ok(await c.at('userdata/a1/tt_sal_cfg_a1') === null && await c.here('tt_sal_cfg_a1') === null, 'a value taken away then is taken out of the cloud too');
    await c.ctx.close();
    // the same note book and list changed on two devices while this phone was offline
    const d = await open(b, { storage: { rudy_sync_v1: MARKS({ tt_notes_a1: 'a1', tt_editlog: 'a1' }, { tt_notes_a1: notes({ a: '1', b: '2', c: '3' }), tt_editlog: '[{"n":1}]' }), tt_notes_a1: notes({ a: '1', b: 'แก้ที่นี่', d: 'ใหม่ที่นี่' }), tt_editlog: '[{"n":3},{"n":1}]' },
      data: { shared: { tt_editlog: '[{"n":2},{"n":1}]' }, userdata: { a1: { tt_notes_a1: notes({ a: 'แก้ที่อื่น', b: '2', c: '3', e: 'ใหม่ที่อื่น' }) } } } });
    const both = notes({ a: 'แก้ที่อื่น', b: 'แก้ที่นี่', e: 'ใหม่ที่อื่น', d: 'ใหม่ที่นี่' });
    ok(await d.at('userdata/a1/tt_notes_a1') === both && await d.here('tt_notes_a1') === both, "notes changed on two devices: each device's changes stay, the one taken out here is out " + await d.at('userdata/a1/tt_notes_a1'));
    ok(await d.at('shared/tt_editlog') === '[{"n":3},{"n":2},{"n":1}]' && await d.here('tt_editlog') === '[{"n":3},{"n":2},{"n":1}]' && !(await d.marks()).length, "the edit log keeps both devices' lines " + await d.at('shared/tt_editlog'));
    await d.ctx.close();
  }

  section('the first open with v481');
  {
    const a = await open(b, { storage: { tt_goal_a1: '185', tt_notes_a1: notes({ d: 'จากมือถือ' }), tt_work_start: '05:00', tt_photo_x: 'data:,x' }, data: { shared: { tt_work_start: '06:00' }, userdata: { a1: { tt_notes_a1: notes({ d: 'จากคลาวด์', e: 'เดิม' }) } } } });
    const n = await a.at('userdata/a1/tt_notes_a1');
    if (BROWSER === 'webkit') ok(n === notes({ d: 'จากมือถือ', e: 'เดิม' }) && await a.here('tt_notes_a1') === n, "Safari, where nothing was ever sent: the phone's own note goes up, the cloud's others stay " + n);
    else ok(n === notes({ d: 'จากคลาวด์', e: 'เดิม' }) && await a.here('tt_notes_a1') === n, 'where changes were always sent: the cloud is right ' + n);
    ok(await a.at('userdata/a1/tt_goal_a1') === '185', 'the goal, never in the cloud before, goes up');
    ok(await a.here('tt_work_start') === '06:00' && await a.at('shared/tt_work_start') === '06:00', "the team's work start stays as the team has it");
    ok(await a.at('userdata/a1/tt_photo_x') === null, 'photos are not copied into the account'); await a.ctx.close();
  }

  section('a phone whose cache was just cleared, changed before the cloud answered');
  {
    const a = await open(b, { storage: { rudy_sync_v1: MARKS() }, data: { shared: { tt_holidays: '{"2026-12-01":"x"}' }, userdata: { a1: { tt_notes_a1: notes({ '2026-11-01': 'เดิม' }), tt_ann_read: '["n1","n2"]' } } },
      early: "saveDailyNote('2026-11-28', 'ใหม่'); { const h = getHolidays(); h['2026-12-25'] = 'หยุด'; saveHolidays(h); } localStorage.setItem('tt_ann_read', '[\"n3\"]')" });
    ok(await a.at('userdata/a1/tt_notes_a1') === notes({ '2026-11-01': 'เดิม', '2026-11-28': 'ใหม่' }) && await a.here('tt_notes_a1') === await a.at('userdata/a1/tt_notes_a1'), 'the new note joins the old ones, here and in the cloud ' + await a.at('userdata/a1/tt_notes_a1'));
    ok(await a.at('shared/tt_holidays') === '{"2026-12-01":"x","2026-12-25":"หยุด"}' && await a.at('userdata/a1/tt_ann_read') === '["n3","n1","n2"]', 'so do holidays and read announcements'); await a.ctx.close();
  }

  section('who may write what');
  {
    const a = await open(b, { user: WORKER, storage: { rudy_sync_v1: MARKS(), tt_ot_start: '16:00', tt_notes_a1: notes({ d: 'ของคนอื่น' }) }, data: { shared: { tt_work_start: '06:00' } }, deny: '^shared' });
    ok(await a.at('shared/tt_ot_start') === null && await a.at('userdata/u2/tt_notes_a1') === null, "an employee's phone does not send the team's settings, nor another person's notes kept on it");
    await a.run(() => { localStorage.setItem('tt_goal_u2', '140'); localStorage.setItem('tt_work_start', '09:00'); }); await sleep(900);
    ok(await a.at('userdata/u2/tt_goal_u2') === '140', 'their own goal goes up');
    ok(await a.at('shared/tt_work_start') === '06:00' && await a.here('tt_work_start') === '06:00' && !(await a.marks()).length, "a team setting the cloud refuses goes back to the team's value here"); await a.ctx.close();
  }

  section('a full phone');
  {
    const a = await open(b, { storage: { rudy_sync_v1: MARKS() }, data: { userdata: { a1: { tt_goal_a1: '160' } } } });
    const r = await a.run(() => { let n = 1 << 20, i = 0; while (n > 8) { try { _origSetItem('fill' + i, 'x'.repeat(n)); i++; } catch (e) { n >>= 1; } } let threw = ''; try { localStorage.setItem('tt_notes_a1', 'y'.repeat(5000)); } catch (e) { threw = e.name; } return { threw, kept: localStorage.getItem('tt_notes_a1') === null }; });
    await sleep(900);
    ok(!r.threw && r.kept, 'a value that does not fit does not stop the app ' + JSON.stringify(r));
    ok((await a.at('userdata/a1/tt_notes_a1') || '').length === 5000, 'and still reaches the cloud'); await a.ctx.close();
  }
})().catch(crash).finally(async () => { try { await b.close(); } catch (e) {} finish(); });
