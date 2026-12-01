/* Browser test: Swipe → Import → "Pull my saves" (the laptop/Mint app).
     cd app && bash build-preview.sh && cd .. && xvfb-run node app/tests/browser/v4-swipe-pull.browser.js /tmp
   window.CS3Lib stands in for the desktop app's bridge (electron/preload.js):
   pullSaves answers like electron/grab-browser.js savedLinks does. */
let pw; try { pw = require('playwright-core'); } catch (e) { try { pw = require('playwright'); } catch (e2) { pw = require('/opt/npm-tools/node_modules/playwright'); } }
const path = require('path');

(async () => {
  const out = process.argv[2] || '/tmp';
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', headless: false,
    args: ['--disable-component-update', '--no-sandbox'] });
  let fails = 0;
  const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); if (!c) fails++; };
  const p = await b.newPage({ viewport: { width: 1100, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.addInitScript(() => {
    const subs = new Set();
    window.__calls = [];
    window.CS3Lib = {
      onSaves: cb => { subs.add(cb); return () => subs.delete(cb); },
      stopSaves: async () => true,
      pullSaves: async o => {
        window.__calls.push(o);
        subs.forEach(cb => cb('  12 found so far…'));
        await new Promise(r => setTimeout(r, 300));
        if (o.site === 'facebook') return { ok: true, site: 'facebook', links: [
          { url: 'https://www.facebook.com/watch/?v=1010101&ref=saved' }, { url: 'https://www.facebook.com/reel/2020202/?s=1' },
          { url: 'https://www.facebook.com/page/videos/clip/3030303/' }, { url: 'https://www.facebook.com/watch/?v=1010101' } ] };
        if (o.site === 'tiktok' && !o.handle) return { ok: false, needHandle: true, why: "Couldn't tell which TikTok account is yours — type your @name and try again" };
        if (o.site === 'tiktok') return { ok: true, site: 'tiktok', links: [
          { url: 'https://www.tiktok.com/@a/video/7300000000000000001' }, { url: 'https://www.tiktok.com/@b/video/7300000000000000002' } ] };
        return { ok: true, site: o.site, links: [] };
      }
    };
  });
  await p.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html')); await p.waitForTimeout(1500);
  await p.evaluate(async () => {
    await Store.put('swipes', { id: 'sw_old', url: 'https://www.facebook.com/watch/?v=3030303', title: 'had it', source: 'facebook', createdAt: 1, folders: [] });
    Screens.push('swipe-file');
  });
  await p.waitForTimeout(800);

  await p.click('[data-a="import"]'); await p.waitForTimeout(400);
  await p.click('[data-imp="saves"]'); await p.waitForTimeout(500);
  ok(await p.$('[data-pull="facebook"]') && await p.$('[data-pull="instagram"]') && await p.$('[data-pull="tiktok"]'), 'desktop: three Pull buttons');

  await p.click('[data-pull="facebook"]'); await p.waitForTimeout(900);
  let sum = (await p.textContent('#si-sum')).replace(/\s+/g, ' ');
  ok(/2 new saves/.test(sum) && /1 already/.test(sum), 'duplicate link merged, one already in the swipe file', sum.trim());
  ok(/3 video links from Facebook/.test(await p.textContent('#si-pline')), 'says how many it pulled', await p.textContent('#si-pline'));

  await p.click('[data-pull="tiktok"]'); await p.waitForTimeout(900);
  ok(await p.isVisible('#si-h'), 'TikTok without an @name: asks for it');
  await p.fill('#si-h', '@krisc');
  await p.click('[data-pull="tiktok"]'); await p.waitForTimeout(900);
  const calls = await p.evaluate(() => window.__calls);
  ok(calls[calls.length - 1].handle === '@krisc', 'passes the typed @name', calls[calls.length - 1]);
  sum = (await p.textContent('#si-sum')).replace(/\s+/g, ' ');
  ok(/4 new saves/.test(sum) && /2 Facebook/.test(sum) && /2 TikTok/.test(sum), 'both pulls add up', sum.trim());
  ok(!(await p.isVisible('[data-pullstop]')), 'Stop hidden when nothing is running');
  await p.screenshot({ path: path.join(out, 'si-pull.png') });

  await p.click('[data-go]'); await p.waitForTimeout(1500);
  const st = await p.evaluate(async () => { const { values } = await Store.all('swipes');
    return { n: values.length, inbox: values.filter(s => s.inbox).length, src: values.filter(s => s.inbox).map(s => s.source).sort() }; });
  ok(st.n === 5 && st.inbox === 4, '4 new swipes in the Inbox', st);
  ok(!errs.length, 'no page errors', errs);

  /* the phone: no bridge, no buttons, a pointer to the laptop */
  const q = await b.newPage({ viewport: { width: 390, height: 844 } });
  await q.route(/^https?:\/\//, r => r.abort());
  await q.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html')); await q.waitForTimeout(1500);
  await q.evaluate(() => Screens.push('swipe-file')); await q.waitForTimeout(600);
  await q.click('[data-a="import"]'); await q.waitForTimeout(400);
  await q.click('[data-imp="saves"]'); await q.waitForTimeout(500);
  ok(!(await q.$('[data-pull]')) && /Pull my saves/.test(await q.textContent('.sheet, body')), 'phone: no Pull buttons, points to the laptop app');

  await b.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
