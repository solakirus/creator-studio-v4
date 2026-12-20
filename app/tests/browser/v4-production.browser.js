/* Production (Kris, 20 Dec 2026): the timeline, stage board and deadlines —
   the Month tab's Timeline screen and the three widgets' data. Phone size.
     node app/tests/browser/v4-production.browser.js [outDir] */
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
  await ctx.addInitScript(() => {
    window.__wg = { updates: [] };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { CSWidget: {
      update: async d => { window.__wg.updates.push(JSON.parse(JSON.stringify(d))); },
      takeQueue: async () => ({ actions: [] }), isPlaced: async () => ({ placed: true }), placed: async () => ({ kinds: ['gantt'] }),
      addListener: () => Promise.resolve({ remove(){} }) } } };
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file:///' + path.resolve(__dirname, '../../index.html'));
  await p.waitForFunction(() => window.App && window.Schedule, null, { timeout: 15000 }); await p.waitForTimeout(800);
  const d = await p.evaluate(async () => {
    const A = n => Schedule.addDays(Schedule.todayIso(), n);
    const put = (id, title, days, shots) => Store.put('vlogs', { id, title, acts: [{ id: 'a', beats: [{ id: 'b', title: 'S', shots: shots || [] }] }], schedule: { set: true, days } });
    await put('v1', 'Week 3 vlog', { [A(-1)]: 'film', [A(0)]: 'film', [A(1)]: 'edit', [A(2)]: 'edit', [A(4)]: 'post' }, [{ done: true }, { done: false }]);
    await put('v2', 'Week 4 vlog', { [A(6)]: 'film', [A(8)]: 'edit', [A(10)]: 'post' });
    await put('v3', 'Done already', { [A(-6)]: 'film', [A(-3)]: 'post' });
    await Data.saveClip({ id: 'c1', title: 'Gym Short', plat: 'TikTok', state: 'raw', stage: 'shot', dur: '0:00', schedule: { set: true, days: { [A(1)]: 'edit', [A(2)]: 'post' } } });
    await Data.saveClip({ id: 'c2', title: 'Posted one', plat: 'TikTok', stage: 'published', dur: '0:00', schedule: { set: true, days: { [A(1)]: 'post' } } });
    const P = await Schedule.production(null, 14);
    await Widget.push();
    const snap = window.__wg.updates[window.__wg.updates.length - 1].snapshot;
    return { P: { stages: P.stages, timeline: P.timeline.map(x => x.title), due: P.due.map(x => [x.title, x.inDays, x.sub]) }, prod: snap.production, today: Schedule.todayIso() };
  });
  ok(JSON.stringify(d.P.stages) === '{"plan":1,"shoot":1,"edit":1,"post":0}', 'stages: Week 4 planned, Week 3 shooting (1 of 2 shots), the Short shot and in edit', d.P.stages);
  ok(!d.P.timeline.includes('Done already') && !d.P.timeline.includes('Posted one'), 'what\'s out already is left off');
  ok(d.P.due[0][0] === 'Gym Short' && d.P.due[0][1] === 2 && d.P.due[1][0] === 'Week 3 vlog' && /Shoot · 1\/2 shots · post/.test(d.P.due[1][2]), 'due next, soonest first, with the stage and shots', d.P.due);
  const pr = d.prod;
  ok(pr && pr.from <= d.today && pr.to >= d.today && pr.n === 14, 'the widgets get two weeks from this Sunday', pr && [pr.from, pr.to]);
  ok(pr.videos.length === 3 && pr.videos.every(v => Object.keys(v.days).every(k => k >= pr.from && k <= pr.to)), 'videos with only their days in view', pr.videos.map(v => v.title));
  ok(pr.due.length === 3 && pr.due[0].link === 'cs4://go/clip/c1', 'deadlines, with links', pr.due.map(x => x.title));

  /* the Month tab: Timeline */
  await p.evaluate(() => App.go('weekly')); await p.waitForTimeout(900);
  ok(!!(await p.$('[data-mv="production"]')), 'the Month tab has Timeline');
  await p.tap('[data-mv="production"]'); await p.waitForTimeout(1200);
  ok((await p.$$('.pd-bar')).length === 3, 'one bar per video on the go');
  ok(/1\s*Plan/.test((await p.textContent('.pd-st')).replace(/\s+/g, ' ')), 'the stage board');
  ok((await p.$$('.pd-due')).length === 3 && /2d/.test(await p.textContent('.pd-due')), 'due next with countdowns');
  await p.screenshot({ path: path.join(out, 'production.png'), fullPage: true });
  await p.tap('.pd-due'); await p.waitForTimeout(1000);
  ok(await p.evaluate(() => !!document.querySelector('.screen:last-child') && /Gym Short/.test(document.querySelector('.screen:last-child').textContent)), 'tapping a deadline opens the video');
  await p.evaluate(() => Screens.pop()); await p.waitForTimeout(500);
  await p.tap('[data-pnav="7"]'); await p.waitForTimeout(600);
  ok((await p.$$('.pd-bar')).length === 1, '› moves on: only Week 4 is in the next two weeks', (await p.$$('.pd-bar')).length);
  /* the widget link opens the screen */
  ok(await p.evaluate(() => Shortcuts.handle('cs4://go/production')), 'cs4://go/production opens it');
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
