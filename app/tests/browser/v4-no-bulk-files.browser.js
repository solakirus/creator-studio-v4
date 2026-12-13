/* The phone closed opening episodes and sequences (Kris, 13 Dec 2026), after
   Sync brought every kept frame and reference clip over. Reading a store of
   files all at once (getAll) is what stopped the Swipe File before. So:
   opening an episode, its sequence, Shoot mode, and the frame tidy-up a save
   starts must never read task-frames, ref-clips or swipe-thumb whole — and
   the frames must still draw.

     cd app && bash build-preview.sh
     node app/tests/browser/v4-no-bulk-files.browser.js [outDir] */
const path = require('path'), fs = require('fs');
let pw; try { pw = require('playwright'); } catch(e){ pw = require('/opt/npm-tools/node_modules/playwright'); }
const out = path.resolve(process.argv[2] || '/tmp');
let fails = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); if(!c) fails++; };
const FILES = ['task-frames', 'ref-clips', 'swipe-thumb', 'swipe-preview', 'lib-blob'];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.route(/^https?:\/\//, r => r.abort());
  await ctx.addInitScript(FILES => {
    window.__bulk = [];
    for(const fn of ['getAll', 'getAllKeys']){
      const orig = IDBObjectStore.prototype[fn];
      IDBObjectStore.prototype[fn] = function(){ if(fn === 'getAll' && FILES.includes(this.name)) window.__bulk.push(this.name + ' ' + (new Error().stack || '').split('\n').slice(2, 7).map(l => l.replace(/.*preview.html:/, '')).join(' < ')); return orig.apply(this, arguments); };
    }
  }, FILES);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html'));
  await p.waitForTimeout(1500);

  /* what a synced phone has: kept frames and reference clips, with files, and a
     sequence whose shots point at one */
  await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; c.getContext('2d').fillStyle = '#3a6'; c.getContext('2d').fillRect(0, 0, 64, 64);
    const png = await new Promise(r => c.toBlob(r, 'image/png'));
    for(let i = 0; i < 40; i++) await Store.put('task-frames', { uid:'db:li_f' + i, kind:'image', name:'frame' + i + '.png', mime:'image/png',
      bytes:png.size, keptAt:Date.now() - 3 * 86400000, blob:png });
    for(let i = 0; i < 10; i++) await Store.put('ref-clips', { id:'rc' + i, title:'Ref ' + i, url:'https://youtu.be/x' + i, at:Date.now(),
      clip:new Blob([new Uint8Array(2000)], { type:'video/mp4' }), gif:png });
    for(let i = 0; i < 30; i++){ await Store.put('swipes', { id:'s' + i, title:'Swipe ' + i, url:'https://www.instagram.com/reel/X' + i + 'abcdefg/', createdAt:Date.now() });
      await Store.put('swipe-thumb', png, 's' + i); }
    const wk = await Data.currentWeek();
    await Store.put('vlogs', { id:'v1', title:'Week 3', week:wk, format:'weekly', acts:[{ id:'a0', title:'Sunday', day:null, beats:[
      { id:'b0', title:'Sequence 1', setup:'talking', purpose:'', shots:[{ id:'sh0', text:'Wide walk in', item:'db:li_f3' }, { id:'sh1', text:'Close coffee', item:'db:li_f7' }] }] }] });
    window.__bulk.length = 0;
    MediaLib.invalidate && MediaLib.invalidate();
  });

  /* the list, the episode, the sequence, Shoot mode */
  await p.evaluate(() => Screens.push('vlog-builder', {})); await p.waitForTimeout(900);
  await p.evaluate(() => Screens.push('vlog', { id:'v1' })); await p.waitForTimeout(1500);
  ok(!!(await p.$('.screen:last-child [data-blk="film"]')), 'the episode opens');
  await p.evaluate(() => Screens.push('vlog-beat', { vlogId:'v1', beatId:'b0' })); await p.waitForTimeout(1500);
  ok(/Sequence 1/.test(await p.textContent('.screen:last-child')), 'the sequence opens');
  /* a save starts the frame tidy-up a few seconds later */
  await p.evaluate(async () => { const v = await Store.get('vlogs', 'v1'); v.title = 'Week 3!'; await Store.put('vlogs', v); });
  await p.waitForTimeout(5500);
  await p.evaluate(() => Screens.push('shoot-run', { host:ShotList.hostBeat('v1', 'b0'), queue:[{ vlogId:'v1', beatId:'b0', title:'Sequence 1' }], qi:0 }));
  await p.waitForTimeout(1500);
  ok(!!(await p.$('.sr-cap')), 'Shoot mode opens');
  const tidy = await p.evaluate(() => TaskFrames.run());
  ok(tidy && !tidy.error, 'the frame tidy-up runs', tidy);

  /* the daily backup's export (photos left out) reads one record at a time too */
  const ex = await p.evaluate(async () => { const d = await Transfer.exportAll({ photos:false }); return { vlogs:(d.data.vlogs || []).length, swipes:(d.data.swipes || []).length, frames:(d.data['task-frames'] || []).length, size:JSON.stringify(d).length }; });
  ok(ex.vlogs === 1 && ex.swipes === 30 && ex.size < 400000, 'the backup\'s export has the records, without the files', ex);
  const bulk = await p.evaluate(() => window.__bulk);
  ok(bulk.length === 0, 'no store of files was read whole', bulk);

  /* the frames still answer, one at a time */
  const found = await p.evaluate(async () => {
    const lib = await MediaLib.load(true);
    const it = MediaLib.find(lib, 'db:li_f3');
    const u = it && await MediaLib.url(it);
    const rc = MediaLib.find(lib, 'rc:rc2:clip');
    const ru = rc && await MediaLib.url(rc);
    return { src: it && it.src, url: !!u && /^blob:/.test(u), rc: rc && rc.kind, rcBytes: rc && rc.bytes, ru: !!ru && /^blob:/.test(ru) };
  });
  ok(found.src === 'tf' && found.url, 'a kept frame is still found and draws', found);
  ok(found.rc === 'video' && found.rcBytes === 2000 && found.ru, 'a reference clip is still found, with its size, and plays', found);
  const stats = await p.evaluate(() => TaskFrames.stats());
  ok(stats.count === tidy.kept && stats.count > 0 && stats.bytes > 0, 'Settings still counts them', { count: stats.count });

  ok(errs.length === 0, 'no page errors', errs);
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  await b.close(); process.exit(fails ? 1 : 0);
})();
