/* Browser test: the Grab button (app/js/grabbutton.js) and Paste links.
     cd app && bash build-preview.sh && cd .. && xvfb-run node app/tests/browser/v4-grabbutton.browser.js /tmp
   1. A stand-in Facebook Saved page that loads more as you scroll, drops rows
      that scrolled away, and enforces Trusted Types like facebook.com. The
      bookmark's code runs there; it must find every link, show the box,
      copy and download.
   2. Those links pasted into Swipe → Import → Your saves. */
let pw; try { pw = require('playwright-core'); } catch (e) { try { pw = require('playwright'); } catch (e2) { pw = require('/opt/npm-tools/node_modules/playwright'); } }
const path = require('path'), fs = require('fs');
const GB = require('../../js/grabbutton.js');

const N = 60;
const page = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="require-trusted-types-for 'script'"></head><body style="margin:0">
<nav role="navigation" style="position:fixed;left:0;top:0;width:200px"><a href="/saved/?list_id=1">Food</a><a href="/reel/999999999/">menu reel</a></nav>
<div role="main" style="margin-left:220px"><div id="list"></div><div style="height:200px"></div></div>
<script>
  let shown = 0;
  function more(){
    const list = document.getElementById('list');
    for (let k = 0; k < 8 && shown < ${N}; k++, shown++) {
      const d = document.createElement('div'); d.style.height = '240px';
      const href = shown % 2 ? '/reel/' + (2633065470500000 + shown) + '/?s=saved&mibextid=x' : '/watch/?v=' + (100000000 + shown) + '&ref=saved';
      const t = document.createElement('a'); t.href = href;
      const im = document.createElement('img'); im.src = 'https://scontent.xx.fbcdn.net/v/thumb' + shown + '.jpg?oh=1'; im.width = 180; im.height = 180; t.appendChild(im);
      const dur = document.createElement('div'); dur.textContent = '00:5' + (shown % 10); t.appendChild(dur);
      const body = document.createElement('div');
      const ti = document.createElement('a'); ti.href = href; ti.textContent = 'Grow an insane amount of mushrooms #' + shown; ti.style.display = 'block';
      const kind = document.createElement('div'); kind.textContent = 'Reels • Creator ' + shown;
      const from = document.createElement('div'); from.append('Saved from ');
      const p = document.createElement('a'); p.href = '/someone' + shown; p.textContent = 'Creator ' + shown + "'s post"; from.appendChild(p);
      const add = document.createElement('div'); add.setAttribute('role', 'button'); add.textContent = 'Add to Collection';
      body.append(ti, kind, from, add);
      d.append(t, body); list.appendChild(d);
    }
    while (list.children.length > 20) { list.firstElementChild.remove(); window.scrollBy(0, -240); }
  }
  more(); more();
  addEventListener('scroll', () => { if (innerHeight + scrollY > document.documentElement.scrollHeight - 400) setTimeout(more, 200); });
