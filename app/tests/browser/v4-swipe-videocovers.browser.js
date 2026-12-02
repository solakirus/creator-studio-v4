/* Browser test: swipe covers made from the video (swipecovers.js) and the
   3-second preview on the cards.
     cd app && bash build-preview.sh && cd .. && xvfb-run node app/tests/browser/v4-swipe-videocovers.browser.js /tmp
   CS3Lib.coverGrab stands in for the laptop app's grabber (electron
   grabCover): it hands back a real JPEG and a real 3-second mp4 made here with
   ffmpeg, fails for one link and is a photo post for another. */
let pw; try { pw = require('playwright-core'); } catch (e) { try { pw = require('playwright'); } catch (e2) { pw = require('/opt/npm-tools/node_modules/playwright'); } }
const path = require('path'), fs = require('fs'), os = require('os'), cp = require('child_process');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-'));
cp.execSync(`ffmpeg -loglevel error -y -f lavfi -i testsrc=size=360x640:rate=24 -t 3 -c:v libx264 -pix_fmt yuv420p -movflags +faststart "${work}/p.mp4"`);
cp.execSync(`ffmpeg -loglevel error -y -f lavfi -i testsrc=size=540x960 -frames:v 1 -q:v 4 "${work}/s.jpg"`);
const MP4 = fs.readFileSync(`${work}/p.mp4`).toString('base64'), JPG = fs.readFileSync(`${work}/s.jpg`).toString('base64');

