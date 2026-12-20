/* Guiding light (Kris, 12 Dec 2026): a folded section in a vlog's Plan for the
   videos the week is styled after — from the swipe file or a pasted link —
   which also shows in Shoot mode. Phone size.

     node app/tests/browser/v4-guidelight.browser.js [outDir] */
const path = require('path'), fs = require('fs');
let pw;
try { pw = require('playwright-core'); } catch(e){ try { pw = require('playwright'); } catch(e2){ pw = require('/opt/npm-tools/node_modules/playwright'); } }
const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'out'));
const exe = process.env.CHROME || ['/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
let pass = 0, fail = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); c ? pass++ : fail++; };
const url = 'file:///' + path.resolve(__dirname, '../../index.html').replace(/\\/g, '/');
const top = '.screen:last-child';

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: exe, headless: true, args: ['--allow-file-access-from-files', '--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });
  await ctx.route(/^https?:\/\//, r => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let typed = [];
  p.on('dialog', d => d.accept(typed.shift()));
  await p.goto(url); await p.waitForFunction(() => window.App && window.GuideLight && window.ShotList, null, { timeout: 15000 });
  await p.waitForTimeout(800);

  await p.evaluate(async () => {
    const wk = await Data.currentWeek();
    const days = ['Sunday', 'Monday'];
    await Store.put('vlogs', { id:'v1', title:'Week 3', week:wk, format:'weekly', acts:days.map((d, i) => ({ id:'a' + i, title:d, day:null,
      beats:[{ id:'b' + i, title:'Sequence 1', setup:'talking', purpose:'', shots:[{ id:'s' + i + 'a', text:'Wide: walk in' }, { id:'s' + i + 'b', text:'Close: coffee' }] }] })) });
    for(let i = 0; i < 3; i++) await Store.put('swipes', { id:'sw' + i, title:['Cinematic morning routine', 'Fast cut gym edit', 'Day in the life'][i],
      author:'creator' + i, url:'https://www.instagram.com/reel/G' + i + 'abcdefg/', source:'reel', createdAt:Date.now() - i * 1000 });
    /* a cover for the first one */
    const c = document.createElement('canvas'); c.width = 40; c.height = 50; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 40, 50);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg'));
    await Store.put('swipe-thumb', blob, 'sw0');
    /* an order saved before this section existed */
    await Store.put('settings', ['film', 'quarter', 'challenge', 'stands', 'week', 'research'], 'vlog-plan-order');
    Screens.push('vlog', { id:'v1' });
  });
  await p.waitForTimeout(1500);

  const order = await p.$$eval(`${top} .view > .epblk`, xs => xs.map(x => x.dataset.blk).join());
  ok(/guide/.test(order), 'Guiding light is a Plan section', order);
  ok(order === 'schedule,guide,film,quarter,challenge,stands,week,research', 'with an order saved before it existed, it sits just above What to film', order);
  ok(!!(await p.$(`${top} [data-blk="guide"] .epgrip`)), 'it has a ⠿ to move it like the others');
  const det = `${top} details[data-epfold="guide"]`;
  ok(await p.$eval(det, d => !d.open), 'folded to start with (not in the way)');
  ok(/style you're going for/.test(await p.textContent(`${det} > summary .s`)), 'the folded line says what it is for', await p.textContent(`${det} > summary .s`));

  await p.tap(`${det} > summary`); await p.waitForTimeout(300);
  ok(await p.$eval(det, d => d.open), 'tap opens it');
  await p.screenshot({ path: path.join(out, 'gl-empty.png') });

  /* from the swipe file: search, tap, then the note */
  await p.tap(`${top} [data-gl="swipe"]`); await p.waitForSelector('#gl-list .gl-row'); await p.waitForTimeout(300);
  ok((await p.$$('#gl-list .gl-row')).length === 3, 'the picker lists the swipe file');
  await p.fill('#gl-q', 'cinematic'); await p.waitForTimeout(400);
  ok((await p.$$('#gl-list .gl-row')).length === 1, 'search narrows it');
  ok(await p.$eval('#gl-list .gl-th', e => /blob:/.test(e.style.backgroundImage)), 'its cover shows');
  await p.screenshot({ path: path.join(out, 'gl-picker.png') });
  await p.tap('#gl-list .gl-row'); await p.waitForSelector('#gl-n'); await p.waitForTimeout(200);
  await p.fill('#gl-n', 'Slow push-ins, warm grade, voiceover over B-roll'); await p.tap('.sheet [data-ok]'); await p.waitForTimeout(600);
  let g = await p.evaluate(async () => (await Store.get('vlogs', 'v1')).guides);
  ok(g && g.length === 1 && g[0].swipeId === 'sw0' && /warm grade/.test(g[0].note), 'saved on the episode with the note', g);
  ok(/Cinematic morning routine/.test(await p.textContent(`${top} .gl-card`)) && /warm grade/.test(await p.textContent(`${top} .gl-card .gl-note`)), 'the card shows the title and what to take from it');
  ok(/1 video · Cinematic/.test(await p.textContent(`${det} > summary .s`)), 'the folded line updates', await p.textContent(`${det} > summary .s`));
  ok(await p.$eval(det, d => d.open), 'it stays open while you add');

  /* a pasted YouTube link */
  await p.tap(`${top} [data-gl="link"]`); await p.waitForSelector('#gl-u');
  await p.fill('#gl-u', 'youtu.be/dQw4w9WgXcQ'); await p.fill('#gl-t', 'Peter McKinnon B-roll'); await p.fill('#gl-n2', 'Match cuts');
  await p.tap('.sheet [data-ok]'); await p.waitForTimeout(700);
  g = await p.evaluate(async () => (await Store.get('vlogs', 'v1')).guides);
  ok(g.length === 2 && g[1].url === 'https://youtu.be/dQw4w9WgXcQ' && g[1].title === 'Peter McKinnon B-roll', 'a pasted link (https:// added) is the second', g[1]);
  ok(await p.$eval(`${top} .gl-card:nth-of-type(2) .gl-cov, ${top} [data-glcover="${g[1].id}"]`, e => /img\.youtube\.com/.test(e.style.backgroundImage)), 'a YouTube link gets its thumbnail');
  ok(/Main/.test(await p.textContent(`${top} .gl-card`)), 'with two, the first is marked Main');
  await p.screenshot({ path: path.join(out, 'gl-two.png'), fullPage: true });

  /* the second becomes the main one */
  await p.tap(`${top} [data-gl="main"]`); await p.waitForTimeout(500);
  g = await p.evaluate(async () => (await Store.get('vlogs', 'v1')).guides);
  ok(g[0].title === 'Peter McKinnon B-roll', '↑ makes it the main one');

  /* play */
  await p.tap(`${top} [data-gl="play"][data-k="1"]`); await p.waitForSelector('.spl'); await p.waitForTimeout(400);
  ok(/2 of 2/.test(await p.textContent('.spl-count')) && /Cinematic/.test(await p.textContent('.spl-title')), 'tapping a cover plays it in the player, both to flick through');
  await p.tap('.spl [data-spl="close"]'); await p.waitForTimeout(300);

  /* edit the note */
  typed = [];
  await p.tap(`${top} .gl-card:nth-of-type(2) [data-gl="note"], ${top} [data-gl="note"][data-k="1"]`); await p.waitForSelector('#gl-n');
  await p.fill('#gl-n', 'Slow push-ins'); await p.tap('.sheet [data-ok]'); await p.waitForTimeout(500);
  g = await p.evaluate(async () => (await Store.get('vlogs', 'v1')).guides);
  ok(g[1].note === 'Slow push-ins', 'tapping the note edits it');

  /* shoot mode */
  await p.evaluate(() => Screens.push('shoot-run', { host:ShotList.hostBeat('v1', 'b0'), queue:[{ vlogId:'v1', beatId:'b0', title:'Sequence 1' }], qi:0 }));
  await p.waitForSelector('.sr-cap'); await p.waitForTimeout(500);
  const sg = await p.$('.sr-guide');
  ok(!!sg && /Guiding light · Peter McKinnon B-roll · \+1/.test(await sg.textContent()), 'Shoot mode shows the guiding light', sg && await sg.textContent());
  ok(/Match cuts/.test(await p.textContent('.sr-gnote')), '…with what to take from it');
  await p.screenshot({ path: path.join(out, 'gl-shoot.png') });
  await p.tap('.sr-guide'); await p.waitForSelector('.spl'); await p.waitForTimeout(300);
  ok(/1 of 2/.test(await p.textContent('.spl-count')), 'tapping it plays the main one');
  await p.keyboard.press('Space'); await p.waitForTimeout(300);
  ok(!(await p.textContent('.sr-go')).includes('Taken'), 'Space while watching doesn\'t tick the shot');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok(!(await p.$('.spl')) && !!(await p.$('.sr-cap')), 'Esc closes the player, not Shoot mode');

  /* remove */
  await p.evaluate(() => Screens.pop()); await p.waitForTimeout(800);
  const det2 = `${top} details[data-epfold="guide"]`;
  ok(await p.$eval(det2, d => d.open), 'open or shut is remembered');
  await p.tap(`${top} [data-gl="rm"][data-k="0"]`); await p.waitForTimeout(500);
  g = await p.evaluate(async () => (await Store.get('vlogs', 'v1')).guides);
  ok(g.length === 1 && g[0].swipeId === 'sw0', '✕ takes one off');

  /* the picker marks what's already in */
  await p.tap(`${top} [data-gl="swipe"]`); await p.waitForSelector('#gl-list .gl-row');
  ok(await p.$eval('#gl-list [data-sw="sw0"]', e => e.classList.contains('on')), 'the picker ticks the ones already added');
  await p.evaluate(() => App.closeSheet());

  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
