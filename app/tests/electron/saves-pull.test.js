/* Pull my saves (electron/grab-browser.js savedLinks) against stand-in
   Facebook Saved, Instagram Saved and TikTok Favorites pages.

   Electron's window is replaced by a Playwright page (same calls the code
   makes: loadURL, executeJavaScript, show/hide, destroy), and the three sites
   are served from here. Each saves list loads more as you scroll and drops
   rows that scrolled away, like the real ones, so a link is only kept if it
   was picked up on the way down.

   node app/tests/electron/saves-pull.test.js */
const Module = require('module');
const path = require('path');
let pw; try { pw = require('playwright-core'); } catch (e) { try { pw = require('playwright'); } catch (e2) { pw = require('/opt/npm-tools/node_modules/playwright'); } }

let ctx = null;
const cookies = [{ name: 'sessionid', value: '1' }, { name: 'c_user', value: '1' }];
const ses = { getUserAgent: () => 'Mozilla/5.0 Chrome/130 Electron/37', setUserAgent() {}, cookies: { get: async () => cookies } };
class BrowserWindow {
  constructor() { this.ready = ctx.newPage(); this.webContents = { session: ses, executeJavaScript: async code => (await this.ready).evaluate(code), getTitle: () => '' }; }
  async loadURL(u) { const p = await this.ready; await p.goto(u, { waitUntil: 'load' }); }
  show() { this.shown = true; } hide() {} focus() {} setTitle() {} on() {} removeListener() {}
  destroy() { this.ready.then(p => p.close()).catch(() => {}); }
}
const fakeElectron = { BrowserWindow, app: { isReady: () => true }, session: { fromPartition: () => ses } };
const load = Module._load;
Module._load = function (req, ...rest) { return req === 'electron' ? fakeElectron : load.call(this, req, ...rest); };
const Browser = require(path.join(__dirname, '../../../electron/grab-browser.js'));
const SwipeImport = require(path.join(__dirname, '../../js/swipeimport.js'));

/* an infinite list: `n` items, 8 more each time you near the bottom, only the last 24 kept in the page */
const feed = (rowsJs, n, extra) => `<!doctype html><html><body style="margin:0">${extra || ''}
<div id="list"></div><div id="pad" style="height:200px"></div>
<script>
  const N = ${n}; let shown = 0;
  const row = ${rowsJs};
  function more(){
    const list = document.getElementById('list');
    for (let k = 0; k < 8 && shown < N; k++, shown++) {
      const d = document.createElement('div'); d.style.height = '220px'; d.innerHTML = row(shown); list.appendChild(d);
    }
    while (list.children.length > 24) { const top = list.firstElementChild; window.scrollBy(0, -220); top.remove(); document.getElementById('pad').style.height = (parseInt(document.getElementById('pad').style.height) + 0) + 'px'; }
  }
  more(); more();
  addEventListener('scroll', () => { if (innerHeight + scrollY > document.documentElement.scrollHeight - 400) setTimeout(more, 150); });
</script></body></html>`;

