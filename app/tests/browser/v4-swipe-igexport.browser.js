/* Browser test: the newer Instagram/Facebook data download (2025–), where each
   save is a list of { label, value } rows (URL, Caption, Title, Owner…) and
   Meta's text arrives garbled ("ðŸ˜¼" for 😼).
     cd app && bash build-preview.sh && cd .. && xvfb-run node app/tests/browser/v4-swipe-igexport.browser.js /tmp [real.zip …]
   Made-up saves, written the way the export writes them. Swipes already in
   the file as "Untitled swipe" (an import from before this fix) get their
   title, creator and caption when the same file is imported again.
   Extra zips on the command line are read too (a check on a real export; their
   counts are printed, nothing from them is kept). */
let pw; try { pw = require('playwright-core'); } catch (e) { try { pw = require('playwright'); } catch (e2) { pw = require('/opt/npm-tools/node_modules/playwright'); } }
const path = require('path'), fs = require('fs');

/* how Meta's export garbles text: each UTF-8 byte becomes a character */
const garble = t => Buffer.from(t, 'utf8').toString('latin1');
const post = (code, kind, caption, user, name, ts) => ({ timestamp: ts, media: [], label_values: [
  { label: 'URL', value: `https://www.instagram.com/${kind}/${code}/`, href: `https://www.instagram.com/${kind}/${code}/` },
  { label: 'Caption', value: garble(caption) },
  { label: 'Title', value: '' },
  { dict: [{ dict: [{ label: 'Name', value: 'tag' }], title: '' }], title: 'Hashtags' },
  { dict: [{ dict: [{ label: 'URL', value: '' }, { label: 'Name', value: garble(name) }, { label: 'Username', value: user }], title: '' }], title: 'Owner' },
  { dict: [], title: 'Brand partner' }] });
const posts = [
  post('DfAAAAAAAA1', 'reel', '37 formats to grow your artist brand 😼🔥\n\n💬 Comment ‘FORMAT’ for the breakdown\n\n#musicmarketing #upcomingartist', 'rapvilleuk', 'Rapville', 1795168897),
  post('DfAAAAAAAA2', 'reel', '.\n.\n#comedy #skits', 'adonis_thecomedian', 'Adonis', 1794499513),
  post('DfAAAAAAAA3', 'p', 'Which of these tactics do you already use? Comment below 👇 #marketing', 'sixfiguretheory', 'Six Figure', 1745199623)
];
const cols = [{ timestamp: 1757330660, media: [], label_values: [
  { label: 'Name', value: 'Workout' }, { label: 'Type', value: 'Default' }, { label: 'Privacy', value: 'Private' },
  { dict: [{ dict: post('DfAAAAAAAA4', 'reel', 'WHEN A 94KG HYBRID ATHLETE WARMS UP', 'domdifferent_', 'Dom', 1757330660).label_values, title: '' }], title: 'Saves' }] }];

