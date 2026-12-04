/* Swipe player (swipeplayer.js): delete while watching, and tags while
   watching — "+ New" in an open filter, "✎ Edit" to the filter editor and
   back to the same video. Phone size. Players stood in (no internet here).

     node app/tests/browser/v4-swipe-player-edit.browser.js [outDir] */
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
const stub = n => `<html><body style="margin:0;background:#222;color:#fff;display:grid;place-items:center;height:100vh">${n}</body></html>`;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: exe, headless: true, args: ['--allow-file-access-from-files', '--no-sandbox'] });
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true });
  await ctx.route(/instagram\.com|tiktok\.com|youtube|github\.io/, r => r.fulfill({ contentType: 'text/html', body: stub('player') }));
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  let answer = '';
  p.on('dialog', d => d.type() === 'prompt' ? d.accept(answer) : d.accept());
  await p.goto(url); await p.waitForFunction(() => window.App && window.SwipePlayer && window.SwipeTags, null, { timeout: 15000 });
  await p.waitForTimeout(700);
  await p.evaluate(async () => {
    const L = [['Reel one', 'https://www.instagram.com/reel/AAAAA1/'], ['TikTok two', 'https://www.tiktok.com/@a/video/7123456789012345678'],
               ['Reel three', 'https://www.instagram.com/reel/AAAAA3/']];
    for(const [i, [t, u]] of L.entries()) await Store.put('swipes', { id: 's' + i, title: t, url: u, source: 'reel', createdAt: Date.now() - i * 1000 });
  });
  await p.evaluate(() => App.go('series')); await p.waitForSelector('.ctnav [data-v="swipe"]'); await p.waitForTimeout(400);
  await p.click('.ctnav [data-v="swipe"]'); await p.waitForSelector('.swipegrid .swipecard [data-watch]'); await p.waitForTimeout(400);
  await p.click('.swipegrid .swipecard:first-child [data-watch]'); await p.waitForTimeout(600);
  ok(/1 of 3/.test(await p.textContent('.spl-count')), 'playing the first of three');

  /* tags while watching */
  ok(await p.$eval('.spl-groups > :first-child', x => x.hasAttribute('data-pedit')), '✎ Edit comes first in the filters row');
  const gid = await p.$eval('.spl-groups .spl-g[data-pg]', x => x.dataset.pg);
  await p.click(`.spl-g[data-pg="${gid}"]`); await p.waitForTimeout(250);
  ok(await p.$eval('.spl-opts > :first-child', x => x.hasAttribute('data-pnew')), 'an open filter starts with + New');
  answer = 'Grip-cam';
  await p.click('.spl-opts [data-pnew]'); await p.waitForTimeout(600);
  const on = await p.$$eval('.spl-opts .spl-chip[aria-pressed="true"]', x => x.map(y => y.textContent.trim()));
  ok(on.includes('Grip-cam'), '+ New makes the option and puts it on this swipe', on.join(', '));
  const saved = await p.evaluate(async () => { const t = Object.values(await SwipeTags.byId()).find(x => x.tag.name === 'Grip-cam'); const s = await Store.get('swipes', 's0'); return !!t && (s.tagIds || []).includes(t.tag.id); });
  ok(saved, 'saved: the tag in your filters, and on the swipe');
  await p.screenshot({ path: path.join(out, 'swipe-player-new-tag.png') });

  await p.click('[data-spl="next"]'); await p.waitForTimeout(400);
  await p.click('.spl-g[data-pedit]'); await p.waitForTimeout(500);
  ok(!(await p.evaluate(() => SwipePlayer.isOpen())) && /Edit filters/.test(await p.textContent('.sheet, body')), '✎ Edit steps out to Edit filters');
  const tin = await p.$('[data-tname]');
  await tin.fill('Hook — renamed'); await tin.evaluate(x => x.dispatchEvent(new Event('change', { bubbles: true })));
  await p.waitForTimeout(300);
  await p.click('[data-tdone]'); await p.waitForTimeout(700);
  ok(await p.evaluate(() => SwipePlayer.isOpen()) && /2 of 3/.test(await p.textContent('.spl-count')), 'Done comes back to the same video', await p.textContent('.spl-count'));

  /* delete while watching */
  ok(!!(await p.$('[data-spl="delete"]:not([hidden])')), '🗑 Delete under the video');
  await p.click('[data-spl="delete"]'); await p.waitForTimeout(700);
  ok(/2 of 2/.test(await p.textContent('.spl-count')) && /Reel three/.test(await p.textContent('.spl-title')), 'it goes, and the next one plays', await p.textContent('.spl-title'));
  ok(!(await p.evaluate(() => Store.get('swipes', 's1'))), 'gone from the swipe file');
  ok((await p.evaluate(async () => (await Trash.list()).length)) >= 1, 'kept in Recently deleted');
  await p.click('[data-spl="close"]'); await p.waitForTimeout(600);
  ok((await p.$$('.swipegrid .swipecard')).length === 2, 'the grid shows two after closing');

  /* the last one deleted closes the player */
  await p.click('.swipegrid .swipecard:first-child [data-watch]'); await p.waitForTimeout(500);
  await p.click('[data-spl="delete"]'); await p.waitForTimeout(500);
  await p.click('[data-spl="delete"]'); await p.waitForTimeout(600);
  ok(!(await p.evaluate(() => SwipePlayer.isOpen())), 'deleting the last one closes it');

  ok(!errs.length, 'no page errors', errs.join(' | ').slice(0, 200));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
