// The AI chat (v463). What the app sends the AI and what it does with the reply — not how good a real answer is:
// the AI here is a stand-in that records each question and streams back a fixed reply, as Gemini streams one.
//  · the numbers the AI reads are the app's own: a split day (out for lunch, back at 13:00) is one day, this week and
//    last week are there as totals (Sunday–Saturday, the same total as the home page's week card, today's open session
//    counted up to now), every month its card time (the paid time of this month and last is in the pay lines), each
//    day its time and weekday;
//  · any topic may be asked (the "work only" rule is gone); an employee's data is still only their own;
//  · the conversation goes along as real turns: up to 12 earlier answered turns, whole, never a failed or empty one,
//    never the action tags; kept 6 hours since the last message (was 2), then forgotten;
//  · questions that need working out get more thinking on the newest model;
//  · (v464) while no words have come the wait is counted on screen and a switch to Flash-Lite is said; an answer cut off
//    halfway stays on screen with a note (not remembered); a dropped connection is said in Thai.
'use strict';
const { ok, section, finish, crash, launch, openApp, WORKER, ADMIN, WORKER2, monthRecords } = require('../lib/harness');

const AT = '2026-12-10T13:30:00+02:00';   // a Thursday; this week = Sun 6 – Sat 12 Dec, last week = Sun 29 Nov – Sat 5 Dec
const KEY = { tt_ai_key: 'test-key-not-real' };
// November: one session a day; December: two (out for lunch and back) — these days must count once; today still open.
const RECS = [
  ...monthRecords('u2', '2026-11', 30, [['06:00', '16:30']], { late: [3] }),
  ...monthRecords('u2', '2026-12', 9, [['05:55', '12:00'], ['12:50', '17:10']], { late: [2] }),
  { id: 'u2-10-0', empId: 'u2', date: '2026-12-10', checkIn: '06:05', checkOut: null, otMin: 0, isLate: true, note: '' },
  ...monthRecords('u3', '2026-12', 9, [['06:10', '15:00']]),
];
const flat = s => String(s).replace(/ /g, ' ').replace(/[ \t]+/g, ' ');
const hm = m => { const h = Math.floor(m / 60), n = m % 60; return h && n ? `${h} ชม. ${n} นาที` : h ? `${h} ชม.` : `${n} นาที`; };

// A stand-in for Gemini: records each streamed chat request and streams back reply(body) in two pieces, one JSON per
// "data:" line, as the real API does. Every other AI call (the daily quote …) stays blocked, as in the other tests.
async function fakeGemini(ctx, reply) {
  const calls = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
  await ctx.route(/generativelanguage\.googleapis\.com/, async route => {
    const req = route.request(), url = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (!/:streamGenerateContent\b/.test(url)) return route.abort();
    const body = JSON.parse(req.postData() || '{}');
    calls.push({ url, body });
    const text = String(reply(body) || ''), cut = Math.ceil(text.length / 2);
    const sse = [text.slice(0, cut), text.slice(cut)].filter(Boolean)
      .map(t => 'data: ' + JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: t }] } }] }) + '\r\n\r\n').join('');
    await route.fulfill({ status: 200, headers: Object.assign({ 'content-type': 'text/event-stream' }, cors), body: sse });
  });
  return calls;
}
const lastQ = body => { const c = body.contents || [], l = c[c.length - 1]; return (l && l.parts && l.parts[0] && l.parts[0].text) || ''; };
const ask = (p, q) => p.evaluate(q => { const i = document.getElementById('ai-cmd-input'); i.value = q; return aiCommandSubmit(); }, q);
const answerOnScreen = p => p.evaluate(() => (document.getElementById('ai-cmd-result') || {}).textContent || '');
// The earlier turns a request carries: [[question, answer], …]; null when they don't alternate user / model.
const turnsOf = body => {
  const c = (body.contents || []).slice(0, -1), out = [];
  for (let i = 0; i < c.length; i += 2) {
    if (!c[i + 1] || c[i].role !== 'user' || c[i + 1].role !== 'model') return null;
    out.push([c[i].parts[0].text, c[i + 1].parts[0].text]);
  }
  return out;
};

