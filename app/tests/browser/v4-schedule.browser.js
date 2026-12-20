/* A video's schedule (schedule.js; Kris, 20 Dec 2026): paint shoot, edit and
   post days on an episode or a clip. It starts from what's already planned
   (an episode's sequences and release, a clip's pipeline tasks); painted days
   become tasks on Today and go again when the day is cleared. Phone size.

     node app/tests/browser/v4-schedule.browser.js [outDir] */
const path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright'); } catch(e){ pw = require('/opt/npm-tools/node_modules/playwright'); }
const out = path.resolve(process.argv[2] || '/tmp');
let pass = 0, fail = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); c ? pass++ : fail++; };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--allow-file-access-from-files', '--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });
  await ctx.route(/^https?:\/\//, r => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('file:///' + path.resolve(__dirname, '../../index.html'));
  await p.waitForFunction(() => window.App && window.Schedule && window.Months, null, { timeout: 15000 }); await p.waitForTimeout(800);

  const s = await p.evaluate(async () => {
    const day = await Data.currentDay();
    const wk = Math.ceil(day / 7);
    await Store.put('vlogs', { id: 'v1', title: 'Week 3 vlog', week: wk, format: 'weekly', acts: [{ id: 'a0', title: 'Sunday', beats: [
      { id: 'b0', title: 'Sequence 1', day, shots: [{ id: 's1', text: 'Wide', done: true }, { id: 's2', text: 'Close', done: false }] },
      { id: 'b1', title: 'Sequence 2', day: day + 1, shots: [{ id: 's3', text: 'Walk' }] }] }] });
    const c = await Data.saveClip({ id: 'c1', title: 'Gym Short', plat: 'TikTok', state: 'raw', stage: 'planned', dur: '0:00' });
    await Store.put('tasks', { id: 901, day: day + 2, title: 'Edit · Gym Short', kind: 'edit', clipId: 'c1', view: 'todo', subs: [], shots: [] });
    await Store.put('tasks', { id: 902, day: day + 4, title: 'Publish · Gym Short', kind: 'publish', clipId: 'c1', view: 'todo', subs: [], shots: [] });
    Data.invalidate('tasks');
    const t = Schedule.todayIso();
    const dv = await Schedule.daysOf('vlog', await Store.get('vlogs', 'v1'));
    const dc = await Schedule.daysOf('clip', await Store.get('clips', 'c1'));
    const rel = (await Months.datesOf(await Store.get('vlogs', 'v1'))).releaseDate;
    return { t, t1: Schedule.addDays(t, 1), t2: Schedule.addDays(t, 2), t4: Schedule.addDays(t, 4), dv, dc, rel };
  });
  ok(s.dv[s.t] === 'film' && s.dv[s.t1] === 'film', 'an episode starts with its sequences\' days as shoot days', s.dv);
  ok(s.dv[s.rel] === 'post', 'and its release day as post', s.rel);
  ok(s.dc[s.t2] === 'edit' && s.dc[s.t4] === 'post', 'a clip starts from its pipeline edit and publish tasks', s.dc);

  /* the episode's Plan: a Schedule section, folded */
  await p.evaluate(() => Screens.push('vlog', { id: 'v1' })); await p.waitForTimeout(1500);
  const T = '.screen:last-child', det = `${T} details[data-epfold="schedule"]`;
  ok(!!(await p.$(det)), 'the episode Plan has a Schedule section');
  ok(/2 shoot · 1 post/.test(await p.textContent(`${det} > summary .s`)), 'its folded line counts the days', await p.textContent(`${det} > summary .s`));
  await p.tap(`${det} > summary`); await p.waitForTimeout(400);
  ok(await p.$eval(`${T} .sch-d[data-sd="${s.t}"]`, e => e.classList.contains('on') && /Shoot/.test(e.textContent)), 'today shows as a shoot day');
  /* paint two edit days */
  await p.tap(`${T} [data-sm="edit"]`); await p.waitForTimeout(150);
  await p.tap(`${T} .sch-d[data-sd="${s.t2}"]`); await p.waitForTimeout(500);
  const t3 = await p.evaluate(() => Schedule.addDays(Schedule.todayIso(), 3));
  await p.tap(`${T} .sch-d[data-sd="${t3}"]`); await p.waitForTimeout(700);
  await p.screenshot({ path: path.join(out, 'sched-episode.png'), fullPage: false });
  let r = await p.evaluate(async () => {
    const v = await Store.get('vlogs', 'v1');
    Data.invalidate('tasks');
    const ts = (await Data.tasks()).filter(t => t.vlogId === 'v1');
    return { days: v.schedule && v.schedule.days, set: v.schedule && v.schedule.set, tasks: await Promise.all(ts.map(async t => ({ k: t.kind, iso: await Schedule.isoOfDay(t.day), title: t.title, key: t.schedKey }))) };
  });
  ok(r.set && r.days[s.t2] === 'edit' && r.days[t3] === 'edit' && r.days[s.t] === 'film', 'saved on the episode, with what was worked out kept', r.days);
  const edits = r.tasks.filter(x => x.k === 'edit').map(x => x.iso).sort();
  ok(JSON.stringify(edits) === JSON.stringify([s.t2, t3]) && r.tasks.every(x => x.k !== 'edit' || x.title === 'Edit · Week 3 vlog'), 'each edit day is a task on Today', r.tasks);
  ok(!r.tasks.some(x => x.k === 'shoot'), 'no second shoot task where the sequences already are');
  ok(/2 shoot · 2 edit · 1 post/.test(await p.textContent(`${det} > summary .s`)), 'the folded line follows');
  /* clear one */
  await p.tap(`${T} .sch-d[data-sd="${t3}"]`); await p.waitForTimeout(700);
  r = await p.evaluate(async () => { Data.invalidate('tasks'); return (await Data.tasks()).filter(t => t.vlogId === 'v1' && t.kind === 'edit').length; });
  ok(r === 1, 'clearing a day takes its task away', r);
  /* a shoot day with no sequence makes a shoot task */
  const t5 = await p.evaluate(() => Schedule.addDays(Schedule.todayIso(), 5));
  await p.tap(`${T} [data-sm="film"]`); await p.tap(`${T} .sch-d[data-sd="${t5}"]`); await p.waitForTimeout(700);
  r = await p.evaluate(async () => { Data.invalidate('tasks'); return (await Data.tasks()).filter(t => t.vlogId === 'v1' && t.kind === 'shoot').map(t => t.title); });
  ok(r.length === 1 && r[0] === 'Shoot · Week 3 vlog', 'a shoot day without a sequence becomes a shoot task', r);
  /* ‹ › */
  await p.tap(`${T} [data-snav="7"]`); await p.waitForTimeout(200);
  ok(!(await p.$(`${T} .sch-d[data-sd="${s.t}"]`)), '› moves on a week');

  /* the clip page: Plan and Shoot tabs */
  await p.evaluate(() => Screens.pop()); await p.waitForTimeout(500);
  await p.evaluate(() => Screens.push('clip', { id: 'c1' })); await p.waitForTimeout(1500);
  ok(!!(await p.$(`${T} #sec-sched`)), 'the clip page has a Schedule section');
  ok(/1 edit · 1 post/.test(await p.textContent(`${T} [data-schn]`)), 'with the pipeline\'s days', await p.textContent(`${T} [data-schn]`));
  await p.tap(`${T} #sec-sched > summary`); await p.waitForTimeout(400);
  await p.tap(`${T} [data-sm="film"]`); await p.tap(`${T} .sch-d[data-sd="${s.t1}"]`); await p.waitForTimeout(800);
  r = await p.evaluate(async () => { Data.invalidate('tasks'); const c = await Store.get('clips', 'c1'); const ts = (await Data.tasks()).filter(t => t.clipId === 'c1');
    return { sched: c.schedule, kinds: ts.map(t => t.kind).sort(), title: c.title, stage: c.stage }; });
  ok(r.sched && r.sched.days[s.t1] === 'film' && JSON.stringify(r.kinds) === '["edit","publish","shoot"]', 'painting a shoot day on the clip adds its shoot task beside the pipeline\'s', r);
  ok(r.title === 'Gym Short' && r.stage === 'planned', 'the rest of the clip is untouched');
  await p.tap(`${T} [data-ctab="shoot"]`); await p.waitForTimeout(600);
  ok(!!(await p.$(`${T} #sec-sched`)), 'Schedule is on the Shoot tab too');
  await p.screenshot({ path: path.join(out, 'sched-clip.png') });

  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