const FB_N = 70, IG_N = 45, TT_N = 40;
const pages = {
  'https://www.facebook.com/': '<html><body>Home</body></html>',
  'https://www.facebook.com/saved/': feed(`i => {
    const kinds = [
      i => '<a href="https://www.facebook.com/watch/?v=10' + (100000 + i) + '&ref=saved">Saved video ' + i + '</a>',
      i => '<a href="/reel/20' + (100000 + i) + '/?s=saved">Reel ' + i + '</a>',
      i => '<a href="https://www.facebook.com/somepage/videos/cool-clip/30' + (100000 + i) + '/">Page video ' + i + '</a>'];
    return kinds[i % 3](i) + ' <a href="https://www.facebook.com/joe.smith' + i + '">Joe Smith</a>';
  }`, FB_N, '<nav role="navigation"><a href="/saved/?list_id=123">Recipes</a><a href="/watch/?v=999999999">Watch nav</a></nav>'),
  'https://www.instagram.com/': '<html><body><nav><a href="/krisc/">Profile</a><a href="/reels/">Reels</a></nav></body></html>',
  'https://www.instagram.com/krisc/saved/all-posts/': feed(`i => '<a href="/' + (i % 2 ? 'reel' : 'p') + '/Cx' + String(i).padStart(6, '0') + 'ab/"><img alt="post ' + i + '" src="data:,"></a>'`, IG_N,
    '<nav><a href="/reel/NAVREEL123/">Reels</a></nav>'),
  'https://www.tiktok.com/': `<html><body><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"__DEFAULT_SCOPE__":{"webapp.app-context":{"user":{"uniqueId":"krisc"}}}}</script></body></html>`,
  'https://www.tiktok.com/@krisc': feed(`i => window.__fav
      ? '<a href="https://www.tiktok.com/@maker' + i + '/video/7' + (300000000000 + i) + '">fav ' + i + '</a>'
      : '<a href="https://www.tiktok.com/@krisc/video/6' + (100000000000 + i) + '">mine ' + i + '</a>'`, TT_N,
    `<div role="tablist"><p data-e2e="videos-tab">Videos</p><p data-e2e="favorites-tab" onclick="window.__fav=1;document.getElementById('list').innerHTML='';shown=0;more();more();scrollTo(0,0)">Favorites</p></div>`)
};

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const job = () => { const j = { stopped: false, lines: [], emit: l => j.lines.push(l), stop() { j.stopped = true; } }; return j; };

(async () => {
  const browser = await pw.chromium.launch();
  ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.route('**/*', r => {
    const u = r.request().url().replace(/#.*/, '');
    const body = pages[u] || pages[u.replace(/\?.*$/, '')];
    return body ? r.fulfill({ contentType: 'text/html', body }) : r.fulfill({ status: 404, body: '' });
  });

  console.log('Facebook Saved');
  let r = await Browser.savedLinks(job(), 'facebook');
  ok(r.ok, 'pull finishes');
  let c = SwipeImport.merge(r.links.map(l => SwipeImport.classify(l.url)).filter(Boolean).map(x => ({ ...x, collection: '' })));
  ok(c.length === FB_N, `every saved video found (${c.length}/${FB_N}) though the page drops rows`);
  ok(c.every(x => x.platform === 'facebook'), 'all are Facebook videos');
  ok(!r.links.some(l => /joe\.smith|list_id|999999999/.test(l.url)), 'no profiles, collection links or menu links');

  console.log('Instagram Saved');
  r = await Browser.savedLinks(job(), 'instagram');
  ok(r.ok, 'finds your @name and pulls');
  c = r.links.map(l => SwipeImport.classify(l.url)).filter(Boolean);
  ok(c.length === IG_N, `every saved post/reel found (${c.length}/${IG_N})`);
  ok(!r.links.some(l => /NAVREEL/.test(l.url)), 'menu reel left out');

  console.log('TikTok Favorites');
  const j = job();
  r = await Browser.savedLinks(j, 'tiktok');
  ok(r.ok, 'finds @krisc and opens the Favorites tab');
  c = r.links.map(l => SwipeImport.classify(l.url)).filter(Boolean);
  ok(c.length === TT_N, `every favorite found (${c.length}/${TT_N})`);
  ok(!r.links.some(l => /@krisc\/video/.test(l.url)), "your own videos aren't included");
  ok(j.lines.some(l => /@krisc/.test(l)), 'says which account it read');

  console.log('Stop');
  const s = job();
  setTimeout(() => s.stop(), 6000);
  r = await Browser.savedLinks(s, 'facebook');
  ok(r.ok && r.stopped && r.links.length > 0 && r.links.length < FB_N, `Stop keeps what was found (${r.links.length})`);

  console.log('No @name to be found');
  pages['https://www.tiktok.com/'] = '<html><body>signed in, nothing else</body></html>';
  r = await Browser.savedLinks(job(), 'tiktok');
  ok(!r.ok && r.needHandle, 'asks for your @name');
  r = await Browser.savedLinks(job(), 'tiktok', { handle: '@krisc' });
  ok(r.ok && r.links.length === TT_N, 'works with the @name typed in');

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