</script></body></html>`;

(async () => {
  const out = process.argv[2] || '/tmp';
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', headless: false, args: ['--no-sandbox'] });
  let fails = 0;
  const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); if (!c) fails++; };
  const ctx = await b.newContext({ viewport: { width: 1200, height: 800 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.route(/^https?:\/\//, r => /facebook\.com\/saved/.test(r.request().url()) ? r.fulfill({ contentType: 'text/html', body: page }) : r.fulfill({ status: 404, body: '' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('https://www.facebook.com/saved/');

  console.log('\nThe bookmark on a Saved page');
  ok(GB.href.startsWith('javascript:') && GB.href.length < 20000, 'a bookmark-sized javascript: link', GB.href.length);
  await p.evaluate(GB.src);
  await p.waitForTimeout(1500);
  ok(await p.isVisible('#__cs4grab'), 'the box opens in the corner');
  ok(/Copy \d+ so far/.test(await p.textContent('#__cs4grab')), 'Copy works while it is still going');
  await p.waitForSelector('#__cs4grab >> text=Done', { timeout: 120000 });
  const head = await p.textContent('#__cs4grab');
  ok(new RegExp(`Done — ${N} links`).test(head), `every link found (${N}) though the page drops rows`, head.slice(0, 40));
  await p.screenshot({ path: path.join(out, 'grab-done.png') });

  await p.click('#__cs4grab >> text=Copy links');
  await p.waitForTimeout(400);
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  const data = JSON.parse(clip);
  const lines = data.items.map(x => x.url);
  ok(data.cs4grab === 1 && lines.length === N, 'Copy links puts them all on the clipboard', lines.length);
  ok(lines.every(l => !/[?&](s|ref|mibextid)=/.test(l)) && lines.some(l => /\?v=\d/.test(l)), 'tracking bits trimmed, ?v= kept', lines.slice(0, 2));
  ok(!lines.some(l => /999999999|list_id|someone/.test(l)), 'no menu, collection or profile links');
  const one = data.items.find(x => /2633065470500007/.test(x.url)) || {};
  ok(one.title === 'Grow an insane amount of mushrooms #7' && one.author === 'Creator 7' && /thumb7\.jpg/.test(one.image || ''), 'title, creator and picture from the card', one);
  ok(data.items.every(x => x.title && x.author && x.image), 'every card has them', data.items.filter(x => !(x.title && x.author && x.image)).slice(0, 2));

  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#__cs4grab >> text=Download file')]);
  ok(dl.suggestedFilename() === 'facebook-saved.json', 'Download file', dl.suggestedFilename());
  const file = path.join(out, dl.suggestedFilename()); await dl.saveAs(file);
  ok(JSON.parse(fs.readFileSync(file, 'utf8')).items.length === N, 'the file has every link');
  ok(!errs.length, 'no page errors (Trusted Types page)', errs);

  console.log('\nClick again while running = Stop');
  await p.click('#__cs4grab >> text=Close');
  await p.evaluate(() => scrollTo(0, 0));
  await p.evaluate(GB.src); await p.waitForTimeout(2500);
  await p.evaluate(GB.src); await p.waitForTimeout(1600);
  ok(/Stopped — \d+ links/.test(await p.textContent('#__cs4grab')), 'Stopped, keeps what it found', (await p.textContent('#__cs4grab')).slice(0, 30));

  console.log('\nPaste into Creator Studio');
  const q = await ctx.newPage();
  await q.route(/^https?:\/\//, r => r.abort());
  await q.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html')); await q.waitForTimeout(1500);
  await q.evaluate(async () => {
    await Store.put('swipes', { id: 'sw_old', url: 'https://www.facebook.com/watch/?v=100000000', title: 'Untitled swipe', source: 'facebook', createdAt: 1, folders: [] });
    Screens.push('swipe-file');
  });
  await q.waitForTimeout(700);
  await q.click('[data-a="import"]'); await q.waitForTimeout(400);
  await q.click('[data-imp="saves"]'); await q.waitForTimeout(500);
  ok(await q.isVisible('#si-paste'), 'Paste links box');
  await q.fill('#si-paste', clip); await q.waitForTimeout(900);
  const sum = (await q.textContent('#si-sum')).replace(/\s+/g, ' ');
  ok(new RegExp(`${N - 1} new saves`).test(sum) && /1 already/.test(sum), `${N - 1} new, 1 already had`, sum.trim());
  ok(/fill in 1/.test(await q.textContent('[data-go]')), 'the blank one already here will be filled in', await q.textContent('[data-go]'));
  await q.click('[data-go]'); await q.waitForTimeout(2500);
  const st = await q.evaluate(async () => { const v = (await Store.all('swipes')).values;
    const r = v.find(s => /2633065470500007/.test(s.url)) || {}; const old = v.find(s => s.id === 'sw_old');
    return { n: v.filter(s => s.inbox).length, r: [r.title, r.author, r.imageUrl], old: [old.title, old.imageUrl] }; });
  ok(st.n === N - 1, 'added to the Inbox', st.n);
  ok(st.r[0] === 'Grow an insane amount of mushrooms #7' && st.r[1] === 'Creator 7' && /thumb7/.test(st.r[2]), 'come in with title, creator, picture', st.r);
  ok(st.old[0] === 'Grow an insane amount of mushrooms #0' && /thumb0/.test(st.old[1]), 'blank one filled in', st.old);

  console.log('\nThe same copy in Add links');
  await q.evaluate(async () => { for (const s of (await Store.all('swipes')).values) await Store.del('swipes', s.id);
    await Store.put('swipes', { id: 'sw_blank', url: 'https://www.facebook.com/reel/2633065470500001/', title: 'Untitled swipe', source: 'facebook', createdAt: 1, inbox: true }); });
  await q.evaluate(() => Screens.push('swipe-file')); await q.waitForTimeout(700);
  await q.locator('[data-a="paste"]').last().click(); await q.waitForTimeout(400);
  await q.fill('#sw-urls', clip); await q.waitForTimeout(400);
  ok(new RegExp(`${N}`).test(await q.textContent('[data-go]')), 'counts the links, not picture addresses', await q.textContent('[data-go]'));
  await q.click('[data-go]'); await q.waitForTimeout(2000);
  const st2 = await q.evaluate(async () => { const v = (await Store.all('swipes')).values;
    return { n: v.length, titled: v.filter(s => /mushrooms/.test(s.title)).length, blank: (v.find(s => s.id === 'sw_blank') || {}).title }; });
  ok(st2.n === N && st2.titled === N && st2.blank === 'Grow an insane amount of mushrooms #1', 'all titled, blank one filled', st2);

  console.log('\nThe drag page');
  const g = await ctx.newPage();
  await g.goto('file://' + path.resolve(__dirname, '../../grab.html'));
  ok((await g.getAttribute('#grab', 'href')).startsWith('javascript:'), 'grab.html button is the bookmark');
  await g.screenshot({ path: path.join(out, 'grab-page.png') });

  await b.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
