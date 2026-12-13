/* A habit's follow-along videos (Kris, 12 Dec 2026: "attach [the swipe files
   that show the stretches] to the habit just so I can see it when I'm about
   to do it"). On the habit's page, and a ▶ on its row on Today. Phone size.

     cd app && bash build-preview.sh
     node tests/browser/v4-habit-videos.browser.js [outDir] */
let pw; try { pw = require('playwright'); } catch(e){ pw = require('/opt/npm-tools/node_modules/playwright'); }
const path = require('path'), fs = require('fs');
const out = path.resolve(process.argv[2] || '/tmp');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args:['--no-sandbox'] });
  const ctx = await b.newContext({ viewport:{ width:390, height:844 }, deviceScaleFactor:2, hasTouch:true });
  await ctx.route(/^https?:\/\//, r => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  await p.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html'));
  await p.waitForTimeout(1500);
  let fails = 0;
  const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); if(!c) fails++; };

  const ids = await p.evaluate(async () => {
    for(let i = 0; i < 3; i++) await Store.put('swipes', { id:'st' + i, title:['Lower back stretch routine', '5 min hip openers', 'Hamstring flow'][i],
      author:'mobilitycoach', url:'https://www.instagram.com/reel/S' + i + 'abcdefg/', source:'reel', createdAt:Date.now() - i * 1000 });
    const a = await Habits.save({ name:'Morning stretches', per:'day', color:'#4F9DF7', group:'Body', source:{ type:'own' } });
    const old = await Habits.save({ name:'Hip routine', per:'day', color:'#5BBE6A', group:'Body', source:{ type:'own' }, swipeId:'st1' });
    const plain = await Habits.save({ name:'Read', per:'day', color:'#E2564A', source:{ type:'own' } });
    localStorage.setItem('cs4-hb-open', '1');
    App.refreshTab();
    return { a:a.id, old:old.id, plain:plain.id };
  });
  await p.waitForTimeout(1500);

  console.log('Today, before');
  ok(!(await p.$(`[data-hb-watch="${ids.a}"]`)), 'no ▶ on a habit with no videos');
  ok(!!(await p.$(`[data-hb-watch="${ids.old}"]`)), 'a habit made from a swipe already has its ▶');

  console.log('\nthe habit page');
  await p.evaluate(id => Screens.push('habit', { id, onChange: () => App.refreshTab() }), ids.a);
  await p.waitForSelector('.screen:last-child #glHost'); await p.waitForTimeout(400);
  const T = '.screen:last-child';
  ok(/Follow along/.test(await p.textContent(`${T} .hb-capsrow`)), 'a Follow along section at the top');
  ok(/tap away on Today/.test(await p.textContent(`${T} #glHost`)), 'empty, it says what it is for');
  await p.screenshot({ path: path.join(out, 'hv-empty.png') });
  await p.tap(`${T} [data-gl="swipe"]`); await p.waitForSelector('#gl-list .gl-row');
  await p.fill('#gl-q', 'lower back'); await p.waitForTimeout(400);
  await p.tap('#gl-list .gl-row'); await p.waitForSelector('#gl-n');
  ok(/What to watch for/.test(await p.textContent('.sheet h2')), 'the note asks what to watch for');
  await p.fill('#gl-n', 'Hold 30s each side'); await p.tap('.sheet [data-ok]'); await p.waitForTimeout(700);
  let h = await p.evaluate(async id => await Habits.get(id), ids.a);
  ok(h.guides && h.guides.length === 1 && h.guides[0].swipeId === 'st0' && h.guides[0].note === 'Hold 30s each side', 'saved on the habit', h.guides);
  ok(h.name === 'Morning stretches' && h.source.type === 'own', 'the rest of the habit is untouched');
  ok(/Lower back stretch routine/.test(await p.textContent(`${T} .gl-card`)), 'the card shows on its page');
  await p.tap(`${T} [data-gl="link"]`); await p.waitForSelector('#gl-u');
  await p.fill('#gl-u', 'https://www.youtube.com/watch?v=abcdefghijk'); await p.fill('#gl-t', 'Yoga with Adriene — back'); await p.tap('.sheet [data-ok]'); await p.waitForTimeout(700);
  h = await p.evaluate(async id => await Habits.get(id), ids.a);
  ok(h.guides.length === 2, 'and a link');
  await p.screenshot({ path: path.join(out, 'hv-page.png') });

  /* editing the habit keeps them */
  await p.evaluate(async id => { const x = await Habits.get(id); x.name = 'Morning stretch'; await Habits.save(x); }, ids.a);
  ok((await p.evaluate(async id => (await Habits.get(id)).guides.length, ids.a)) === 2, 'renaming the habit keeps its videos');

  console.log('\nToday, after');
  await p.evaluate(() => Screens.pop()); await p.waitForTimeout(1200);
  ok(!!(await p.$(`[data-hb-watch="${ids.a}"]`)), 'its row has a ▶');
  ok(!(await p.$(`[data-hb-watch="${ids.plain}"]`)), 'Read still has none');
  await p.screenshot({ path: path.join(out, 'hv-today.png') });
  await p.tap(`[data-hb-watch="${ids.a}"]`); await p.waitForSelector('.spl'); await p.waitForTimeout(400);
  ok(/1 of 2/.test(await p.textContent('.spl-count')) && /Lower back/.test(await p.textContent('.spl-title')), '▶ plays its videos, first one first');
  ok(!(await p.$('#glHost')), 'it doesn\'t open the habit page underneath');
  await p.tap('.spl [data-spl="close"]'); await p.waitForTimeout(300);
  const done = await p.evaluate(async id => (await Data.tasks()).find(t => t.habitId === id && t.view === 'done'), ids.a);
  ok(!done, 'watching doesn\'t tick it');
  await p.tap(`[data-hb-watch="${ids.old}"]`); await p.waitForSelector('.spl'); await p.waitForTimeout(300);
  ok(/hip openers/.test(await p.textContent('.spl-title')), 'the old swipe-made habit plays its swipe');
  await p.tap('.spl [data-spl="close"]');

  ok(errs.length === 0, 'no page errors', errs);
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  await b.close(); process.exit(fails ? 1 : 0);
})();
