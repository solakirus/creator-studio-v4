/* Browser test: the storyboard page (screens/story-page.js) — covers, a scene,
   a group of shots, the list, the shot panel and its pictures, the shoot day,
   and shoot mode ticking the board.

     node app/tests/browser/v4-storypage.browser.js [outDir] */
const path = require('path'), fs = require('fs');
let pw;
try { pw = require('playwright-core'); } catch(e){ try { pw = require('playwright'); } catch(e2){ pw = require('/opt/npm-tools/node_modules/playwright'); } }
const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'out'));
const exe = process.env.CHROME || ['/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
let pass = 0, fail = 0;
const ok = (c, l, x) => { console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${l}${!c && x !== undefined ? '   ' + x : ''}`); c ? pass++ : fail++; };
const url = 'file:///' + path.resolve(__dirname, '../../index.html').replace(/\\/g, '/');
const T = '.screen:last-child';

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await pw.chromium.launch({ executablePath: exe, headless: true, args: ['--allow-file-access-from-files', '--no-sandbox', '--disable-background-networking'] });
  const errs = [];
  for(const [w, h, name] of [[1440, 900, 'laptop'], [390, 844, 'phone']]){
    console.log(`\n— ${name} —`);
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 600 });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => d.accept());
    const wait = ms => p.waitForTimeout(ms), shot = n => p.screenshot({ path: path.join(out, `story-${n}-${name}.png`) });
    await p.goto(url); await p.waitForFunction(() => window.App && window.StoryPage, null, { timeout: 15000 }); await wait(700);
    const vlog = () => p.evaluate(() => Store.get('vlogs', 'v1')), beat = async id => (await vlog()).acts.flatMap(a => a.beats).find(x => x.id === id);
    await p.evaluate(async () => {
      const pic = async (n, hue, draw) => { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d');
        const gr = g.createLinearGradient(0, 0, 0, 360); gr.addColorStop(0, `hsl(${hue} 35% 34%)`); gr.addColorStop(1, `hsl(${hue + 20} 40% 14%)`); g.fillStyle = gr; g.fillRect(0, 0, 640, 360);
        g.fillStyle = `hsl(${hue + 30} 60% 70%)`; draw(g); return MediaLib.addBlob(await new Promise(r => c.toBlob(r, 'image/png')), { name:n + '.png', label:n, library:'Test' }); };
      const man = x => g => { g.beginPath(); g.arc(x, 130, 46, 0, 7); g.fill(); g.beginPath(); g.ellipse(x, 330, 110, 130, 0, 0, 7); g.fill(); };
      const I = { door:await pic('Door', 25, g => { g.fillRect(240, 70, 160, 290); }), me:await pic('Me', 210, man(320)), cup:await pic('Cup', 30, g => { g.fillRect(240, 150, 150, 150); g.lineWidth = 18; g.strokeStyle = g.fillStyle; g.beginPath(); g.arc(395, 220, 44, -1.4, 1.4); g.stroke(); }),
        clock:await pic('Clock', 350, g => { g.font = '700 150px sans-serif'; g.fillText('5:15', 150, 230); }), bar:await pic('Bar', 160, g => { g.fillRect(40, 170, 560, 16); g.fillRect(90, 90, 40, 180); g.fillRect(510, 90, 40, 180); }), win:await pic('Window', 265, man(180)) };
      window._I = I;
      const day = await Data.todayDay();
      window._day = day;
      await Store.put('tasks', { id: 9001, day, title:'Morning', cad:'One-off', pri:'med', at:'05:15', view:'todo', kind:'shoot', vlogId:'v1', beatId:'b2', subs:[], shots:[] });
      await Store.put('vlogs', { id:'v1', title:'Day 1 of 1,000', week:1, createdAt:1, acts:[{ id:'a1', title:'Friday', day, beats:[
        { id:'b1', title:'Cold open', purpose:'Who I am and what I just signed up for.', day, at:'06:15', shots:[{ id:'s1', text:'I walk out into the dark', desc:'Porch light on', item:I.door, framing:'Wide', movement:'Push in', secs:4, lines:[{ k:'vo', t:'A thousand days from now.' }] }, { id:'s2', text:'Straight to camera', item:I.me, framing:'Medium', secs:6 }] },
        { id:'b2', title:'Morning', purpose:'The boring, quiet start.', day, at:'05:15', taskId:9001, shots:[{ id:'m1', text:'Alarm goes off', desc:'Hand comes in and kills it', item:I.clock, framing:'Close-up', movement:'Static', secs:2 }, { id:'m2', text:'Making coffee', desc:'The whole coffee routine' }, { id:'m3', text:'Looking out the window', desc:'Back to camera', item:I.win, framing:'Medium', secs:5 }] },
        { id:'b3', title:'Gym', purpose:'The first hard thing I do on camera.', day, at:'08:00', shots:[{ id:'g1', text:'Hands wrap the bar', item:I.bar, framing:'Close-up', secs:2 }] }] },
        { id:'a2', title:'Saturday', day:day + 1, beats:[] }] });
      Data.invalidate();
      Screens.push('story-page', { vlogId:'v1', onChange:() => { window._changed = (window._changed || 0) + 1; } });
    });
    await p.waitForSelector(`${T} .sbp-cover`); await wait(900);

    /* covers */
    ok((await p.$$(`${T} .sbp-cover`)).length === 3, 'covers: one card per scene');
    ok(await p.$eval(`${T} .sbp-cover .sbp-pic`, x => !!x.querySelector('img')), 'a scene’s cover is its first picture until you choose one');
    await p.fill(`${T} [data-sf="name"][data-k="b3"]`, 'Gym, day one'); await p.fill(`${T} [data-sf="desc"][data-k="b3"]`, 'Handheld and close.'); await wait(1300);
    let g = await beat('b3'); ok(g.title === 'Gym, day one' && g.purpose === 'Handheld and close.', 'a scene is named and described on its card', JSON.stringify([g.title, g.purpose]));
    await p.click(`${T} [data-addscene="a2"]`); await wait(900);
    let v = await vlog(); ok(v.acts[1].beats.length === 1 && v.acts[1].beats[0].day === v.acts[1].day, '+ Scene adds one to that day, with its date');
    await p.keyboard.type('The plan'); await wait(1300); v = await vlog(); ok(v.acts[1].beats[0].title === 'The plan', 'and its name is ready to type', v.acts[1].beats[0].title);
    await shot('covers');

    /* a scene, and a group inside it */
    await p.click(`${T} [data-goscene="b2"]`); await wait(700);
    ok((await p.$$eval(`${T} .sbp-shot .sbp-name b`, x => x.map(y => y.textContent))).join() === '2.1,2.2,2.3', 'shots are numbered 2.1, 2.2, 2.3');
    await p.click(`${T} [data-edit="m2"]`); await wait(300); await p.click(`${T} [data-inside]`); await wait(500);
    await p.keyboard.type('Beans in the grinder'); await p.keyboard.press('Enter'); await wait(250); await p.keyboard.type('Kettle clicks off'); await p.keyboard.press('Enter'); await wait(250); await p.keyboard.type('The pour'); await wait(1400);
    let m = await beat('b2'); ok(m.shots[1].seq && m.shots[1].seq.slots.map(x => x.text).join() === 'Beans in the grinder,Kettle clicks off,The pour', 'shots go inside a shot, Enter for the next', JSON.stringify(m.shots[1].seq && m.shots[1].seq.slots.map(x => x.text)));
    ok((await p.$$eval(`${T} .sbp-shot .sbp-name b`, x => x.map(y => y.textContent))).join() === '2.2a,2.2b,2.2c', 'and are numbered 2.2a, 2.2b, 2.2c');
    let tk = await p.evaluate(() => Store.get('tasks', 9001)); ok(tk.subs.length === 3 && tk.page && tk.page.slots.length === 3 && tk.subs[1].seq.slots.length === 3, 'the scene’s task on your days follows the storyboard', tk.subs.length);

    /* pictures: Library, Swipe File, photo, sketch */
    await p.click(`${T} .sbp-shot:nth-child(3) [data-goshot]`); await wait(400);
    await p.evaluate(() => { LibView.pick = async () => window._I.cup; }); await p.click(`${T} [data-src="library"]`); await wait(900);
    m = await beat('b2'); ok(m.shots[1].seq.slots[2].item === await p.evaluate(() => window._I.cup), 'Library: the frame goes on the shot');
    await p.click(`${T} [data-gcover]`); await wait(900); m = await beat('b2'); ok(m.shots[1].item === m.shots[1].seq.slots[2].item, 'and can stand for the group');
    await shot('group');
    await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 90; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#7B4FA8'; x.fillRect(0, 0, 90, 160); const bl = await new Promise(r => c.toBlob(r, 'image/jpeg'));
      await Store.put('swipes', { id:'sw1', title:'Slow pour reel', url:'https://www.instagram.com/reel/ABC123/', source:'reel', createdAt:2, folders:[] }); await Store.put('swipes', { id:'sw2', title:'Gym walk in', url:'https://www.tiktok.com/@a/video/1', source:'tiktok', createdAt:1, folders:[] }); await Store.put('swipe-thumb', bl, 'sw1'); });
    if(w < 900){ await p.click(`${T} [data-close]`); await wait(200); }
    await p.click(`${T} [data-edit]:not([data-edit="x"])`); await wait(300); await p.click(`${T} [data-src="swipe"]`); await p.waitForSelector('.sf-card'); await wait(500); await shot('swipe');
    await p.fill('.sf-q', 'pour'); await wait(300); ok((await p.$$('.sf-card')).length === 1, 'Swipe File: search narrows it');
    await p.click('.sf-card'); await wait(1300);
    m = await beat('b2'); let a0 = m.shots[1].seq.slots[0]; ok(/^db:/.test(a0.item) && a0.vref && /ABC123/.test(a0.vref.url), 'its cover becomes the picture and the video its reference', JSON.stringify([a0.item, a0.vref]));
    ok(await p.evaluate(u => Store.get('lib-items', u.slice(3)).then(r => r.library === 'My storyboard'), a0.item), 'the picture is in the Library under My storyboard');
    await p.click(`${T} [data-src="sketch"]`); await p.waitForSelector('.sf-pad canvas'); await wait(300);
    const bx = await (await p.$('.sf-pad canvas')).boundingBox(); await p.mouse.move(bx.x + 40, bx.y + 40); await p.mouse.down(); await p.mouse.move(bx.x + 160, bx.y + 120, { steps:8 }); await p.mouse.up(); await shot('sketch');
    await p.click('.sf-over [data-ok]'); await wait(1300); m = await beat('b2'); ok(m.shots[1].seq.slots[0].item !== a0.item && await p.evaluate(u => Store.get('lib-items', u.slice(3)).then(r => !!r.ink), m.shots[1].seq.slots[0].item), 'Sketch: a drawing becomes the picture, and keeps its strokes');
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click(`${T} [data-src="photo"]`)]);
    await fc.setFiles({ name:'IMG_1.png', mimeType:'image/png', buffer: Buffer.from(await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 64; c.height = 36; c.getContext('2d').fillRect(0, 0, 64, 36); return c.toDataURL().split(',')[1]; }), 'base64') }); await wait(1300);
    const s0 = m.shots[1].seq.slots[0].item; m = await beat('b2'); ok(m.shots[1].seq.slots[0].item !== s0, 'Photo: a file becomes the picture');

    /* the panel's fields, and back up a level at a time */
    await p.selectOption(`${T} [data-sel="framing"]`, { index:1 }); await p.fill(`${T} [data-sel="secs"]`, '3'); await p.keyboard.press('Tab'); await wait(300);
    await p.click(`${T} [data-ladd]`); await wait(200); await p.keyboard.type('Consistency starts boring.'); await wait(1300);
    m = await beat('b2'); a0 = m.shots[1].seq.slots[0]; ok(a0.framing && a0.secs === 3 && a0.lines[0].t === 'Consistency starts boring.', 'type, seconds and what I say are kept', JSON.stringify(a0));
    await p.keyboard.press('Escape'); await wait(200); ok(!(await p.$(`${T} .sbp-panel`)) && !!(await p.$(`${T} .sbp-shots`)), 'Esc shuts the panel, not the page');
    await p.click(`${T} [data-back]`); await wait(400); ok((await p.$$eval(`${T} .sbp-shot .sbp-name b`, x => x[0].textContent)) === '2.1', 'Back goes up to the scene');
    await p.click(`${T} [data-edit="m3"]`); await wait(300); await shot('scene'); await p.click(`${T} [data-mkcover]`); await wait(900);
    m = await beat('b2'); ok(m.shots[2].cover === true && !m.shots[0].cover, 'Make it the scene cover', JSON.stringify(m.shots));
    await p.click(`${T} [data-del]`); await wait(900); ok((await beat('b2')).shots.length === 2, 'Delete a shot'); await p.click('.toast-undo'); await wait(900); m = await beat('b2'); ok(m.shots.length === 3 && m.shots[2].id === 'm3' && m.shots[2].cover, 'and Undo brings it back whole');
    await p.keyboard.press('Escape'); await wait(400);
    ok(await p.$eval(`${T} [data-goscene="b2"] .sbp-pic`, x => x.dataset.slpic) === m.shots[2].item, 'the cover on the front is the one chosen');

    /* the list */
    await p.click(`${T} [data-view="list"]`); await wait(600); await shot('list');
    await p.click(`${T} [data-row="g1"] .nm`); await p.keyboard.press('Enter'); await wait(250); await p.keyboard.type('Chalk'); await p.keyboard.press("Tab"); await wait(300); await p.keyboard.press("End"); await p.keyboard.type(" up"); await wait(1300);
    g = await beat('b3'); ok(g.shots.length === 1 && g.shots[0].seq.slots.map(x => x.text).join() === 'Hands wrap the bar,Chalk up', 'list: Enter adds, Tab puts it inside, and the outer shot’s own picture is kept as the first', JSON.stringify(g.shots.map(s => [s.text, s.seq && s.seq.slots.map(x => x.text)])));
    await p.keyboard.press('Shift+Tab'); await wait(1300); g = await beat('b3'); ok(g.shots.length === 2 && g.shots[1].text === 'Chalk up', 'Shift+Tab takes it back out');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the side');

    /* the shoot day, then shoot mode */
    await p.click(`${T} [data-shoot]`); await p.waitForSelector(`${T} .sd-row`); await wait(900);
    ok((await p.$$eval(`${T} .sd-row .sd-b b`, x => x.map(y => y.textContent))).join() === 'Morning,Cold open,Gym, day one', 'shoot day: scenes by time, not story order', (await p.$$eval(`${T} .sd-row .sd-b b`, x => x.map(y => y.textContent))).join());
    await shot('day'); await p.click(`${T} .sd-foot button`); await p.waitForSelector('.sr-t'); await wait(700);
    const seen = [];
    for(let k = 0; k < 4; k++){ seen.push((await p.textContent('.sr-k')).split(' · ')[0].trim() + ' ' + (await p.textContent('.sr-t'))); if(k === 1) await shot('shoot'); await p.click('[data-got]'); await wait(900); }
    ok(seen.join('|') === 'Shot 2.1 Alarm goes off|Shot 2.2a Beans in the grinder|Shot 2.2b Kettle clicks off|Shot 2.2c The pour', 'shoot mode: the shot, then the ones inside the group, numbered as on the board', seen.join('|'));
    m = await beat('b2'); ok(m.shots[0].done && m.shots[1].done && m.shots[1].seq.slots.every(x => x.done) && !m.shots[2].done, 'Got it ticks the storyboard; the group is done when all of it is', JSON.stringify(m.shots.map(s => s.done)));
    await p.click('[data-got]'); await wait(900); await p.click('.sr-all [data-nexttask]'); await wait(1300);
    ok(/1\.1/.test(await p.textContent('.sr-k')) && /walk out/.test(await p.textContent('.sr-t')), 'and on to the next scene of the day', await p.textContent('.sr-k'));
    ok((await p.evaluate(() => Store.get('tasks', 9001))).view === 'done', 'the finished scene’s task is ticked off');
    await p.click('.sr [data-x]'); await wait(900); ok(/5 of 9/.test(await p.textContent(`${T} .sd-sum`)), 'the shoot day counts them', await p.textContent(`${T} .sd-sum`));
    await p.click(`${T} .back`); await wait(900); await shot('back'); ok((await p.$$eval(`${T} .sbp-row b`, x => x.length)) > 5, 'back on the storyboard', await p.evaluate(() => [...document.querySelectorAll('.screen')].map(s => s.dataset.screen + '/' + s.className).join() + ' depth ' + Screens.depth()));
    await p.click(`${T} [data-back]`); await wait(400); ok(/5 of 5 filmed/.test(await p.textContent(`${T} [data-scene="b2"]`)), 'where the scene shows as filmed', await p.textContent(`${T} [data-scene="b2"]`));
    await p.click(`${T} [data-back]`); await wait(700); ok(await p.evaluate(() => window._changed === 1 && !document.querySelector('.sbp')), 'leaving tells the screen underneath, once');
    await p.evaluate(() => App.go('today')); await wait(1800); ok(/3 scenes · 5 of 9/.test(await p.textContent('#shootStrip')), 'Today has the shoot day', await p.textContent('#shootStrip'));
    await shot('today');

    /* a clip: beats are scenes */
    const cid = await p.evaluate(async () => (await Data.saveClip({ title:'Morning coffee', stage:'idea', state:'raw', plan:{ beats:['Hook', 'Payoff'], beatGuide:['Open on the cup', ''] }, shotList:[{ id:'c1', text:'Steam', beat:0, item:window._I.cup }, { id:'c2', text:'Sip', beat:1 }] })).id);
    await p.evaluate(id => Screens.push('story-page', { clipId:id }), cid); await p.waitForSelector(`${T} .sbp-cover`); await wait(500);
    const clip = () => p.evaluate(id => Store.get('clips', id), cid);
    ok((await p.$$(`${T} .sbp-cover`)).length === 2 && await p.$eval(`${T} [data-sf="desc"]`, x => x.value) === 'Open on the cup', 'a clip’s beats are its scenes');
    await p.click(`${T} [data-goscene="c1"]`); await wait(400); await p.click(`${T} [data-addshot]`); await wait(300); await p.keyboard.type('Look up'); await wait(1300);
    let c = await clip(); ok(c.shotList.map(s => s.text + s.beat).join() === 'Steam0,Sip1,Look up1' && c.plan.beats.join() === 'Hook,Payoff', 'and a shot goes in its beat', JSON.stringify(c.shotList.map(s => [s.text, s.beat])));
    await p.click(`${T} [data-back]`); await wait(300); await p.click(`${T} [data-scmenu="c0"]`); await wait(400); await p.click('.sheet [data-m="down"]'); await wait(900);
    c = await clip(); ok(c.plan.beats.join() === 'Payoff,Hook' && c.plan.beatGuide.join() === ',Open on the cup' && c.shotList.map(s => s.text + s.beat).join() === 'Sip0,Look up0,Steam1', 'moving a scene takes its shots along', JSON.stringify([c.plan.beats, c.shotList.map(s => [s.text, s.beat])]));
    await p.evaluate(() => Screens.pop()); await wait(500);

    /* more than a page of shots in one scene still all get filmed */
    const n16 = await p.evaluate(async () => { const v = await Store.get('vlogs', 'v1'); v.acts[1].beats[0].shots = Array.from({ length:16 }, (_, i) => ({ id:'x' + i, text:'Long ' + (i + 1), item:i === 15 ? window._I.bar : '' })); v.acts[1].beats[0].shotsSig = ''; await Store.put('vlogs', v);
      const h = ShotList.hostBeat('v1', v.acts[1].beats[0].id), t = await h.load(), l = ShootRun.shotsOf(t, 0); ShootRun.applyDone(t, 15, true, 0); await h.save(t);
      const b = (await Store.get('vlogs', 'v1')).acts[1].beats[0]; return { n:l.length, last:l[15].text, item:b.shots[15].item === window._I.bar, done:b.shots.map(s => !!s.done).lastIndexOf(true), id:b.shots[15].id }; });
    ok(n16.n === 16 && n16.last === 'Long 16' && n16.item && n16.done === 15 && n16.id === 'x15', 'a scene with 16 shots: all in shoot mode, pictures kept', JSON.stringify(n16));

    /* a picture made on the phone goes out to the other devices; the Library's own doesn't */
    const kept = await p.evaluate(async () => { const real = MediaLib.phone; MediaLib.phone = () => true; for(const k of await Store.keys('task-frames')) await Store.del('task-frames', k); try { await TaskFrames.run(); } finally { MediaLib.phone = real; }
      const l = (await Store.all('task-frames')).values; const libs = []; for(const r of l) libs.push((await Store.get('lib-items', r.uid.slice(3))).library); return libs; });
    ok(kept.length >= 1 && kept.every(x => x === 'My storyboard'), 'a picture made on the phone is sent on; copies of the Library aren’t', kept.join());

    /* the ways in */
    await p.evaluate(() => Screens.push('story-home')); await p.waitForSelector(`${T} .sh-card`); await wait(700); ok((await p.$$(`${T} .sh-card`)).length >= 2, 'the Storyboard tool lists vlogs and clips'); await shot('home');
    await p.evaluate(() => { Screens.pop(); Screens.push('vlog', { id:'v1' }); }); await wait(1500); ok(!!(await p.$(`${T} [data-a="storyboard"]`)), 'an episode has a Storyboard button'); await shot('episode');
    await p.click(`${T} [data-a="storyboard"]`).catch(() => {}); await wait(900); ok(!!(await p.$(`${T} .sbp-cover`)), 'which opens it');
    await ctx.close();
  }
  await b.close();
  ok(!errs.length, 'no page errors', errs.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
