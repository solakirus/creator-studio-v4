/* grabCover (electron/grab-builtin.js): a swipe's cover from its video.
   yt-dlp is replaced by a small script that "downloads" a 6-second test video
   (made with ffmpeg) the way yt-dlp reports it; the real ffmpeg makes the
   still and the 3-second preview.
     node app/tests/electron/cover-grab.test.js        (needs ffmpeg on PATH) */
const Module = require('module');
const path = require('path'), fs = require('fs'), os = require('os'), cp = require('child_process');

const fakeElectron = { BrowserWindow: class {}, app: { isReady: () => true, getPath: () => os.tmpdir() }, session: { fromPartition: () => ({}) }, net: {} };
const load = Module._load;
Module._load = function (req, ...rest) { return req === 'electron' ? fakeElectron : load.call(this, req, ...rest); };
const B = require(path.join(__dirname, '../../../electron/grab-builtin.js'));

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m + (x !== undefined ? '   ' + JSON.stringify(x) : '')); } };
const ffmpeg = cp.execSync('command -v ffmpeg').toString().trim();
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-'));
const src = path.join(work, 'src.mp4');
cp.execSync(`"${ffmpeg}" -loglevel error -y -f lavfi -i testsrc=size=1280x720:rate=30 -f lavfi -i sine=frequency=440 -t 6 -c:v libx264 -pix_fmt yuv420p -c:a aac "${src}"`);

/* a yt-dlp stand-in: copies the test video to -o, prints what yt-dlp prints */
const fake = path.join(work, 'yt-dlp');
fs.writeFileSync(fake, `#!/usr/bin/env node
const a = process.argv.slice(2), fs = require('fs');
const url = a[a.length - 1];
fs.appendFileSync(${JSON.stringify(path.join(work, 'calls.log'))}, JSON.stringify(a) + '\\n');
if (/novideo/.test(url)) { console.error('ERROR: [Instagram] abc: There is no video in this post'); process.exit(1); }
if (/broken/.test(url)) { console.error('ERROR: Unable to download webpage: HTTP Error 404'); process.exit(1); }
const out = a[a.indexOf('-o') + 1].replace('%(ext)s', 'mp4');
fs.copyFileSync(${JSON.stringify(src)}, out);
console.log('@@T Test video'); console.log('@@C "caption"'); console.log('@@U 20261201');
console.log('@@F ' + out);
`);
fs.chmodSync(fake, 0o755);
const t = { ytdlp: fake, ffmpeg };

(async () => {
  console.log('A video');
  let r = await B.grabCover(B.makeJob(() => {}), t, 'https://example.com/clip/1', {});
  ok(r.ok, 'grabs it', r.why);
  ok(r.still && r.still[0] === 0xff && r.still[1] === 0xd8 && r.still.length > 3000, 'a JPEG still', r.still && r.still.length);
  ok(r.preview && r.preview.slice(4, 8).toString() === 'ftyp', 'an mp4 preview', r.preview && r.preview.length);
  const pv = path.join(work, 'p.mp4'); fs.writeFileSync(pv, r.preview);
  const info = cp.spawnSync(ffmpeg, ['-hide_banner', '-i', pv]).stderr.toString();
  const dur = /Duration: 00:00:(\d+\.\d+)/.exec(info);
  ok(dur && Math.abs(+dur[1] - 3) < 0.3, 'about 3 seconds long', dur && dur[1]);
  ok(/360x\d+/.test(info) && !/Audio:/.test(info), 'small (360 wide) and silent', (/Video:.*?(\d+x\d+)/.exec(info) || [])[1]);
  ok(r.preview.length < 400000, 'light enough to sync', r.preview.length);
  const still = path.join(work, 's.jpg'); fs.writeFileSync(still, r.still);
  const sinfo = cp.spawnSync(ffmpeg, ['-hide_banner', '-i', still]).stderr.toString();
  ok(/540x304/.test(sinfo), 'still is 540 wide', (/(\d+x\d+)/.exec(sinfo.split('Video:')[1] || '') || [])[1]);
  const call = JSON.parse(fs.readFileSync(path.join(work, 'calls.log'), 'utf8').trim().split('\n')[0]);
  ok(call.includes('--download-sections') && call.includes('*0-4'), 'only the first seconds are fetched', call.slice(call.indexOf('--download-sections'), call.indexOf('--download-sections') + 2));

  console.log('Fails');
  r = await B.grabCover(B.makeJob(() => {}), t, 'https://example.com/broken/2', {});
  ok(!r.ok && /404/.test(r.why), 'says why', r.why);
  r = await B.grabCover(B.makeJob(() => {}), t, 'https://example.com/novideo/3', {});
  ok(!r.ok, 'a photo post off a social site: no cover (no window here to take its picture)', r);
  ok(!fs.readdirSync(os.tmpdir()).some(n => n.startsWith('cs4-cover-') && fs.statSync(path.join(os.tmpdir(), n)).mtimeMs > Date.now() - 60000), 'cleans up after itself');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