let b;
(async () => {
  b = await launch();

  section('the numbers the AI reads are the app\'s own (an employee)');
  {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, records: RECS, time: AT, storage: KEY, settle: 2500 });
    await p.waitForFunction(() => { const t = (document.getElementById('ha-week-total') || {}).textContent, w = window.__wk || (window.__wk = {}); if (t !== w.t) { w.t = t; w.at = Date.now(); } return t && !/^0/.test(t.trim()) && Date.now() - w.at > 500; }, null, { timeout: 15000, polling: 100 });   // the total rolls up from 0
    const r = await p.evaluate(() => {
      const w = _ilWall();
      return { sys: _aiAskSys(false), now: w.getHours() * 60 + w.getMinutes(), week: (document.getElementById('ha-week-total') || {}).textContent || '',
               paid11: salMonthStats('u2', 10, 2026).paidH * 60, paid12: salMonthStats('u2', 11, 2026).paidH * 60 };
    });
    const sys = flat(r.sys), soFar = r.now - (6 * 60 + 5);
    const L = re => (sys.split('\n').find(l => re.test(l)) || '');
    ok(!/Your focus is work|help with work matters/.test(sys) && /Anything else \(general knowledge/.test(sys), 'any topic may be asked — the "work only" rule is gone');
    ok(/Questions about the team's work .*answer ONLY from the data below and never invent any/.test(sys), 'work questions still only from the data');
    ok(/no Markdown/.test(sys), 'answers are plain text (the sheet shows no Markdown)');
    ok(!/Test Three|u3\b/.test(sys), 'an employee\'s data is only their own (no one else\'s name or records)');
    ok(!/Recent conversation/.test(sys), 'the conversation is no longer a note in the instructions');
    const tw = L(/\|this week 2026-12-06 to 2026-12-12 \(so far\)\|/);
    ok(tw.includes(`|5 days, card 41 ชม. 40 นาที (with today's session still open: ${hm(41 * 60 + 40 + soFar)}), OT 0 นาที, late days 1`),
      'this week: 5 days (split days once), its card time, and with today\'s open session — ' + tw.slice(tw.indexOf('|this')));
    ok(flat(r.week).trim() === hm(41 * 60 + 40 + soFar), `…the same total as the home page's week card (${flat(r.week).trim()})`);
    const lw = L(/\|last week 2026-11-29 to 2026-12-05\|/);
    ok(lw.endsWith('|6 days, card 62 ชม. 40 นาที, OT 0 นาที, late days 1'), 'last week: 6 days, 62 ชม. 40 นาที — ' + lw.slice(lw.indexOf('|last')));
    const m12 = L(/\|2026-12 \(so far\)\|/), m11 = L(/\|2026-11\|/);
    ok(m12.endsWith('|9 days, card 83 ชม. 20 นาที, OT 0 นาที, late days 2'), 'December: 9 days — not 17 (sessions) — ' + m12.slice(m12.indexOf('|2026')));
    ok(m11.endsWith('|26 days, card 273 ชม., OT 0 นาที, late days 1'), 'November: 26 days — ' + m11.slice(m11.indexOf('|2026')));
    const pay = mo => L(new RegExp('\\|' + mo + '( \\(so far\\))?\\|\\d+ days \\(Fridays'));
    ok(pay('2026-12').includes('|paid after the deduction ' + hm(Math.round(r.paid12)) + '|') && pay('2026-11').includes('|paid after the deduction ' + hm(Math.round(r.paid11)) + '|'),
      'the paid time of this month and last (the salary page\'s) is in the pay lines');
    ok(L(/\|first day /).endsWith('|first day 2026-11-01, last day 2026-12-10|all time: 35 days, card 356 ชม. 20 นาที, OT 0 นาที, late days 3'), 'all time: 35 days');
    ok(L(/\|2026-12-07 Mon\|/).endsWith('|2026-12-07 Mon|05:55-12:00, 12:50-17:10|card 10 ชม. 25 นาที|OT 0 นาที|ok'),
      'a split day is one line with its weekday, both sessions and the day\'s time');
    ok(L(/\|2026-12-10 Thu\|/).endsWith(`|2026-12-10 Thu|06:05-still at work|card 0 นาที (+ ${hm(soFar)} so far)|OT 0 นาที|late`), 'today: still at work, the time so far');
    ok(L(/\|in 06:05, still at work/).endsWith('|worked today so far: ' + hm(soFar)), 'Today so far: the time worked so far');
    const days = sys.split('\n').filter(l => /\|2026-1[12]-\d\d (Sun|Mon|Tue|Wed|Thu|Fri|Sat)\|/.test(l)).map(l => l.split('|')[1].slice(0, 10));
    ok(days.length === 35 && days.every((d, i) => !i || days[i - 1] < d), `one line per day, oldest first (${days.length} days)`);
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('monthly self questions read the report directly, rather than asking Gemini');
  {
    const recs = [
      ...RECS,
      { id: 'long-closed', empId: WORKER.id, date: '2026-12-11', checkIn: '06:00', checkOut: '21:00', otMin: 777 },
      { id: 'other-only', empId: WORKER2.id, date: '2026-11-10', checkIn: '06:00', checkOut: '21:00', otMin: 555 }
    ];
    const { ctx, p, errors } = await openApp(b, { user: WORKER, records: recs, time: '2026-12-12T00:30:00+02:00', tz: 'America/Los_Angeles',
      storage: { ...KEY, tt_ui: 'glass', tt_dark: 'light' }, settle: 2500 });
    const calls = await fakeGemini(ctx, () => 'คำตอบจำลองจาก Gemini');
    const report = async (m) => p.evaluate(m => {
      exportPDF(curUser.id, {y:2026, m});
      const b = [...document.querySelectorAll('#rpt-ov .rpt-calc b')];
      const x = [...document.querySelectorAll('#rpt-ov .rpt-kpi .rpt-k b')];
      const out = [b[0].textContent, x[0].textContent, x[1].textContent].map(t => {
        const [h, n] = t.split(':').map(Number); return h * 60 + n;
      });
      closeReport(); return out;
    }, m);
    const labels = ['เวลาตามบัตร', 'เวลาที่คิดค่าแรง', 'OT'];
    const compare = async (q, m, heading) => {
      const vals = await report(m);
      await ask(p, q);
      const ans = flat(await answerOnScreen(p));
      ok(ans.includes(heading) && labels.every((l,i) => ans.includes(l + ': ' + hm(vals[i]))), q + ': all three values agree with the visible report ' + JSON.stringify(ans));
      ok(ans.includes('รวมอยู่ในเวลาที่คิดค่าแรงแล้ว'), 'OT is part of paid time, not added twice');
      return vals;
    };
    await p.evaluate(() => { _recordsLoadedFromFB = true; });
    const cur = await compare('เดือนนี้ฉันทำ OT เท่าไหร่', 11, 'ธันวาคม 2569');
    ok(cur[2] > 0 && cur[2] !== 777, 'report recalculates OT instead of using the stale stored value');
    const note = await answerOnScreen(p);
    ok(note.includes('ยังไม่นับ 1 รอบที่ยังไม่ลงเวลาออก: 10/12 เข้า 06:05'), 'an unclosed personal session is called out explicitly');
    await compare('แล้วเดือนที่แล้วล่ะคะ?', 10, 'พฤศจิกายน 2569');
    await compare('เดือนนี้ล่ะ', 11, 'ธันวาคม 2569');
    const prev = await compare('ฉันทำงานกี่ชั่วโมงเดือนที่แล้วคะ?', 10, 'พฤศจิกายน 2569');
    await ask(p, 'เดือนนี้ OT มากกว่าเดือนที่แล้วเท่าไหร่');
    const diff = cur[2]-prev[2], ans = flat(await answerOnScreen(p));
    ok(ans.includes('ธันวาคม 2569: ' + hm(cur[2])) && ans.includes('พฤศจิกายน 2569: ' + hm(prev[2])) &&
      ans.includes(diff ? (diff>0?'มากกว่า':'น้อยกว่า') + 'เดือนที่แล้ว ' + hm(Math.abs(diff)) : 'ยอดเท่ากัน'),
    'comparison uses both visible report totals and the correct direction');
    ok(ans.includes('10/12 เข้า 06:05'), 'comparison also calls out the unclosed session');
    ok(calls.length === 0, 'monthly report questions send no Gemini request');
    await p.evaluate(() => { _recordsLoadedFromFB = false; });
    await ask(p, 'เดือนนี้ทำงานกี่ชั่วโมง');
    ok((await answerOnScreen(p)).includes('ยังโหลดข้อมูลลงเวลาไม่เสร็จ') && calls.length === 0, 'loading does not produce a false zero or use Gemini');
    await p.evaluate(() => { _recordsLoadedFromFB = true; records = []; });
    await ask(p, 'เดือนนี้ทำงานกี่ชั่วโมง');
    ok((await answerOnScreen(p)).includes('ยังไม่มีรายการที่ลงเวลาเข้าและออกครบ') && calls.length === 0, 'no closed sessions is reported explicitly');
    await ask(p, 'เดือนนี้ใคร OT เยอะสุด');
    ok(calls.length === 1 && (await answerOnScreen(p)).includes('คำตอบจำลองจาก Gemini'), 'non-self question stays on the previously existing chat route');
    await p.evaluate(() => aiNewChat());
    await ask(p, 'แล้วเดือนที่แล้วล่ะ');
    ok(calls.length === 2 && (await answerOnScreen(p)).includes('คำตอบจำลองจาก Gemini'), 'a fresh chat does not assume a report');
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('the conversation goes along as real turns');
  {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, records: RECS, time: AT, storage: KEY, settle: 2500 });
    const calls = await fakeGemini(ctx, body => {
      const q = lastQ(body);
      if (q === 'ตอบว่างๆ') return '';
      if (q === 'เปิดหน้าปฏิทิน') return 'เปิดหน้าปฏิทินให้แล้วนะ [[open:calendar]]';
      return 'คำตอบของ: ' + q;
    });
    await p.evaluate(() => openAIModal());

    await ask(p, 'สวัสดี');
    let c = calls[calls.length - 1];
    ok(calls.length === 1 && /models\/gemini-3\.8-flash:streamGenerateContent/.test(c.url), 'a question goes to the newest Flash, streamed');
    ok(c.body.contents.length === 1 && c.body.contents[0].role === 'user' && lastQ(c.body) === 'สวัสดี', 'the first question goes alone');
    ok(c.body.generationConfig.thinkingConfig.thinkingLevel === 'LOW' && !c.body.tools, 'a greeting: "low" thinking; an employee gets no functions');
    ok(flat(await answerOnScreen(p)).includes('คำตอบของ: สวัสดี'), 'the answer shows');

    await ask(p, 'สัปดาห์นี้ฉันทำงานกี่ชั่วโมง');
    c = calls[calls.length - 1];
    ok(JSON.stringify(turnsOf(c.body)) === JSON.stringify([['สวัสดี', 'คำตอบของ: สวัสดี']]) && lastQ(c.body) === 'สัปดาห์นี้ฉันทำงานกี่ชั่วโมง',
      'the next question carries the first turn: user, then the model\'s own answer');
    ok(!/Recent conversation/.test(c.body.systemInstruction.parts[0].text), '…and not as a note in the instructions');

    await ask(p, 'เปิดหน้าปฏิทิน');
    await p.waitForTimeout(1200);   // the page opens 0.8 s after the answer
    await p.evaluate(() => { try { showPage('home', document.querySelector('.nav-btn[data-page=home]')); } catch (e) {} openAIModal(); });
    await ask(p, 'เปรียบเทียบกับสัปดาห์ที่แล้ว');
    c = calls[calls.length - 1];
    const t3 = turnsOf(c.body) || [];
    ok(t3.length === 3 && t3[2][1] === 'เปิดหน้าปฏิทินให้แล้วนะ', 'an action tag is never part of the remembered answer ' + JSON.stringify(t3[2] || null));
    ok(c.body.generationConfig.thinkingConfig.thinkingLevel === 'MEDIUM', 'a comparison: "medium" thinking');

    await ask(p, 'ตอบว่างๆ');   // the stand-in answers nothing: the question fails
    await ask(p, 'รวมตั้งแต่วันที่ 1 กี่ชั่วโมง');
    c = calls[calls.length - 1];
    const t5 = turnsOf(c.body) || [];
    ok(t5.length === 4 && !t5.some(t => t[0] === 'ตอบว่างๆ') && c.body.contents.every(x => x.parts.every(pt => pt.text === undefined || pt.text.trim())),
      'a failed question is not sent again, and no turn is empty');
    ok(c.body.generationConfig.thinkingConfig.thinkingLevel === 'MEDIUM', 'a sum over a span: "medium" thinking');

    const long = 'ก'.repeat(500) + ' ทำไม';
    for (let i = 1; i <= 9; i++) await ask(p, i === 9 ? long : 'คำถามที่ ' + i);
    await ask(p, 'คำถามสุดท้าย');
    c = calls[calls.length - 1];
    const tl = turnsOf(c.body) || [];
    ok(tl.length === 12 && tl[0][0] === 'เปิดหน้าปฏิทิน' && tl[11][0] === long.trim(),   // 14 answered: the 2 oldest are dropped
      `the 12 most recent answered turns go along (was 6) — ${tl.length}, from "${(tl[0] || [''])[0].slice(0, 30)}"`);
    ok((tl[11] || [])[1] === 'คำตอบของ: ' + long.trim(), 'a long question and its answer go whole (they were cut at 300 / 600 letters)');

    await p.clock.fastForward('05:30:00');
    await ask(p, 'ยังจำได้ไหม');
    c = calls[calls.length - 1];
    ok((turnsOf(c.body) || []).length === 12, 'after 5 ½ hours without a message the conversation is still remembered (was 2 hours)');
    await p.clock.fastForward('06:05:00');
    await ask(p, 'เริ่มใหม่');
    c = calls[calls.length - 1];
    ok(c.body.contents.length === 1, 'after more than 6 hours without a message it starts afresh');
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('rudy_aichat_u2') || 'null'));
    ok(saved && saved.turns.length === 1 && saved.turns[0].q === 'เริ่มใหม่' && saved.turns[0].ok, 'the conversation kept on the phone starts afresh too');
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('the admin: the whole team\'s numbers, and the functions');
  {
    const { ctx, p, errors } = await openApp(b, { user: ADMIN, records: RECS, time: AT, storage: KEY, settle: 2500 });
    const calls = await fakeGemini(ctx, body => 'คำตอบของ: ' + lastQ(body));
    await p.evaluate(() => openAIModal());
    await ask(p, 'สรุปชั่วโมงทำงานสัปดาห์นี้');
    const c = calls[calls.length - 1], sys = flat(c.body.systemInstruction.parts[0].text);
    ok(c.body.tools && c.body.tools[0].functionDeclarations.length === 3, 'the admin gets the three data-change functions');
    ok(/Test Three\|this week 2026-12-06 to 2026-12-12 \(so far\)\|4 days, card 35 ชม. 20 นาที/.test(sys) && /สมชาย <b>ทดลอง<\/b>\|this week .*\|5 days/.test(sys),
      'everyone\'s week is there');
    ok(sys.includes(WORKER2.name) && /The asker is the admin/.test(sys), 'the team\'s data is there for the admin');
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }

  section('waiting and failing (v464): the wait is counted, a cut-off answer stays, a dropped connection is said in Thai');
  {
    const { ctx, p, errors } = await openApp(b, { user: WORKER, records: RECS, time: AT, storage: KEY, settle: 2500 });
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
    const sse = parts => parts.map(d => 'data: ' + JSON.stringify(d) + '\r\n\r\n').join('');
    let mode = 'slow';
    const seen = [];
    await ctx.route(/generativelanguage\.googleapis\.com/, async route => {
      const req = route.request(), url = req.url();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (!/:streamGenerateContent\b/.test(url)) return route.abort();
      seen.push(url.replace(/\?.*/, '').split('/').pop());
      if (mode === 'drop') return route.abort('failed');
      if (mode === 'busy' && /gemini-3\.8-flash:/.test(url)) return route.fulfill({ status: 503, headers: Object.assign({ 'content-type': 'application/json' }, cors), body: JSON.stringify({ error: { code: 503, message: 'The model is overloaded.', status: 'UNAVAILABLE' } }) });
      if (mode === 'cut') return route.fulfill({ status: 200, headers: Object.assign({ 'content-type': 'text/event-stream' }, cors),
        body: sse([{ candidates: [{ content: { role: 'model', parts: [{ text: 'ครึ่งแรกของคำตอบ' }] } }] }, { error: { code: 500, message: 'Internal error' } }]) });
      await new Promise(r => setTimeout(r, 7000));   // slow: the first words after 7 s
      return route.fulfill({ status: 200, headers: Object.assign({ 'content-type': 'text/event-stream' }, cors),
        body: sse([{ candidates: [{ content: { role: 'model', parts: [{ text: 'ตอบช้าแต่มา' }] } }] }]) });
    });
    await p.evaluate(() => openAIModal());
    const thinking = () => p.evaluate(() => { const t = document.querySelector('#ai-cmd-result .ai-thinking'); return t ? t.textContent : null; });
    const start = q => p.evaluate(q => { const i = document.getElementById('ai-cmd-input'); i.value = q; window.__done = false; aiCommandSubmit().finally(() => { window.__done = true; }); }, q);
    const done = () => p.waitForFunction(() => window.__done === true, null, { timeout: 60000 });

    await start('ช้าๆ');
    await p.waitForTimeout(2500);
    const t2 = await thinking();
    await p.waitForTimeout(4000);
    const t6 = await thinking();
    await done();
    ok(t2 !== null && !/วิ/.test(t2) && /\d+ วิ$/.test(String(t6).trim()) && +String(t6).match(/(\d+) วิ/)[1] >= 5,
      `the wait is counted from 5 s ("${(t2 || '').trim()}" → "${(t6 || '').trim()}")`);
    ok((await answerOnScreen(p)).includes('ตอบช้าแต่มา'), 'then the answer shows');

    mode = 'busy'; seen.length = 0;
    await start('รุ่นหลักไม่ว่าง');
    await p.waitForTimeout(6500);
    const tb = await thinking();
    await done();
    ok(seen[0] === 'gemini-3.8-flash:streamGenerateContent' && seen[1] === 'gemini-3.5-flash-lite:streamGenerateContent' && /ใช้รุ่นเร็วแทน/.test(tb || ''),
      `the newest Flash busy → the same question to Flash-Lite, and the wait says so ("${(tb || '').trim()}")`);
    await p.evaluate(() => localStorage.removeItem('rudy_ai_lite_until'));

    mode = 'cut';
    await start('ตัดกลางทาง');
    await done();
    const cut = flat(await answerOnScreen(p));
    ok(cut.includes('ครึ่งแรกของคำตอบ') && cut.includes('คำตอบขาดหายกลางทาง'), 'an answer cut off halfway stays on screen, with a note — ' + cut.slice(0, 80));
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('rudy_aichat_u2') || 'null').turns.slice(-1)[0]);
    ok(kept && kept.q === 'ตัดกลางทาง' && !kept.ok, 'it is not remembered as an answer');

    mode = 'drop';
    await start('เน็ตหลุด');
    await done();
    const drop = flat(await answerOnScreen(p));
    ok(/เน็ตหลุดระหว่างรอคำตอบ/.test(drop), 'a dropped connection is said in Thai — ' + drop.slice(0, 80));
    ok(!errors.length, 'no page errors ' + JSON.stringify(errors.slice(0, 2)));
    await ctx.close();
  }
})().catch(crash).finally(async () => { try { await b.close(); } catch (e) {} finish(); });
