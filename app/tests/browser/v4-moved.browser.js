/* Browser test: fitness and food moved to Homebase (Dec 27, 2026) — nothing
   opens or shows them any more, what was saved stays, habits keep working.
     node app/tests/browser/v4-moved.browser.js [outDir] */
const path = require('path'), fs = require('fs');
let pw;
try { pw = require('playwright-core'); } catch(e){ try { pw = require('playwright'); } catch(e2){ pw = require('/opt/npm-tools/node_modules/playwright'); } }
const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'out'));
const exe = process.env.CHROME || ['/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
let pass = 0, fail = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${!c && x !== undefined ? '   ' + x : ''}`); c ? pass++ : fail++; };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: exe, headless: true, args: ['--allow-file-access-from-files', '--no-sandbox', '--disable-background-networking'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('file:///' + path.resolve(__dirname, '../../index.html').replace(/\\/g, '/')); await p.waitForFunction(() => window.App && window.Habits, null, { timeout: 15000 }); await p.waitForTimeout(700);
  await p.evaluate(async () => {
    const day = await Data.todayDay(), at = await Data.dayToDate(day);
    await Store.put('meals', { id:'m1', title:'Chicken bowl', category:'Entrees', tags:[], ingredients:[] });
    await Store.put('prep', { id:'pp', date:at + 1000, mealIds:['m1'], batches:1 });
    await Nutrition.setSlot(Nutrition.isoWeek(new Date(at)), Nutrition.DAYS[new Date(at).getDay()], 'dinner', 'm1');
    await Store.put('routines', { id:'r1', name:'Push', items:[{ name:'Bench', sets:3, reps:5 }] });
    await Store.put('sessions', { id:'s1', name:'Push', finishedAt:at - 3 * 864e5, exercises:[] });
    await Store.put('runs', { id:'rn1', km:5, sec:1500, at:at - 2 * 864e5 + 3600e3 });
    await Store.put('tasks', { id:1, day, title:'Push day', kind:'workout', routineId:'r1', view:'todo', subs:[], cad:'', pri:'med' });
    await Store.put('tasks', { id:2, day:day + 2, title:'Pull day', kind:'workout', view:'todo', subs:[], cad:'', pri:'med' });
    await Store.put('tasks', { id:3, day:day - 1, title:'Leg day', kind:'workout', view:'done', subs:[], cad:'', pri:'med' });
    await Store.put('tasks', { id:4, day, title:'Call the bank', view:'todo', subs:[], cad:'', pri:'med' });
    await Habits.save({ id:'hr', name:'Run', per:'day', source:{ type:'runs' }, createdKey:Habits.keyOf(at - 5 * 864e5) });
    Data.invalidate(); App.go('today');
  });
  await p.waitForTimeout(2000);
  const today = await p.evaluate(() => document.querySelector('#view, .view, body').innerText);
  ok(/Call the bank/.test(today) && !/Meals planned|Meal prep session|Chicken bowl/.test(today), 'Today: tasks, no meals or meal prep');
  ok(/Push day/.test(today), 'a workout already on Today stays until you clear it');
  const h = await p.evaluate(async () => { const x = (await Habits.all()).find(y => y.id === 'hr'), idx = await Habits.facts(), at = await Data.dayToDate(await Data.todayDay());
    const t = (await Data.tasks()).find(y => y.habitId === 'hr' && y.day === idx_day(at)); function idx_day(){ return window.__d; } return { old:Habits.dayStatus(x, Habits.keyOf(at - 2 * 864e5), idx, Habits.keyOf(at)), tasks:(await Data.tasks()).filter(y => y.habitId === 'hr').length, own:Habits.isOwn(x.source) }; });
  ok(h.old === 'done' && h.tasks >= 6, 'a run habit keeps its logged runs and now has its own task to tick', JSON.stringify(h));
  const ticked = await p.evaluate(async () => { const d = await Data.todayDay(), t = (await Data.tasks()).find(y => y.habitId === 'hr' && y.day === d); t.view = 'done'; await Store.put('tasks', t); Data.invalidate('tasks');
    const x = (await Habits.all()).find(y => y.id === 'hr'), k = Habits.keyOf(await Data.dayToDate(d)); return Habits.dayStatus(x, k, await Habits.facts(), k); });
  ok(ticked === 'done', 'ticking it fills the day', ticked);
  await p.evaluate(() => { const e = document.querySelector('.tab[aria-label="Tools"]'); if(e) e.click(); }); await p.waitForTimeout(600);
  const tools = await p.$$eval('[data-tool]', x => x.map(y => y.dataset.tool)); ok(tools.length === 7 && !tools.includes('workout') && !tools.includes('nutrition') && tools.includes('program'), 'Tools: no Workout or Nutrition', tools.join());
  await p.screenshot({ path: path.join(out, 'moved-tools.png') });
  for(const u of ['workout', 'run', 'meals']){ const r = await p.evaluate(async u => { const ok = Shortcuts.handle('cs4://go/' + u); await new Promise(r => setTimeout(r, 400)); return [!!(await ok), Screens.depth(), document.querySelector('.toast').textContent]; }, u); ok(r[0] && r[1] === 0 && /Homebase/.test(r[2]), `an old ${u} shortcut lands on Today and says where it went`, JSON.stringify(r)); }
  await p.evaluate(() => TaskForm.open({})); await p.waitForTimeout(800); ok(!(await p.$('#tf-workout')) && !!(await p.$('#tf-kind')), 'Add a task: no workout picker'); await p.evaluate(() => App.closeSheet()); await p.waitForTimeout(400);
  await p.evaluate(() => Screens.push('task', { id:1 })); await p.waitForTimeout(900); ok(!(await p.$('[data-start-workout],[data-link-workout]')), 'a task page has no workout buttons'); await p.evaluate(() => Screens.pop()); await p.waitForTimeout(400);
  for(const s of ['awards', 'data-hub', 'profile', 'habits', 'program', 'daysheet']){ await p.evaluate(async s => Screens.push(s, s === 'daysheet' ? { day:await Data.todayDay() } : {}), s); await p.waitForTimeout(700); const t = await p.evaluate(() => { const x = document.querySelector('.screen:last-child').innerText; Screens.pop(); return x; }); ok(t.length > 20 && !/Saved meals|Pantry|first workout|Meal prep session/i.test(t), s + ' still opens'); await p.waitForTimeout(350); }
  await p.evaluate(() => Screens.push('settings')); await p.waitForTimeout(900); await p.click('[data-go="movedlife"]'); await p.waitForTimeout(700); await p.screenshot({ path: path.join(out, 'moved-settings.png') });
  const sh = await p.evaluate(() => (document.querySelector('.sheet.on, .sheet.open') || document.querySelector('.sheet')).innerText); ok(/1 finished workout, 1 routine, 1 run and 1 meal/.test(sh) && /Clear 2 workouts/.test(sh), 'Settings counts what is kept', sh);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.click('[data-save]')]); const f = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); ok(f.data.meals.length === 1 && f.data.sessions.length === 1 && f.data.routines.length === 1 && !f.data.tasks, 'and saves it as a file', Object.keys(f.data).join());
  await p.click('[data-clear]'); await p.waitForTimeout(200); ok(await p.evaluate(() => Store.get('tasks', 1).then(x => !!x)), 'clearing asks once more'); await p.click('[data-clear]'); await p.waitForTimeout(700);
  const left = await p.evaluate(async () => [!!(await Store.get('tasks', 1)), !!(await Store.get('tasks', 2)), !!(await Store.get('tasks', 3)), !!(await Store.get('tasks', 4)), !!(await Store.get('meals', 'm1')), !!(await Store.get('sessions', 's1'))]); ok(left.join() === 'false,false,true,true,true,true', 'only the unfinished workouts ahead go', left.join());
  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
