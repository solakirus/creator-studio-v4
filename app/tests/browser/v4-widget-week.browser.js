/* The Week widget's data (Kris, 20 Dec 2026): snapshot.week holds every day
   from the Sunday two weeks back to eight weeks ahead, by date, each with its
   items in time order and a type for the colour (film, edit, post, habit,
   task); vlog beats scheduled onto a day come too. A tick on the widget comes
   back through takeQueue() like any widget tick, whichever day it was on.

     node app/tests/browser/v4-widget-week.browser.js */
const path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright'); } catch(e){ pw = require('/opt/npm-tools/node_modules/playwright'); }
let pass = 0, fail = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); c ? pass++ : fail++; };
(async () => {
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--allow-file-access-from-files', '--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 } });
  await ctx.route(/^https?:\/\//, r => r.abort());
  await ctx.addInitScript(() => {
    window.__wg = { updates: [], queue: [] };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { CSWidget: {
      update: async d => { window.__wg.updates.push(JSON.parse(JSON.stringify(d))); },
      takeQueue: async () => { const q = window.__wg.queue; window.__wg.queue = []; return { actions: q }; },
      isPlaced: async () => ({ placed: true }), placed: async () => ({ kinds: ['week'] }),
      addListener: () => Promise.resolve({ remove(){} }) } } };
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file:///' + path.resolve(__dirname, '../../index.html'));
  await p.waitForFunction(() => window.App && window.Widget, null, { timeout: 15000 }); await p.waitForTimeout(800);

  const r = await p.evaluate(async () => {
    const day = await Data.currentDay();
    const put = t => Store.put('tasks', { view: 'todo', subs: [], ...t });
    await put({ id: 801, day, title: 'Film Sequence 1', kind: 'shoot', at: '06:30', page: { slots: [{ done: true }, { done: false }] } });
    await put({ id: 802, day, title: 'Morning stretches', habitId: 'h1', at: '05:45' });
    await put({ id: 803, day: day + 1, title: 'Edit Week 3', kind: 'edit' });
    await put({ id: 804, day: day + 2, title: 'Post Gym Short', kind: 'publish', at: '18:00' });
    await put({ id: 805, day: day + 2, title: 'Grocery run', view: 'done' });
    await put({ id: 806, day: day + 30, title: 'Far ahead' });
    await put({ id: 807, day: day + 200, title: 'Too far ahead' });
    await put({ id: 808, day: day - 10, title: 'Earlier' });
    await Store.put('vlogs', { id: 'v9', title: 'Week 4 vlog', acts: [{ id: 'a', beats: [{ id: 'b', title: 'Sequence 2', day: day + 3, shots: [{ done: false }, { done: false }] }] }] });
    Data.invalidate && Data.invalidate('tasks');
    await Widget.push();
    const snap = window.__wg.updates[window.__wg.updates.length - 1].snapshot;
    const pad = n => String(n).padStart(2, '0');
    const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const at = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return iso(d); };
    return { week: snap.week, today: at(0), d1: at(1), d2: at(2), d3: at(3), d30: at(30), dm10: at(-10), size: JSON.stringify(snap).length };
  });
  const w = r.week;
  ok(w && w.today === r.today, 'the snapshot has a week, dated today', w && w.today);
  const from = new Date(w.from + 'T12:00'), to = new Date(w.to + 'T12:00');
  ok(from.getDay() === 0 && to.getDay() === 6 && Math.round((to - from) / 864e5) === 69, 'ten whole weeks, Sunday to Saturday', [w.from, w.to]);
  ok(w.from <= r.dm10 && r.d30 <= w.to, 'two weeks back to eight ahead');
  const t0 = w.days[r.today] || [];
  ok(t0.map(x => x.title).join('|') === 'Morning stretches|Film Sequence 1', 'today, in time order', t0.map(x => x.title));
  ok(t0[1].type === 'film' && t0[1].sub === '1/2 shots' && /shootrun\/801/.test(t0[1].link) && t0[1].check, 'filming: orange, shots got, opens in shoot mode, can be ticked', t0[1]);
  ok(t0[0].type === 'habit', 'a habit is a habit', t0[0].type);
  ok((w.days[r.d1] || [])[0].type === 'edit', 'editing tomorrow');
  const d2 = w.days[r.d2] || [];
  ok(d2.map(x => x.type + ':' + x.done).join() === 'post:false,task:true', 'posting, then what\'s done at the bottom', d2.map(x => x.type + ':' + x.done));
  const d3 = w.days[r.d3] || [];
  ok(d3.length === 1 && d3[0].title === 'Week 4 vlog · Sequence 2' && d3[0].type === 'film' && !d3[0].check && /vlog\/v9/.test(d3[0].link), 'a vlog beat on its day, opening the episode', d3[0]);
  ok((w.days[r.d30] || []).length === 1 && (w.days[r.dm10] || []).length === 1, 'far ahead and earlier days are there');
  ok(!Object.values(w.days).flat().some(x => x.title === 'Too far ahead'), 'beyond eight weeks is left out');
  ok(r.size < 200000, 'small enough to hand over', r.size);

  /* a tick on another day's item comes back like any widget tick */
  const tk = await p.evaluate(async () => {
    window.__wg.queue.push({ type: 'done', key: '803', date: 'x', at: Date.now() });
    await Widget.applyQueue();
    return (await Data.tasks()).find(t => t.id === 803).view;
  });
  ok(tk === 'done', 'ticking tomorrow\'s edit on the widget saves it', tk);
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