(async () => {
  const out = process.argv[2] || '/tmp';
  const extra = process.argv.slice(3);
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', headless: false, args: ['--no-sandbox'] });
  let fails = 0;
  const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${x !== undefined ? '   ' + JSON.stringify(x) : ''}`); if (!c) fails++; };
  const p = await b.newPage({ viewport: { width: 1100, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.goto('file://' + path.resolve(__dirname, '../../../creator-studio-preview.html')); await p.waitForTimeout(1500);

  console.log('\nReading the file');
  const parsed = await p.evaluate(([a, c]) => ({ posts: SwipeImport.parseOne('saved_posts.json', a), cols: SwipeImport.parseOne('saved_collections.json', c) }),
    [JSON.stringify(posts), JSON.stringify(cols)]);
  ok(parsed.posts.length === 3 && parsed.cols.length === 1, 'every save, and the one in a collection', [parsed.posts.length, parsed.cols.length]);
  const p1 = parsed.posts[0];
  ok(p1.title === '37 formats to grow your artist brand 😼🔥', 'title from the caption, emoji put right', p1.title);
  ok(p1.author === 'rapvilleuk', 'creator', p1.author);
  ok(/Comment ‘FORMAT’/.test(p1.caption) && !/Ã|ð/.test(p1.caption), 'whole caption kept, readable', p1.caption.slice(0, 60));
  ok(parsed.posts[1].title === '', 'a caption of only dots and hashtags gives no title', parsed.posts[1].title);
  ok(parsed.cols[0].collection === 'Workout' && parsed.cols[0].author === 'domdifferent_', 'collection name and creator', parsed.cols[0]);
  ok(new Date(p1.savedAt).getUTCFullYear() === 2026, 'saved date', new Date(p1.savedAt).toISOString());

  console.log('\nImporting over blank swipes from before');
  await p.evaluate(async () => {
    await Store.put('swipes', { id: 'sw_b1', url: 'https://www.instagram.com/reel/DfAAAAAAAA1/', title: 'Untitled swipe', source: 'instagram', createdAt: 1, inbox: true, beats: [] });
    await Store.put('swipes', { id: 'sw_b3', url: 'https://www.instagram.com/p/DfAAAAAAAA3/', title: 'Untitled swipe', source: 'instagram', createdAt: 2, inbox: true, beats: [] });
    await Store.put('swipes', { id: 'sw_mine', url: 'https://www.instagram.com/reel/DfAAAAAAAA2/', title: 'My own title', source: 'instagram', createdAt: 3, inbox: true, beats: [] });
    Screens.push('swipe-file');
  });
  await p.waitForTimeout(700);
  await p.click('[data-a="import"]'); await p.waitForTimeout(400);
  await p.click('[data-imp="saves"]'); await p.waitForTimeout(500);
  const zipPath = path.join(out, 'ig-test-export.zip');
  {
    /* a zip like Instagram's, made with the system zip */
    const dir = fs.mkdtempSync(path.join(out, 'igz-'));
    fs.mkdirSync(path.join(dir, 'your_instagram_activity/saved'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'your_instagram_activity/saved/saved_posts.json'), JSON.stringify(posts));
    fs.writeFileSync(path.join(dir, 'your_instagram_activity/saved/saved_collections.json'), JSON.stringify(cols));
    try { fs.unlinkSync(zipPath); } catch (e) {}
    require('child_process').execSync(`cd "${dir}" && zip -qr "${zipPath}" your_instagram_activity`);
  }
  await p.setInputFiles('#si-file', zipPath); await p.waitForTimeout(1500);
  const sum = (await p.textContent('#si-sum')).replace(/\s+/g, ' ');
  ok(/1 new save\b/.test(sum) && /3 already in your swipe file/.test(sum), '1 new, 3 already here', sum.trim());
  ok(/3 already here get their missing/.test(sum), 'the 3 already here get what they lack (2 blank, 1 without a creator)', sum.trim());
  ok(/Add 1 to the Inbox · fill in 3/.test(await p.textContent('[data-go]')), 'button says both', await p.textContent('[data-go]'));
  const colBox = await p.$('#si-cols');
  if (colBox) await colBox.uncheck();
  await p.click('[data-go]'); await p.waitForTimeout(2500);
  const st = await p.evaluate(async () => { const v = (await Store.all('swipes')).values; const by = id => v.find(s => s.id === id) || {};
    const n4 = v.find(s => /DfAAAAAAAA4/.test(s.url)) || {};
    return { n: v.length, b1: [by('sw_b1').title, by('sw_b1').author, !!by('sw_b1').caption], b3: by('sw_b3').title, mine: [by('sw_mine').title, by('sw_mine').author],
      n4: [n4.title, n4.author, n4.caption] }; });
  ok(st.n === 4, 'no duplicates', st.n);
  ok(st.b1[0] === '37 formats to grow your artist brand 😼🔥' && st.b1[1] === 'rapvilleuk' && st.b1[2], 'blank one filled: title, creator, caption', st.b1);
  ok(st.b3 === 'Which of these tactics do you already use? Comment below 👇', 'second blank one filled', st.b3);
  ok(st.mine[0] === 'My own title' && st.mine[1] === 'adonis_thecomedian', "your own title kept, creator added", st.mine);
  ok(st.n4[0] === 'WHEN A 94KG HYBRID ATHLETE WARMS UP' && st.n4[1] === 'domdifferent_', 'new one comes in titled', st.n4);
  await p.waitForTimeout(600);
  ok(!/@@/.test(await p.textContent('body')), 'no doubled @');
  await p.screenshot({ path: path.join(out, 'ig-import.png') });

  console.log('\nThe caption on the swipe');
  await p.evaluate(() => Screens.push('swipe', { id: 'sw_b1' })); await p.waitForTimeout(700);
  ok(await p.$('.sw-cap') && /Comment ‘FORMAT’/.test(await p.textContent('.sw-cap')), '"Their caption" shows it');
  ok(!errs.length, 'no page errors', errs);

  for (const z of extra) {
    console.log('\nReal export: ' + path.basename(z));
    const r = await p.evaluate(async b64 => {
      const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const res = await SwipeImport.read([new File([bin], 'export.zip', { type: 'application/zip' })]);
      const it = res.items;
      return { files: res.files, n: it.length, titled: it.filter(x => x.title).length, author: it.filter(x => x.author).length,
        garbled: it.filter(x => /[ÃÂð][\u0080-¿]/.test(x.title + x.caption)).length,
        cols: [...new Set(it.flatMap(x => x.collections || []))] };
    }, fs.readFileSync(z).toString('base64'));
    console.log('   ', JSON.stringify(r));
    ok(r.n > 0 && r.titled >= r.n * 0.9 && r.author === r.n && r.garbled === 0, 'titles, creators, no garbled text');
  }

  await b.close();
  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
