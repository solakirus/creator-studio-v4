/* Swipe File subfolders (Kris, 12 Dec: "are we able to have sub folders I can
   place the videos in"). Phone size, touch.

     node app/tests/browser/v4-swipe-subfolders.browser.js [outDir] */
const path = require('path'), fs = require('fs');
let pw;
try { pw = require('playwright-core'); } catch(e){ try { pw = require('playwright'); } catch(e2){ pw = require('/opt/npm-tools/node_modules/playwright'); } }
const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'out'));
const exe = process.env.CHROME || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',
  '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
let pass = 0, fail = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + x : ''}`); c ? pass++ : fail++; };
const url = 'file:///' + path.resolve(__dirname, '../../index.html').replace(/\\/g, '/');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: exe, headless: true, args: ['--allow-file-access-from-files', '--no-sandbox'] });
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });
  await ctx.route(/^https?:\/\//, r => r.abort());
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto(url); await p.waitForFunction(() => window.App && window.Store && window.SwipeFolders, null, { timeout: 15000 });
  await p.waitForTimeout(600);
  const ids = await p.evaluate(async () => {
    for(let i = 0; i < 5; i++) await Store.put('swipes', { id: 's' + i, title: 'Reel ' + i, url: 'https://www.instagram.com/reel/R' + i + '/', source: 'reel', createdAt: Date.now() - i * 1000 });
    const a = await SwipeFolders.create('Amiyah', '🧸'), bae = await SwipeFolders.create('Bae & Family', '❤️');
    await SwipeFolders.addTo(['s0'], a.id); await SwipeFolders.addTo(['s4'], bae.id);
    return { a: a.id, bae: bae.id };
  });
  await p.evaluate(() => App.go('series')); await p.waitForSelector('.ctnav [data-v="swipe"]'); await p.waitForTimeout(300);
  await p.tap('.ctnav [data-v="swipe"]'); await p.waitForSelector('.segmented [data-view="folders"]'); await p.waitForTimeout(400);
  await p.tap('.segmented [data-view="folders"]'); await p.waitForSelector('.fd-grid'); await p.waitForTimeout(300);

  /* a subfolder, made from inside the folder */
  await p.tap(`.fd-tile[data-view="${ids.a}"]`); await p.waitForTimeout(500);
  ok(!!(await p.$('[data-a="newsub"]')), 'an open folder has + Subfolder');
  await p.tap('[data-a="newsub"]'); await p.waitForSelector('#fd-name'); await p.waitForTimeout(200);
  ok(await p.$eval('#fd-in', s => s.value) === ids.a && /New subfolder/.test(await p.textContent('.sheet h2')), 'the sheet says it goes inside Amiyah');
  await p.fill('#fd-name', 'Dance'); await p.tap('.sheet [data-save]'); await p.waitForTimeout(600);
  const dance = await p.evaluate(async () => (await SwipeFolders.all()).find(f => f.name === 'Dance'));
  ok(dance && dance.parent === ids.a, 'Dance is saved inside Amiyah', dance && dance.parent);
  ok(!!(await p.$(`.fd-subs .fd-tile[data-view="${dance.id}"]`)), 'Amiyah shows Dance as a tile');
  await p.screenshot({ path: path.join(out, 'subfolders-inside.png') });

  /* a swipe into the subfolder: hold-select in All → + Folder lists Dance under Amiyah */
  await p.evaluate(async id => { await SwipeFolders.addTo(['s1', 's2'], id); }, dance.id);
  await p.tap('.fd-back'); await p.waitForTimeout(500);
  const top = await p.$$eval('.fd-grid > .fd-tile[data-view]', x => x.map(t => t.querySelector('.fd-name').textContent.trim() + ' | ' + t.querySelector('.fd-n').textContent.trim()));
  ok(top.filter(t => !/Not in a folder/.test(t)).length === 2 && !top.some(t => /Dance/.test(t)), 'the top level shows only top folders (no Dance)', top.join(' / '));
  ok(top.some(t => /Amiyah \| 3 swipes · 1 folder/.test(t)), 'Amiyah counts the swipes in Dance too, and its folder', top.join(' / '));

  /* into Dance, and back up */
  await p.tap(`.fd-tile[data-view="${ids.a}"]`); await p.waitForTimeout(400);
  ok((await p.$$('.swipegrid .swipecard')).length === 1, 'Amiyah shows the swipe put in it (Dance\'s are in Dance)');
  await p.tap(`.fd-subs .fd-tile[data-view="${dance.id}"]`); await p.waitForTimeout(500);
  ok((await p.$$('.swipegrid .swipecard')).length === 2, 'Dance shows its two swipes');
  ok(/‹ Amiyah/.test(await p.textContent('.fd-back')), 'the back button goes to Amiyah', await p.textContent('.fd-back'));
  await p.screenshot({ path: path.join(out, 'subfolders-dance.png') });
  await p.tap('.fd-back'); await p.waitForTimeout(400);
  ok(/Amiyah/.test(await p.textContent('.fd-head h2')), 'back lands in Amiyah');

  /* pickers show the tree */
  const labels = await p.evaluate(async () => (await SwipeFolders.tree()).map(f => '-'.repeat(f.depth) + f.label));
  ok(labels.join(',').includes('-Amiyah › Dance'), 'the tree lists Dance under Amiyah', labels.join(', '));
  await p.evaluate(() => Screens.push('swipe', { id: 's1' })); await p.waitForTimeout(900);
  const chips = await p.$$eval('[data-fold]', x => x.map(c => c.textContent.trim() + (c.getAttribute('aria-pressed') === 'true' ? '*' : '')));
  ok(chips.some(c => /Amiyah › Dance\*/.test(c)), 'a swipe\'s page shows "Amiyah › Dance", on', chips.join(' / '));
  await p.evaluate(() => Screens.pop()); await p.waitForTimeout(500);

  /* move Dance to the top level; Amiyah can't go inside Dance */
  await p.tap(`.fd-subs .fd-tile[data-view="${dance.id}"]`); await p.waitForTimeout(400);
  await p.tap('[data-a="editfolder"]'); await p.waitForSelector('#fd-in');
  await p.selectOption('#fd-in', ''); await p.tap('.sheet [data-save]'); await p.waitForTimeout(500);
  ok(!(await p.evaluate(async id => (await SwipeFolders.get(id)).parent, dance.id)), 'Edit → Inside: Top level moves Dance out');
  await p.evaluate(async o => { await SwipeFolders.move(o.d, o.a); }, { a: ids.a, d: dance.id });
  ok(await p.evaluate(async o => await SwipeFolders.move(o.a, o.d), { a: ids.a, d: dance.id }) === false, 'a folder can\'t go inside its own subfolder');
  ok(await p.evaluate(async o => { await SwipeFolders.update(o.a, { parent: o.d }); return !(await SwipeFolders.get(o.a)).parent; }, { a: ids.a, d: dance.id }), '…not even through Edit');

  /* deleting Amiyah keeps Dance (moved up) and every swipe */
  await p.evaluate(async a => { await SwipeFolders.remove(a); }, ids.a);
  const after = await p.evaluate(async d => ({ dance: await SwipeFolders.get(d), s1: await Store.get('swipes', 's1') }), dance.id);
  ok(after.dance && !after.dance.parent && after.s1 && after.s1.folders.includes(dance.id), 'deleting Amiyah moves Dance up and keeps its swipes');

  /* a parent deleted on another device: its subfolder shows at the top level */
  const orphan = await p.evaluate(async () => { const l = await SwipeFolders.all(); await SwipeFolders.save(l.concat({ id: 'fd_x', name: 'Lost', parent: 'fd_gone', createdAt: 1 }));
    return (await SwipeFolders.children(null)).some(f => f.id === 'fd_x'); });
  ok(orphan, 'a folder whose parent is gone shows at the top level');

  ok(!errs.length, 'no page errors', errs.join(' | ').slice(0, 200));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
