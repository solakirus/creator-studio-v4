/* A big swipe file on a phone (Kris, 5 Dec: after the phone joined sync,
   opening the Swipe File paused and closed the app). Every card used to paint
   its picture at once; now covers load near the screen and far ones let go.

     node app/tests/browser/v4-swipe-covers-lazy.browser.js [outDir] */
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
const N = 600;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: exe, headless: true, args: ['--allow-file-access-from-files', '--no-sandbox'] });
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });
  await ctx.route(/^https?:\/\//, r => r.abort());
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  /* any file picker opened is recorded (10 Dec: tapping a card opened one) */
  await p.addInitScript(() => { window.__picks = 0; const c = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function(){ if(this.type === 'file'){ window.__picks++; return; } return c.call(this); }; });
  await p.goto(url); await p.waitForFunction(() => window.App && window.Store, null, { timeout: 15000 });
  await p.waitForTimeout(600);
  /* 600 swipes; half with a big stored cover, a quarter with a platform picture address */
  await p.evaluate(async N => {
    const c = document.createElement('canvas'); c.width = 1500; c.height = 1900;
    const g = c.getContext('2d'); g.fillStyle = '#866'; g.fillRect(0, 0, 1500, 1900);
    const big = await new Promise(r => c.toBlob(r, 'image/png'));
    for(let i = 0; i < N; i++){
      /* 10 Dec: a title that starts with an emoji (and one cut mid-emoji) took the whole grid down */
      const title = i === 3 ? '🔥 Best reel ever' : i === 5 ? '\uD83D cut off' : i === 7 ? '😀😀' : 'Swipe ' + i;
      await Store.put('swipes', { id: 'w' + i, title, url: 'https://www.instagram.com/reel/X' + i + '/', source: 'reel',
        createdAt: Date.now() - i * 1000, imageUrl: i % 4 === 1 ? 'https://scontent.cdninstagram.com/p' + i + '.jpg' : undefined });
      if(i % 2 === 0) await Store.put('swipe-thumb', big, 'w' + i);
    }
  }, N);
  /* 10 Dec: reading every cover at once could stall without an error and
     leave the screen blank. The grid must not depend on such a read. */
  await p.evaluate(() => {
    const all0 = Store.all, map0 = Store.allMap;
    Store.all = s => s === 'swipe-thumb' ? new Promise(() => {}) : all0(s);
    Store.allMap = s => s === 'swipe-thumb' ? new Promise(() => {}) : map0(s);
  });
  await p.evaluate(() => App.go('series')); await p.waitForSelector('.ctnav [data-v="swipe"]'); await p.waitForTimeout(400);
  const t0 = Date.now();
  await p.click('.ctnav [data-v="swipe"]'); await p.waitForSelector('.swipegrid .swipecard'); await p.waitForTimeout(1200);
  const cards = await p.$$eval('.swipegrid .swipecard', x => x.length);
  ok(Date.now() - t0 < 6000, 'the grid draws without reading every cover first', (Date.now() - t0) + ' ms');
  ok(await p.$eval('.swipecard[data-open="w3"] h3', h => h.textContent.includes('🔥 Best reel ever')), 'titles that start with an emoji show (and don’t stop the grid)');
  ok(cards === N, `all ${N} swipes are in the grid`, cards);
  const on = () => p.$$eval('.swipecard .thumb', x => ({ on: x.filter(t => t.dataset.on === '1').length,
    blob: x.filter(t => /blob:|cdninstagram/.test(t.style.backgroundImage)).length }));
  const a = await on();
  ok(a.on > 3 && a.on < 60 && a.blob === a.on, 'only the covers on and near the screen are loaded', JSON.stringify(a));
  ok(await p.$eval('.swipecard:first-child .thumb', t => /blob:/.test(t.style.backgroundImage)), 'the first card shows its picture');
  ok(await p.$eval('.swipecard:last-child .thumb', t => /^url\("data:image\/svg/.test(t.style.backgroundImage)), 'a card far down shows its art for now');
  await p.screenshot({ path: path.join(out, 'swipe-lazy-top.png') });

  /* tapping a card's play button plays it; tapping its picture opens the swipe — no photo picker */
  await p.tap('.swipecard[data-open="w0"] [data-watch]'); await p.waitForTimeout(900);
  ok(await p.evaluate(() => window.SwipePlayer && SwipePlayer.isOpen()) && await p.evaluate(() => window.__picks) === 0,
    'tapping play opens the player, not the photo picker', 'pickers: ' + await p.evaluate(() => window.__picks));
  await p.evaluate(() => { const c = document.querySelector('[data-spl="close"]'); if(c) c.click(); }); await p.waitForTimeout(600);
  await p.tap('.swipecard[data-open="w2"] .thumb'); await p.waitForTimeout(1200);
  ok(await p.evaluate(() => window.__picks) === 0 && /Swipe 2/.test(await p.evaluate(() => document.body.innerText)) && !!(await p.$('[data-detail-thumb], .metaline')),
    'tapping the picture opens the swipe, not the photo picker', 'pickers: ' + await p.evaluate(() => window.__picks));
  await p.evaluate(() => Screens.pop()); await p.waitForTimeout(800);

  /* scroll to the bottom: the bottom loads, the top lets go */
  await p.evaluate(() => { const v = document.querySelector('.swipecard[data-open="w598"]'); v.scrollIntoView(); });
  await p.waitForTimeout(800);
  const z = await on();
  ok(await p.$eval('.swipecard[data-open="w598"] .thumb', t => t.dataset.on === '1' && /blob:/.test(t.style.backgroundImage)), 'scrolled down: a card at the bottom has its picture');
  ok(await p.$eval('.swipecard:first-child .thumb', t => t.dataset.on !== '1' && /data:image\/svg/.test(t.style.backgroundImage)), 'the top ones let go of theirs');
  ok(z.on < 80, 'still only a screenful or so loaded', JSON.stringify(z));
  await p.evaluate(() => document.querySelector('.swipecard:first-child').scrollIntoView());
  await p.waitForTimeout(800);
  ok(await p.$eval('.swipecard:first-child .thumb', t => /blob:/.test(t.style.backgroundImage)), 'back at the top it comes back');

  /* a big cover fetched from a platform is kept small (the phone app fetches
     covers for swipes with no picture when the Swipe File opens) */
  const ctx2 = await b.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });
  await ctx2.route(/^https?:\/\//, r => r.abort());
  const q = await ctx2.newPage(); q.on('pageerror', e => errs.push(e.message));
  await q.goto(url); await q.waitForFunction(() => window.App && window.Store && window.LinkMeta, null, { timeout: 15000 });
  await q.waitForTimeout(500);
  const bigSize = await q.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 1440; c.height = 1800;
    const g = c.getContext('2d'); for(let i = 0; i < 4000; i++){ g.fillStyle = `hsl(${i % 360},60%,50%)`; g.fillRect(Math.random() * 1440, Math.random() * 1800, 30, 30); }
    const big = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.95));
    Object.assign(LinkMeta, { native: () => true, getImage: async () => big,
      get: async () => ({ title: 'Fetched title', author: 'someone', image: 'https://x.cdninstagram.com/a.jpg' }) });
    await Store.put('swipes', { id: 'z1', title: '', url: 'https://www.instagram.com/reel/Z1/', source: 'reel', createdAt: Date.now() });
    return big.size;
  });
  await q.evaluate(() => App.go('series')); await q.waitForSelector('.ctnav [data-v="swipe"]'); await q.waitForTimeout(300);
  await q.click('.ctnav [data-v="swipe"]');
  for(let k = 0; k < 30 && !(await q.evaluate(async () => !!(await Store.get('swipe-thumb', 'z1')))); k++) await q.waitForTimeout(500);
  const kept = await q.evaluate(async () => { const b = await Store.get('swipe-thumb', 'z1'); if(!b) return null; const bm = await createImageBitmap(b); return { size: b.size, w: bm.width }; });
  ok(kept && kept.w === 540 && kept.size < bigSize, 'a 1440-px picture from the platform is kept at 540 px', kept ? `${bigSize} → ${kept.size} bytes, ${kept.w}px` : 'none saved');

  /* a read that fails says so, with Try again — never a blank screen */
  await p.evaluate(() => { const a = Store.all; window.__a = a; Store.all = s => s === 'swipes' ? Promise.reject(new Error('Reading swipes was stopped')) : a(s); });
  await p.evaluate(() => App.go('series')); await p.waitForTimeout(300);
  await p.click('.ctnav [data-v="clips"]').catch(() => {}); await p.waitForTimeout(300);
  await p.click('.ctnav [data-v="swipe"]'); await p.waitForTimeout(1200);
  const errBox = await p.evaluate(() => { const b = document.querySelector('[data-a="retry"]'); return b ? b.closest('.card').innerText : ''; });
  ok(/didn.t open/.test(errBox) && /Reading swipes was stopped/.test(errBox), 'a failed read shows what happened and Try again', errBox.replace(/\n/g, ' | '));
  await p.evaluate(() => { Store.all = window.__a; });
  await p.click('[data-a="retry"]'); await p.waitForTimeout(1500);
  ok((await p.$$('.swipegrid .swipecard')).length >= N, 'Try again opens it');
  await p.screenshot({ path: path.join(out, 'swipe-lazy-retry.png') });

  ok(!errs.length, 'no page errors', errs.join(' | ').slice(0, 200));
  await b.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
