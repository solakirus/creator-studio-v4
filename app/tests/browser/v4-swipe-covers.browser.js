/* Browser test: swipe card covers.
     cd app && bash build-preview.sh && cd .. && xvfb-run node app/tests/browser/v4-swipe-covers.browser.js /tmp
   - A swipe with no picture draws its made-up art (it used to draw an empty
     box: the art's double quotes cut the style="" attribute short).
   - A Facebook/Instagram picture address past its end date (oe=) isn't shown;
     a live one is drawn with the art under it.
   - Looking the swipe up again replaces a dead address with the fresh one and
     keeps the picture (LinkMeta stands in for the phone's native requests). */
let pw; try { pw = require('playwright-core'); } catch (e) { try { pw = require('playwright'); } catch (e2) { pw = require('/opt/npm-tools/node_modules/playwright'); } }
const path = require('path');

(async () => {
  const out = process.argv[2] || '/tmp';
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', headless: false, args: ['--no-sandbox'] });
  let fails = 0;
  const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); if (!c) fails++; };
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html')); await p.waitForTimeout(1500);
  const future = Math.floor(Date.now() / 1000 + 86400 * 5).toString(16);
  await p.evaluate(async future => {
    await Store.put('swipes', { id: 'c_none', url: 'https://www.facebook.com/reel/1234567890123/', title: 'No pic', source: 'facebook', createdAt: 3, inbox: true });
    await Store.put('swipes', { id: 'c_dead', url: 'https://www.facebook.com/reel/1234567890124/', title: 'Dead pic', author: 'someone',
      imageUrl: 'https://scontent.xx.fbcdn.net/v/t.jpg?oh=1&oe=65000000', source: 'facebook', createdAt: 2, inbox: true });
    await Store.put('swipes', { id: 'c_live', url: 'https://www.facebook.com/reel/1234567890125/', title: "Live pic's", author: 'someone',
      imageUrl: 'https://scontent.xx.fbcdn.net/v/live.jpg?oh=1&oe=' + future, source: 'facebook', createdAt: 1, inbox: true });
    Screens.push('swipe-file');
  }, future);
  await p.waitForTimeout(1200);

  const bg = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.swipecard[data-open]')].map(c => {
    const t = c.querySelector('.thumb'); return [c.dataset.open, t ? getComputedStyle(t).backgroundImage : ''];
  })));
  ok(/^url\("data:image\/svg\+xml/.test(bg.c_none || ''), 'no picture: the made-up art shows', (bg.c_none || '').slice(0, 40));
  ok(/^url\("data:image\/svg\+xml/.test(bg.c_dead || '') && !/scontent/.test(bg.c_dead), 'dead picture address: art instead', (bg.c_dead || '').slice(0, 40));
  ok(/^url\("https:\/\/scontent[^)]*live\.jpg[^)]*"\), url\("data:image\/svg/.test(bg.c_live || ''), 'live picture, art underneath', (bg.c_live || '').slice(0, 70));
  await p.screenshot({ path: path.join(out, 'covers.png') });

  console.log('\nLooking it up again');
  const fresh = 'https://scontent.xx.fbcdn.net/v/fresh.jpg?oh=2&oe=' + future;
  await p.evaluate(fresh => {
    /* the phone: native requests that can read Facebook */
    LinkMeta.native = () => true;
    window.__asked = [];
    LinkMeta.getImage = async u => { __asked.push(u); return /fresh/.test(u) ? new Blob([new Uint8Array(5000)], { type: 'image/jpeg' }) : null; };
    LinkMeta.get = async () => ({ title: '', author: 'someone', image: fresh });
  }, fresh);
  /* run the app's own queue on it through the "Find covers" path */
  const after = await p.evaluate(async () => {
    const before = await Store.get('swipes', 'c_dead');
    if (!window.__swipeTest || !__swipeTest.enrich) return { skip: true };
    await __swipeTest.enrich(before);
    const s = await Store.get('swipes', 'c_dead');
    const t = await Store.get('swipe-thumb', 'c_dead');
    return { img: s.imageUrl, thumb: !!t, asked: __asked };
  });
  if (after.skip) { ok(false, 'test hook __swipeTest.enrich exists'); }
  else {
    ok(!after.asked.some(u => /oe=65000000/.test(u)), "the dead address isn't fetched", after.asked);
    ok(/fresh\.jpg/.test(after.img), 'the fresh address replaces it', after.img);
    ok(after.thumb, 'and the picture is kept');
  }
  ok(!errs.length, 'no page errors', errs);

  await b.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
