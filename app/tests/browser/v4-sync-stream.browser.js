/* A phone's first sync with a server full of the laptop's frames (Kris, 13 Dec
   2026: the app closed right after opening, again and again). Sync Hub sends
   200 changes a page whatever their size, so pages are read as a stream and
   applied one change at a time (jsonstream.js). And if the app ever closes in
   the middle of a sync, the next start doesn't sync by itself.

     node app/tests/browser/v4-sync-stream.browser.js */
const path = require('path'), fs = require('fs'), http = require('http');
let pw; try { pw = require('playwright'); } catch(e){ pw = require('/opt/npm-tools/node_modules/playwright'); }
let pass = 0, fail = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); c ? pass++ : fail++; };
const post = (url, body, token) => new Promise((res, rej) => {
  const u = new URL(url); const data = JSON.stringify(body);
  const r = http.request({ hostname:u.hostname, port:u.port, path:u.pathname, method:'POST', headers:{ 'Content-Type':'application/json', 'Authorization':'Bearer ' + token, 'Content-Length':Buffer.byteLength(data) } },
    x => { let s = ''; x.on('data', d => s += d); x.on('end', () => res(JSON.parse(s))); });
  r.on('error', rej); r.end(data);
});

(async () => {
  const hub = await require('../helpers/mini-synchub').start({ token:'tok' });
  const APP = 'creator-studio-4';
  /* the laptop's side: 320 frames of ~300 KB, then the swipe file and its folders */
  const b64 = Buffer.alloc(300 * 1024, 7).toString('base64');
  const frames = [];
  for(let i = 0; i < 320; i++) frames.push({ store:'task-frames', id:JSON.stringify('db:li_' + i), updatedAt:1000 + i, deviceId:'laptop', deleted:false,
    data:{ uid:'db:li_' + i, kind:'gif', name:'f' + i + '.gif', mime:'image/gif', bytes:300 * 1024, keptAt:Date.now(), blob:{ __blob:'image/gif', b64 } } });
  for(let i = 0; i < frames.length; i += 40) await post(`${hub.url}/sync/${APP}`, { changes: frames.slice(i, i + 40) }, 'tok');
  const swipes = [];
  for(let i = 0; i < 60; i++) swipes.push({ store:'swipes', id:JSON.stringify('sw' + i), updatedAt:5000 + i, deviceId:'laptop', deleted:false,
    data:{ id:'sw' + i, title:'Stretch "' + i + '" {lower back}', url:'https://www.instagram.com/reel/A' + i + 'bcdefgh/', folders: i % 2 ? ['fd_mob'] : ['fd_str'] } });
  swipes.push({ store:'settings', id:JSON.stringify('swipe-folders'), updatedAt:6000, deviceId:'laptop', deleted:false,
    data:[{ id:'fd_fit', name:'Fitness', emoji:'💪' }, { id:'fd_str', name:'Strength', parent:'fd_fit' }, { id:'fd_mob', name:'Mobility', parent:'fd_fit' }] });
  await post(`${hub.url}/sync/${APP}`, { changes: swipes }, 'tok');

  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args:['--no-sandbox'] });
  const ctx = await b.newContext({ viewport:{ width:390, height:844 } });
  await ctx.route(u => !u.href.startsWith(hub.url) && /^https?:/.test(u.href), r => r.abort());
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html'));
  await p.waitForFunction(() => window.Sync && window.JsonStream, null, { timeout:15000 }); await p.waitForTimeout(800);

  const r = await p.evaluate(async url => {
    let pieces = 0, pages = 0, most = 0;
    const orig = JsonStream.page;
    JsonStream.page = cb => { pages++; const pg = orig(cb); const push = pg.push; pg.push = t => { pieces++; most = Math.max(most, t.length); return push(t); }; return pg; };
    const t0 = Date.now();
    let res;
    try { res = await Sync.connect(url, 'tok', 'upload'); } catch(e){ res = { error:e.message }; }
    const s = await Sync.syncNow();
    return { res, s, pages, pieces, most, ms: Date.now() - t0 };
  }, hub.url);
  ok(r.res && !r.res.error, 'a fresh phone connects', r.res && r.res.error);
  ok(r.pages >= 2, 'the server\'s pages are read as a stream', { pages:r.pages, pieces:r.pieces });
  ok(r.pieces > r.pages * 3 && r.most < 4 * 1024 * 1024, 'a piece at a time, never a whole page', { pieces:r.pieces, biggestPiece:r.most });

  const got = await p.evaluate(async () => {
    const n = (await Store.keys('task-frames')).length;
    const f = await Store.get('task-frames', 'db:li_7');
    const sw = await Store.get('swipes', 'sw3');
    const folders = await Store.get('settings', 'swipe-folders');
    return { n, blob: f && f.blob instanceof Blob, size: f && f.blob && f.blob.size, swipes:(await Store.keys('swipes')).length,
             title: sw && sw.title, folders: sw && sw.folders, tree: Array.isArray(folders) ? folders.map(x => x.name + (x.parent ? '<' + x.parent : '')) : null };
  });
  ok(got.n === 320 && got.blob && got.size === 300 * 1024, 'every frame arrives with its file', { n:got.n, size:got.size });
  ok(got.swipes === 60 && got.title === 'Stretch "3" {lower back}' && JSON.stringify(got.folders) === '["fd_mob"]', 'the swipe file arrives, folders and all', got);
  ok(JSON.stringify(got.tree) === '["Fitness","Strength<fd_fit","Mobility<fd_fit"]', 'and the folder tree', got.tree);

  /* the app closed during a sync: the next start doesn't sync by itself */
  await p.evaluate(() => localStorage.setItem('cs4-sync-busy', String(Date.now())));
  await p.reload(); await p.waitForFunction(() => window.Sync, null, { timeout:15000 }); await p.waitForTimeout(3600);
  const held = await p.evaluate(async () => ({ held: Sync.heldBack(), auto: await Sync.syncNow(), toast: (document.querySelector('.toast') || {}).textContent || '' }));
  ok(held.held && held.auto && held.auto.held, 'after closing mid-sync, the next start holds sync back', held.auto);
  ok(/Sync is paused/.test(held.toast), '…and says so', held.toast);
  const manual = await p.evaluate(async () => { const r = await Sync.syncNow({ manual:true }); return { ok:r.ok, held:Sync.heldBack(), busy:localStorage.getItem('cs4-sync-busy') }; });
  ok(manual.ok && !manual.held && manual.busy === null, 'Sync now runs it, and a finished sync lets it run by itself again', manual);

  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close(); await hub.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
