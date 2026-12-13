/* Quick sort's ✨ Suggested row (foldersuggest.js), phone size.
     xvfb-run -a node app/tests/browser/v4-quicksort-suggest.browser.js [outDir] */
const path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright'); } catch(e){ pw = require('/opt/npm-tools/node_modules/playwright'); }
const out = path.resolve(process.argv[2] || '/tmp');
let fails = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); if(!c) fails++; };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: false, args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html')); await p.waitForTimeout(1500);
  const ids = await p.evaluate(async () => {
    const fit = await SwipeFolders.create('Fitness', '💪');
    const mob = await SwipeFolders.create('Mobility', '🧘', fit.id);
    const str = await SwipeFolders.create('Strength', '🏋️', fit.id);
    const tr = await SwipeFolders.create('Transitions', '🎬');
    const t = ['Fix your lower back with these hip stretches', 'Heavy squat and deadlift day', 'try this', 'welcome to jurassic park'];
    const a = ['mobilitycoach', 'liftbro', 'mobilitycoach', 'figmagirl'];
    for(let i = 0; i < 4; i++) await Store.put('swipes', { id:'q' + i, url:'https://www.instagram.com/reel/S' + i + 'abcdefg/', title:t[i], author:a[i],
      source:'reel', inbox:true, savedAt:Date.now() - i * 1000, folders:[] });
    Screens.push('swipe-sort', {});
    return { fit:fit.id, mob:mob.id, str:str.id, tr:tr.id };
  });
  await p.waitForTimeout(900);
  const sug = async () => p.$$eval('.qs-sug .qs-f', x => x.map(b => [b.dataset.f, b.textContent.trim()]));
  let s = await sug();
  ok(s.length && s[0][0] === ids.mob && /Fitness › Mobility/.test(s[0][1]), 'hip stretches: ✨ Fitness › Mobility first', s);
  ok(!s.some(x => x[0] === ids.fit), 'not Fitness as well (the subfolder is enough)');
  await p.screenshot({ path: path.join(out, 'qs-suggest.png') });
  await p.tap(`.qs-sug [data-f="${ids.mob}"]`); await p.waitForTimeout(600);
  ok(await p.evaluate(async id => ((await Store.get('swipes', 'q0')).folders || []).includes(id), ids.mob), 'one tap files it there and moves on');
  s = await sug();
  ok(s.length && s[0][0] === ids.str, 'deadlifts: ✨ Strength', s);
  await p.tap('[data-q="skip"]'); await p.waitForTimeout(500);
  s = await sug();
  ok(s.length && s[0][0] === ids.mob && /mobilitycoach/.test(await p.getAttribute('.qs-sug .qs-f', 'title') || ''), '"try this" from the same creator: ✨ Mobility, learned just now', s);
  await p.tap('[data-q="skip"]'); await p.waitForTimeout(500);
  ok((await sug()).length === 0 && !(await p.$('.qs-sug')), 'nothing fits: no ✨ row at all');
  ok(errs.length === 0, 'no page errors', errs);
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  await b.close(); process.exit(fails ? 1 : 0);
})();