async function setup(b, opts, init){
  const ctx = await b.newContext(opts);
  const p = await ctx.newPage();
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.addInitScript(([MP4, JPG, init]) => {
    window.__noCoverAuto = true;
    if (!init) return;
    const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    window.__grabs = [];
    window.CS3Lib = { coverGrab: async o => {
      __grabs.push(o.url);
      await new Promise(r => setTimeout(r, 50));
      if (/BROKEN/.test(o.url)) return { ok: false, why: 'HTTP Error 404' };
      if (/\/p\//.test(o.url)) return { ok: true, still: bytes(JPG), photo: true };
      return { ok: true, still: bytes(JPG), preview: bytes(MP4) };
    } };
  }, [MP4, JPG, init]);
  await p.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html')); await p.waitForTimeout(1500);
  return p;
}

(async () => {
  const out = process.argv[2] || '/tmp';
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', headless: false, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  let fails = 0;
  const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); if (!c) fails++; };

  console.log('\nThe laptop app makes them');
  const p = await setup(b, { viewport: { width: 1100, height: 900 } }, true);
  await p.evaluate(async () => {
    const put = (id, url, at, extra) => Store.put('swipes', { id, url, title: id, source: /instagram/.test(url) ? 'instagram' : 'facebook', createdAt: at, inbox: true, ...(extra || {}) });
    await put('v_fb', 'https://www.facebook.com/reel/1111111111111/', 5);
    await put('v_ig', 'https://www.instagram.com/reel/DfAAAAAAAA1/', 4);
    await put('v_photo', 'https://www.instagram.com/p/DfPHOTOPHOTO/', 3);
    await put('v_bad', 'https://www.facebook.com/reel/BROKEN22222/', 2);
    await put('v_web', 'https://example.com/article', 1);
    await put('v_done', 'https://www.facebook.com/reel/3333333333333/', 6);
    await Store.put('swipe-thumb', new Blob([new Uint8Array(3000)], { type: 'image/jpeg' }), 'v_done');
    await Store.put('swipe-preview', new Blob([new Uint8Array(3000)], { type: 'video/mp4' }), 'v_done');
    Screens.push('swipe-file');
  });
  await p.waitForTimeout(800);
  const todo = await p.evaluate(async () => SwipeCovers.todo());
  ok(JSON.stringify(todo.slice().sort()) === JSON.stringify(['v_bad', 'v_fb', 'v_ig', 'v_photo']), "the video posts without a cover (not a web page, not one that has both)", todo);
  const bgBefore = await p.evaluate(() => getComputedStyle(document.querySelector('.swipecard[data-open="v_fb"] .thumb')).backgroundImage.slice(0, 30));
  await p.evaluate(async () => { await SwipeCovers.run(); });
  await p.waitForTimeout(500);
  const st = await p.evaluate(async () => {
    const g = async id => ({ thumb: !!(await Store.get('swipe-thumb', id)), prev: !!(await Store.get('swipe-preview', id)), cover: (await Store.get('swipes', id)).cover });
    return { fb: await g('v_fb'), ig: await g('v_ig'), photo: await g('v_photo'), bad: await g('v_bad'), grabs: __grabs, status: SwipeCovers.status() };
  });
  ok(st.fb.thumb && st.fb.prev && st.fb.cover.from === 'video', 'Facebook reel: still and preview', st.fb);
  ok(st.ig.thumb && st.ig.prev, 'Instagram reel: still and preview', st.ig);
  ok(st.photo.thumb && !st.photo.prev && st.photo.cover.photo, 'photo post: its picture, no preview', st.photo);
  ok(!st.bad.thumb && st.bad.cover.tries === 1 && /404/.test(st.bad.cover.why), "a failed one is marked, not lost", st.bad.cover);
  ok(!st.fb.cover.by && !st.fb.cover.claimedAt, 'claim released when done', st.fb.cover);
  const bgAfter = await p.evaluate(() => getComputedStyle(document.querySelector('.swipecard[data-open="v_fb"] .thumb')).backgroundImage.slice(0, 30));
  ok(/^url\("blob:/.test(bgAfter) && bgAfter !== bgBefore, 'the card shows its new still right away', [bgBefore, bgAfter]);

  console.log('\nNot again');
  await p.evaluate(async () => { __grabs.length = 0; await SwipeCovers.run(); });
  ok((await p.evaluate(() => __grabs)).length === 0, "nothing fetched twice; the failed one waits before trying again", await p.evaluate(() => __grabs));
  const later = await p.evaluate(async () => {
    const s = await Store.get('swipes', 'v_bad'); s.cover.failedAt = Date.now() - 7 * 3600e3; await Store.put('swipes', s);
    const a = (await SwipeCovers.todo()).includes('v_bad');
    s.cover.tries = 3; await Store.put('swipes', s);
    const c = (await SwipeCovers.todo()).includes('v_bad');
    return { retried: a, givenUp: !c };
  });
  ok(later.retried && later.givenUp, 'tried again hours later; left alone after 3 tries', later);
  const claimed = await p.evaluate(async () => {
    const s = await Store.get('swipes', 'v_bad'); s.cover = { by: 'otherlaptop', claimedAt: Date.now() }; await Store.put('swipes', s);
    return (await SwipeCovers.todo()).includes('v_bad');
  });
  ok(!claimed, "one another desktop is busy with is skipped");

  console.log('\nThe preview on the card (mouse)');
  await p.evaluate(async () => { Screens.pop && Screens.pop(); Screens.push('swipe-file'); }); await p.waitForTimeout(900);
  const card = p.locator('.swipecard[data-open="v_fb"]').last();
  await card.hover(); await p.waitForTimeout(700);
  const playing = await p.evaluate(() => { const v = [...document.querySelectorAll('.swipecard[data-open="v_fb"] video.sw-prev')].pop(); return v ? { loop: v.loop, muted: v.muted, t: v.currentTime, paused: v.paused } : null; });
  ok(playing && playing.loop && playing.muted && !playing.paused, 'plays (muted, looping) while the mouse is over it', playing);
  await p.screenshot({ path: path.join(out, 'vc-hover.png') });
  await p.mouse.move(5, 5); await p.waitForTimeout(300);
  ok(!(await p.evaluate(() => !!document.querySelector('.swipecard[data-open="v_fb"] video.sw-prev'))), 'stops and goes back to the still when it leaves');

  console.log('\nOn the swipe itself');
  await p.evaluate(() => Screens.push('swipe', { id: 'v_fb' })); await p.waitForTimeout(900);
  const det = await p.evaluate(() => { const v = document.querySelector('[data-detail-thumb] video.sw-prev'); return v ? { loop: v.loop, paused: v.paused } : null; });
  ok(det && det.loop && !det.paused, 'loops over the still at the top', det);
  ok(!p.errs.length, 'no page errors', p.errs);

  console.log('\nThe phone');
  const q = await setup(b, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, false);
  await q.evaluate(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    for (let i = 0; i < 6; i++) {
      await Store.put('swipes', { id: 'm' + i, url: `https://www.facebook.com/reel/77777777777${i}/`, title: 'Phone ' + i, source: 'facebook', createdAt: 10 - i, inbox: true });
      await Store.put('swipe-thumb', new Blob([new Uint8Array(3000)], { type: 'image/jpeg' }), 'm' + i);
    }
    await Store.put('swipe-preview', new Blob([bytes], { type: 'video/mp4' }), 'm0');
    Screens.push('swipe-file');
  }, MP4);
  await q.waitForTimeout(800);
  await q.evaluate(() => document.querySelector('.swipecard[data-open="m0"]').scrollIntoView({ block: 'center' }));
  await q.waitForTimeout(800);
  const ph = await q.evaluate(() => { const v = document.querySelector('.swipecard[data-open="m0"] video.sw-prev'); return v ? { loop: v.loop, paused: v.paused } : null; });
  ok(ph && !ph.loop && !ph.paused, 'plays once as the card comes into view', ph);
  await q.waitForTimeout(3600);
  ok(!(await q.evaluate(() => !!document.querySelector('.swipecard[data-open="m0"] video.sw-prev'))), 'then rests on the still');
  ok(!(await q.evaluate(() => !!document.querySelector('.swipecard[data-open="m1"] video.sw-prev'))), 'cards without a preview stay still');
  ok(!(await q.evaluate(() => typeof SwipeCovers !== 'undefined' && SwipeCovers.status().running)), "the phone doesn't try to make covers (no grabber)");
  ok(!q.errs.length, 'no page errors', q.errs);

  await b.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
