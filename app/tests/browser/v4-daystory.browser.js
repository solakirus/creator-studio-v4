/* Browser test: day stories (daystory.js) — a new vlog and its 7 days from the
   Storyboard, a story per day, what's yours kept, templates, and the Vlog side.

     node app/tests/browser/v4-daystory.browser.js [outDir] */
const path = require('path'), fs = require('fs');
let pw;
try { pw = require('playwright-core'); } catch(e){ try { pw = require('playwright'); } catch(e2){ pw = require('/opt/npm-tools/node_modules/playwright'); } }
const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'out'));
const exe = process.env.CHROME || ['/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
let pass = 0, fail = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${!c && x !== undefined ? '   ' + x : ''}`); c ? pass++ : fail++; };
const url = 'file:///' + path.resolve(__dirname, '../../index.html').replace(/\\/g, '/');
const T = '.screen:last-child';
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: exe, headless: true, args: ['--allow-file-access-from-files', '--no-sandbox', '--disable-background-networking'] });
  const errs = [];
  for(const [w, h, name] of [[1440, 900, 'laptop'], [390, 844, 'phone']]){
    console.log(`\n— ${name} —`);
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 600 });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept());
    const wait = ms => p.waitForTimeout(ms), shot = n => p.screenshot({ path: path.join(out, `day-${n}-${name}.png`) });
    await p.goto(url); await p.waitForFunction(() => window.App && window.DayStory, null, { timeout: 15000 }); await wait(700);
    const newest = () => p.evaluate(async () => (await Store.all('vlogs')).values.sort((a, b) => b.createdAt - a.createdAt)[0]);
    const names = a => a.beats.map(x => x.title).join();

    /* a new vlog from the Storyboard */
    await p.evaluate(async () => { const n = await Data.currentWeek(); await Store.put('vlogs', { id:'old', title:'This one', week:n, format:'weekly', createdAt:1, acts:[] }); window._wk = n; Data.invalidate(); Screens.push('story-home'); });
    await p.waitForSelector(`${T} [data-newvlog]`); await wait(500); await shot('home');
    await p.click(`${T} [data-newvlog]`); await p.waitForSelector(`${T} .dst-day`); await wait(500);
    ok((await p.$$(`${T} .dst-day`)).length === 7, 'New vlog lists the 7 days');
    ok((await p.textContent(`${T} .screenbar, ${T} header`).catch(() => '')).includes('Week ' + (await p.evaluate(() => _wk + 1))) || (await p.textContent(T)).includes('Week ' + (await p.evaluate(() => _wk + 1))), 'and starts on the first week with no vlog');
    await p.click(`${T} [data-wk="-1"]`); await wait(300); ok(!!(await p.$(`${T} .dsn-taken`)), 'a week that has one says so'); await p.click(`${T} [data-wk="1"]`); await wait(300);
    await p.fill(`${T} #dsn-a`, 'Creativity'); await p.click(`${T} [data-start="story"]`); await wait(400);
    ok((await p.$$eval(`${T} .dst-day b`, x => x.map(y => y.textContent))).join() === 'Beginning, middle, end,Rising action,Problem and fix,Quiet day,Challenge,Rising action,Before and after', 'Story week: a different kind of day each day');
    ok(await p.inputValue(`${T} #dsn-a`) === 'Creativity', 'what you typed stays'); await shot('new');
    await p.click(`${T} [data-day="0"]`); await p.waitForSelector('#sheet .dst-row'); await wait(500); await shot('pick');
    await p.click('#sheet [data-story="challenge"]'); await wait(500);
    ok((await p.textContent(`${T} .dst-day:nth-of-type(1) b`)) === 'Challenge', 'a day is changed before you make it');
    await p.click(`${T} [data-make]`); await p.waitForSelector(`${T} .sbp-cover`); await wait(900); await shot('board');
    let v = await newest();
    ok(v.acts.length === 7 && v.acts[0].title === 'Sunday' && v.title === `Week ${v.week} — Creativity` && v.premise === 'Creativity', 'the 7 days are made, named for the week', v.title);
    ok(names(v.acts[1]) === 'Setup,It builds,Harder,The peak,Come down' && v.acts[1].story === 'rising' && v.acts[1].beats[3].fn === 'payoff' && !!v.acts[1].beats[0].purpose, 'a rising action day has its five scenes', names(v.acts[1]));
    ok(v.acts.every((a, i) => a.day === v.acts[0].day + i && a.beats.every(x => x.day === a.day)) && v.acts[0].day === await p.evaluate(async n => Data.dateToDay(await Data.weekStartOf(n)), v.week), 'every day and scene is dated, Sunday to Saturday');
    ok((await p.$$(`${T} .dst-bar`)).length === 7 && (await p.$$(`${T} .sbp-day small`)).length === 7, 'the storyboard shows each day’s date and story');

    /* changing a day keeps what is yours */
    const mon = v.acts[1].id, peak = v.acts[1].beats[3].id, V1 = v.id;
    await p.fill(`${T} [data-sf="name"][data-k="${peak}"]`, 'I ask for the raise'); await wait(200);
    await p.click(`${T} [data-daystory="${mon}"]`); await p.waitForSelector('#sheet .dst-row.on'); await wait(400);
    ok((await p.getAttribute('#sheet .dst-row.on [data-story]', 'data-story')) === 'rising', 'the picker shows the one it has');
    await p.click('#sheet [data-story="problem"]'); await wait(1000);
    const day = async i => (await p.evaluate(id => Store.get('vlogs', id), V1)).acts[i];
    let a = await day(1);
    ok(names(a) === 'The plan,It breaks,I ask for the raise,It works' && a.beats[2].id === peak && a.beats[2].part === 'The fix', 'a scene you named stays, in the nearest part; empty ones change', names(a));
    ok((await p.$$eval(`${T} .sbp-part`, x => x.map(y => y.textContent))).join() === 'The fix', 'its card says which part it plays'); await shot('changed');
    await p.click('.toast-undo'); await wait(900); a = await day(1);
    ok(names(a) === 'Setup,It builds,Harder,I ask for the raise,Come down' && a.story === 'rising', 'Undo puts the day back', names(a));

    /* more of yours than the story has parts; tasks; times */
    const r = await p.evaluate(() => { const B = (t, o) => ({ id:t, title:t, purpose:'', shots:[], ...o }), S = id => DayStory.BUILT_IN.find(s => s.id === id), f = (bs, s, t) => DayStory.fit({ day:3, beats:bs }, S(s), t || new Map());
      const many = f(['A', 'B', 'C', 'D', 'E'].map(x => B(x)), 'quiet'), three = f([B('Gym'), B('Edit'), B('Sleep')], 'rising'), timed = f([B('Sequence 1', { at:'06:00' }), B('Sequence 2'), B('Sequence 3', { shots:[{ id:'s', text:'x' }] })], 'bme');
      const done = f([B('Sequence 1', { taskId:1 }), B('Sequence 2', { taskId:2 })], 'bme', new Map([[1, { view:'done' }], [2, { view:'todo' }]]));
      return { many:many.beats.map(x => x.title + ':' + (x.part || '')).join(), three:three.beats.map(x => x.title).join(), timed:timed.beats.map(x => x.title + (x.at || '') + x.shots.length).join(), gone:done.gone.map(x => x.id).join() }; });
    ok(r.many === 'A:One moment,B:,C:,D:,E:What it means', 'more of yours than parts: all stay, first and last get theirs', r.many);
    ok(r.three === 'Gym,It builds,Edit,The peak,Sleep', 'three of yours spread over a rising day', r.three);
    ok(r.timed === 'Beginning06:000,Middle0,End1', 'one with a time or shots keeps them under its new name', r.timed);
    ok(r.gone === 'Sequence 2', 'one already filmed is never dropped', r.gone);
    await p.evaluate(async ({ id, act }) => { const v = await Store.get('vlogs', id), x = v.acts.find(y => y.id === act); await Store.put('tasks', { id:501, day:x.day, title:x.beats[1].title, view:'todo', kind:'shoot', vlogId:id, beatId:x.beats[1].id, subs:[], shots:[] }); x.beats[1].taskId = 501; await Store.put('vlogs', v); const u = await DayStory.apply(id, act, 'quiet'); window._t1 = !!(await Store.get('tasks', 501)); await u(); window._t2 = !!(await Store.get('tasks', 501)); }, { id:V1, act:v.acts[2].id });
    ok(await p.evaluate(() => _t1 === false && _t2 === true), 'an empty scene’s task goes with it, and Undo brings it back');

    ok(!(await p.evaluate(() => [...document.querySelectorAll('body *')].some(x => !x.children.length && /^Deleted/.test(x.textContent) && x.offsetParent))), 'with one Undo message, not two');
    /* a sequence template, and your own kind of day */
    await p.click(`${T} [data-addtpl="${mon}"]`); await p.waitForSelector('#sheet [data-tpl]'); await wait(400); await p.click('#sheet [data-tpl="sq_gym"]'); await wait(900); a = await day(1);
    ok(a.beats.length === 6 && a.beats[5].title === 'Training session' && a.beats[5].shots.length === 5 && a.beats[5].day === a.day, '+ From a template adds the sequence, its shots and the date', names(a));
    await p.click(`${T} [data-daystory="${mon}"]`); await p.waitForSelector('#sheet [data-keep]'); await wait(400); await p.click('#sheet [data-keep]'); await p.waitForSelector('#dst-n'); await p.fill('#dst-n', 'Gym and grind day'); await p.click('#sheet [data-ok]'); await wait(700);
    await p.click(`${T} [data-daystory="${v.acts[3].id}"]`); await p.waitForSelector('#sheet .dst-row'); await wait(400); await shot('yours');
    ok((await p.textContent('#sheet .dst-row b')) === 'Gym and grind day', 'a day saved as your own is first in the list');
    await p.click('#sheet .dst-row [data-story]'); await wait(900); a = await day(3);
    ok(a.beats.length === 6 && a.beats[5].title === 'Training session' && !a.beats[5].shots.length, 'and fills another day, without the shots', names(a));

    /* default week keeps the stories; adding days; the Vlog side */
    await p.evaluate(async id => { await WeekDefault.saveFrom(await Store.get('vlogs', id)); }, V1);
    await p.evaluate(() => { Screens.pop(); }); await wait(500); await p.evaluate(() => Screens.push('story-new', {})); await p.waitForSelector(`${T} .dst-day`); await wait(400);
    ok((await p.$$eval(`${T} .dst-day b`, x => x.map(y => y.textContent)))[1] === 'Rising action', 'My week: your default week comes with its stories'); await shot('mine');
    await p.click(`${T} [data-make]`); await p.waitForSelector(`${T} .sbp-cover`); await wait(700); v = await newest(); ok(v.acts[1].story === 'rising' && v.acts[1].beats[3].part === 'The peak' && v.acts[0].beats[0].day === v.acts[0].day, 'and the new week has them');
    await p.evaluate(async () => { await WeekDefault.clear(); await Store.put('vlogs', { id:'part', title:'Half', week:2, format:'weekly', createdAt:3, acts:[{ id:'x1', title:'Monday', day:null, beats:[] }, { id:'x2', title:'Friday', day:null, beats:[] }] }); Screens.pop(); }); await wait(500);
    await p.evaluate(() => Screens.push('story-page', { vlogId:'part' })); await p.waitForSelector(`${T} [data-adddays]`); await p.click(`${T} [data-adddays]`); await wait(900);
    const half = await p.evaluate(() => Store.get('vlogs', 'part')); ok(half.acts.map(x => x.title.slice(0, 3)).join() === 'Sun,Mon,Tue,Wed,Thu,Fri,Sat' && half.acts[1].id === 'x1', 'the missing days are added in their places', half.acts.map(x => x.title).join());
    await p.evaluate(() => { Screens.pop(); }); await wait(400); await p.evaluate(id => Screens.push('vlog-day', { vlogId:'part', actId:id }), half.acts[0].id); await p.waitForSelector(`${T} [data-daystory]`); await wait(400);
    await p.click(`${T} [data-daystory]`); await p.waitForSelector('#sheet .dst-row'); await wait(400); await p.click('#sheet [data-story="before"]'); await wait(900); await shot('vlogday');
    ok(names((await p.evaluate(() => Store.get('vlogs', 'part'))).acts[0]) === 'Before,The work,After', 'the Vlog section’s day picks a story too');
    await p.click(`${T} [data-a="add"]`); await p.waitForSelector('#sheet [data-tpl]'); await wait(300); await p.click('#sheet [data-tpl="sq_gym"]'); await wait(800);
    ok((await p.evaluate(() => Store.get('vlogs', 'part'))).acts[0].beats.length === 4, 'and still adds from a template');
    await p.evaluate(() => { Screens.pop(); }); await wait(400); await p.evaluate(() => Screens.push('vlog-new', {})); await p.waitForSelector(`${T} [data-a="daystories"]`); await p.click(`${T} [data-a="daystories"]`); await p.waitForSelector(`${T} .dst-day`); ok(true, 'the Vlog section’s New vlog leads here too');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing runs off the side');
    await ctx.close();
  }
  await b.close();
  ok(!errs.length, 'no page errors', errs.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
