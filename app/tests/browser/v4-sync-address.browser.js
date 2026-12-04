/* Settings → Sync on a device that isn't connected yet (Kris's phone, 4 Dec):
   an address typed as just "192.168.4.86" was refused ("should start with
   http://"), and the sheet had no Find nastime like the iPad's.

   Now a bare host gets http:// and Sync Hub's :8787, and the sheet has
   🔎 Find nastime, which fills the address in.

     node app/tests/browser/v4-sync-address.browser.js [outDir] */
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

(async () => {
  fs.mkdirSync(out, { recursive: true });
  let hub;
  try { hub = await require('../helpers/mini-synchub').start({ token: 'tok', port: 8787 }); }
  catch(e){ console.log('  (port 8787 is taken here — skipped)'); process.exit(0); }
  const b = await pw.chromium.launch({ executablePath: exe, headless: true,
    args: ['--allow-file-access-from-files', '--no-sandbox', '--disable-component-update'] });
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); if (process.env.DBG) p.on('console', m => console.log('   console:', m.text().slice(0, 160))); p.on('dialog', d => d.accept());
  await p.goto(url); await p.waitForFunction(() => window.App && window.Screens && window.Sync && window.NasAddr, null, { timeout: 20000 });
  await p.waitForTimeout(500);

  await p.evaluate(() => Screens.push('settings', {}));
  await p.waitForSelector('[data-go="sync"]');
  await p.click('[data-go="sync"]');
  await p.waitForSelector('#sy-srv');
  ok(!!(await p.$('[data-syfind]')), 'the connect sheet has 🔎 Find nastime');

  /* Find nastime: here it's this machine */
  await p.evaluate(() => { NasAddr.find = async () => '127.0.0.1'; });
  await p.fill('#sy-srv', '');
  await p.click('[data-syfind]');
  await p.waitForFunction(() => /Found nastime/.test(document.querySelector('#sy-msg').textContent), null, { timeout: 5000 }).catch(() => {});
  ok(await p.$eval('#sy-srv', i => i.value) === 'http://127.0.0.1:8787', 'it fills in the address with Sync Hub\'s port', await p.$eval('#sy-srv', i => i.value));

  /* typed the way Kris did: no http://, no port. (Connecting is checked
     through Sync itself: the sheet's own first-sync wait stalls in headless
     Chromium before and after this change — IndexedDB in a file:// page.) */
  await p.fill('#sy-srv', '127.0.0.1');
  await p.fill('#sy-tok', 'tok');
  await p.screenshot({ path: path.join(out, 'v4-sync-address.png') });
  const pr = await p.evaluate(async () => { try { return (await Sync.probe('127.0.0.1', 'tok')).cfg.server; } catch(e){ return 'ERR ' + e.message; } });
  ok(pr === 'http://127.0.0.1:8787', 'a bare address is read as http://…:8787', pr);
  const keep = await p.evaluate(async () => (await Sync.probe('127.0.0.1:8787/', 'tok')).cfg.server);
  ok(keep === 'http://127.0.0.1:8787', 'an address with its port keeps it', keep);
  await p.evaluate(() => App.closeSheet && App.closeSheet());
  const r = await p.evaluate(async () => { try { return await Sync.connect('127.0.0.1', 'tok', 'upload'); } catch(e){ return { error: e.message }; } });
  const st = await p.evaluate(() => Sync.status());
  ok(r.ok && st.connected && st.server === 'http://127.0.0.1:8787', 'it connects and saves http://…:8787', st.server || r.error);

  ok(!errs.length, 'no page errors', errs.join(' | ').slice(0, 200));
  await b.close(); await hub.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
