/* Quick sort shows main folders only, each with a ▸ that opens its
   subfolders (Kris, 12 Dec: "only show the main folders ... if you hit the
   twirl down then you can add it into one of its subfolders"). Phone size.

     xvfb-run -a node app/tests/browser/v4-quicksort-twirl.browser.js [outDir]
   (needs creator-studio-preview.html: bash app/build-preview.sh) */
const path = require('path'), fs = require('fs');
let pw;
try { pw = require('playwright'); } catch(e){ pw = require('/opt/npm-tools/node_modules/playwright'); }
const out = path.resolve(process.argv[2] || '/tmp');
let fails = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); if(!c) fails++; };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: false,
    args: ['--disable-component-update', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept('Hamstrings'));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html')); await p.waitForTimeout(1500);

  const ids = await p.evaluate(async () => {
    const fit = await SwipeFolders.create('Fitness', '💪');
    const str = await SwipeFolders.create('Strength', '🏋️', fit.id);
    const mob = await SwipeFolders.create('Mobility', '🧘', fit.id);
    const lb = await SwipeFolders.create('Lower back', '🦴', mob.id);
    const am = await SwipeFolders.create('Amiyah', '🧸');
    for(let i = 0; i < 4; i++) await Store.put('swipes', { id: 'q' + i, url: 'https://www.instagram.com/reel/Q' + i + 'abcdefg/',
      title: 'Reel ' + i, source: 'reel', inbox: true, savedAt: Date.now() - i * 1000, folders: [] });
    Screens.push('swipe-sort', {});
    return { fit: fit.id, str: str.id, mob: mob.id, lb: lb.id, am: am.id };
  });
  await p.waitForTimeout(900);

  const names = () => p.$$eval('.qs-folders .qs-f[data-f]', x => x.map(b => b.textContent.replace(/\s+/g, ' ').trim()));
  let n = await names();
  ok(n.length === 2 && n.some(t => /Fitness/.test(t)) && n.some(t => /Amiyah/.test(t)), 'only the main folders show', n);
  ok(!n.some(t => /›/.test(t)), 'no "Fitness › Strength" labels');
  ok(!!(await p.$(`[data-tw="${ids.fit}"]`)) && !(await p.$(`[data-tw="${ids.am}"]`)), 'Fitness has a ▸, Amiyah (no subfolders) doesn\'t');
  ok(/2/.test(await p.textContent(`[data-tw="${ids.fit}"]`)), 'the ▸ shows how many subfolders (2)');
  await p.screenshot({ path: path.join(out, 'qs-twirl-closed.png') });

  /* twirl open: subfolders show, the video stays */
  const first = await p.textContent('.qs-t b');
  await p.tap(`[data-tw="${ids.fit}"]`); await p.waitForTimeout(300);
  n = await names();
  ok(n.length === 4 && n.some(t => /Strength/.test(t)) && n.some(t => /Mobility/.test(t)), 'Fitness ▸ shows Strength and Mobility', n);
  ok(!n.some(t => /Lower back/.test(t)), 'Lower back stays tucked inside Mobility');
  ok(await p.textContent('.qs-t b') === first && /4 left/.test(await p.textContent('.qs-prog')), 'opening it doesn\'t file or move on');
  ok(await p.getAttribute(`[data-tw="${ids.fit}"]`, 'aria-expanded') === 'true', 'the ▸ turns (aria-expanded)');
  await p.screenshot({ path: path.join(out, 'qs-twirl-open.png') });

  /* file into a subfolder */
  await p.tap(`.qs-subs .qs-f[data-f="${ids.str}"]`); await p.waitForTimeout(600);
  ok(await p.evaluate(async id => ((await Store.get('swipes', 'q0')).folders || []).includes(id), ids.str), 'tapping Strength files it in Fitness › Strength');
  ok(/3 left/.test(await p.textContent('.qs-prog')), '…and moves to the next one');
  ok(!!(await p.$(`.qs-subs .qs-f[data-f="${ids.str}"]`)), 'Fitness stays open for the next video');

  /* file into the main folder */
  await p.tap(`.qs-f[data-f="${ids.fit}"]`); await p.waitForTimeout(600);
  ok(await p.evaluate(async id => ((await Store.get('swipes', 'q1')).folders || []).includes(id), ids.fit), 'tapping Fitness itself files it in Fitness');

  /* deeper: Mobility ▸ Lower back */
  await p.tap(`[data-tw="${ids.mob}"]`); await p.waitForTimeout(300);
  ok(!!(await p.$(`.qs-f[data-f="${ids.lb}"]`)), 'Mobility ▸ shows Lower back');
  await p.screenshot({ path: path.join(out, 'qs-twirl-deep.png') });

  /* + In Fitness makes a subfolder and files there */
  await p.tap(`[data-q="newsub"][data-p="${ids.fit}"]`); await p.waitForTimeout(700);
  const ham = await p.evaluate(async () => (await SwipeFolders.all()).find(f => f.name === 'Hamstrings'));
  ok(ham && ham.parent === ids.fit, '+ In Fitness makes Hamstrings inside Fitness', ham && ham.parent);
  ok(ham && await p.evaluate(async id => ((await Store.get('swipes', 'q2')).folders || []).includes(id), ham.id), '…and files the video there');

  /* close it */
  await p.tap(`[data-tw="${ids.fit}"]`); await p.waitForTimeout(300);
  ok((await names()).length === 2, 'tap ▸ again: back to the main folders');

  /* the 1–9 keys follow what's on screen */
  await p.tap(`[data-tw="${ids.fit}"]`); await p.waitForTimeout(300);
  const order = await p.$$eval('.qs-folders .qs-f[data-f]', x => x.map(b => b.dataset.f));
  await p.keyboard.press(String(order.indexOf(ids.mob) + 1)); await p.waitForTimeout(600);
  ok(await p.evaluate(async id => ((await Store.get('swipes', 'q3')).folders || []).includes(id), ids.mob), 'the number key on Mobility files it in Mobility');

  ok(errs.length === 0, 'no page errors', errs);
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  await b.close(); process.exit(fails ? 1 : 0);
})();
