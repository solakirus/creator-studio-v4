/* Creator Studio 3 — the grabber built into the laptop app.

   Shotline and the first CS3 Library ran an outside "grabber kit"
   (grabber/grab.mjs + Playwright) that isn't on this laptop. This does the
   same job with two free tools most video people already have, yt-dlp and
   ffmpeg (winget install yt-dlp.yt-dlp brings both):

   - a video link (YouTube, Instagram, TikTok, Vimeo, X, Facebook… anything
     yt-dlp knows) is downloaded at up to 720p, cut at every shot change
     (ffmpeg's scene score), and each shot gives a still and a short GIF;
   - any other page is read for its pictures, GIFs and clips (img, srcset,
     og:image, video/source, links to media files), which are downloaded.

   Files land the way Shot Library lays them out, so the Library reads them
   with no extra work: <out>/<site>/<page>/{gifs,videos,images} and a
   manifest.json (site, page, title, source, grabbedAt, items[]).
   Numbers are in MECHANICS.md ("The built-in grabber"). */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const Browser = require('./grab-browser');

/* ---------------------------------------------------------------- the tools */
/* lstat, not exists: Windows' app shortcuts (WindowsApps\winget.exe) are
   reparse points that fs.existsSync reports as missing */
const there = p => { try { fs.lstatSync(p); return true; } catch (e) { return false; } };
function onPath(exe) {
  const dirs = (process.env.PATH || '').split(path.delimiter);
  if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps'));
  for (const d of dirs) {
    if (!d) continue;
    const p = path.join(d.replace(/^"|"$/g, ''), exe);
    if (there(p)) return p;
  }
  return null;
}
/* winget puts its tools under %LOCALAPPDATA%\Microsoft\WinGet: Links\ when
   it can, Packages\<id>\…\ always. A Start-menu launch may not see the PATH a
   fresh install set, so look there too. */
function inWinget(exe) {
  const base = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet') : null;
  if (!base) return null;
  const link = path.join(base, 'Links', exe);
  if (fs.existsSync(link)) return link;
  const pk = path.join(base, 'Packages');
  let dirs = [];
  try { dirs = fs.readdirSync(pk); } catch (e) { return null; }
  const find = (dir, depth) => {
    if (depth > 4) return null;
    let es = [];
    try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return null; }
    for (const e of es) if (e.isFile() && e.name.toLowerCase() === exe.toLowerCase()) return path.join(dir, e.name);
    for (const e of es) if (e.isDirectory()) { const r = find(path.join(dir, e.name), depth + 1); if (r) return r; }
    return null;
  };
  for (const d of dirs.filter(x => /yt-dlp|ffmpeg|gyan/i.test(x))) {
    const r = find(path.join(pk, d), 0);
    if (r) return r;
  }
  return null;
}
function findTool(name, setting) {
  if (setting && fs.existsSync(setting)) return setting;
  const exe = process.platform === 'win32' ? name + '.exe' : name;
  /* a desktop launcher (Linux) often runs without ~/.local/bin on PATH, where pipx and the yt-dlp download go */
  const extra = process.platform === 'win32' ? [] : [path.join(os.homedir(), '.local', 'bin', name), '/opt/homebrew/bin/' + name, '/usr/local/bin/' + name, '/usr/bin/' + name];
  return onPath(exe) || (process.platform === 'win32' ? inWinget(exe) : null) || extra.find(p => fs.existsSync(p)) || null;
}
function tools(s) {
  s = s || {};
  return { ytdlp: findTool('yt-dlp', s.ytdlpPath), ffmpeg: findTool('ffmpeg', s.ffmpegPath),
    winget: process.platform === 'win32' ? findTool('winget') : null };
}

/* ---------------------------------------------------------------- the rules */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const VIDEO_HOSTS = /(^|\.)(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|vimeo\.com|twitter\.com|x\.com|facebook\.com|fb\.watch|dailymotion\.com|twitch\.tv|reddit\.com|v\.redd\.it|pinterest\.[a-z.]+|streamable\.com|bilibili\.com)$/i;
/* ffmpeg scene score a cut must pass, by the "Cut sensitivity" setting */
const SCENE = { high: 0.2, normal: 0.3, low: 0.45 };
/* which grabber this is: the page compares it with the one it expects and,
   when this one is older, says update.bat is needed (it can't update itself) */
const BUILD = '2026-12-02.2';
const MIN_SHOT = 0.6;        /* s: shorter "shots" are flashes, not cuts */
const GIF_FPS = 12, GIF_W = 480, GIF_COLOURS = 128;
const STILL_W = 1280;
const VIDEO_FORMAT = 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]/b';
const MAX_PAGE_FILES = 300, MAX_FILE_BYTES = 200 * 1024 * 1024;

const safeName = s => String(s || '').replace(/[\u0000-\u001f\\/:*?"<>|#%]/g, ' ').split(/\s+/).filter(Boolean).join(' ').slice(0, 80).replace(/[. ]+$/, '');
const siteOf = u => { try { return new URL(u).hostname.replace(/^www\.|^m\./, ''); } catch (e) { return 'web'; } };
const isVideoLink = u => VIDEO_HOSTS.test(siteOf(u));
const kindOfUrl = u => {
  const m = /\.([a-z0-9]{2,5})(?:$|[?#])/i.exec(String(u).split('?')[0] + '?');
  const e = m ? m[1].toLowerCase() : '';
  if (e === 'gif') return 'gif';
  if (['mp4', 'webm', 'mov', 'm4v'].includes(e)) return 'video';
  if (['jpg', 'jpeg', 'png', 'webp', 'avif', 'jfif'].includes(e)) return 'image';
  return null;
};
/* v4: on a social profile, only these are worth grabbing — the posts and
   reels themselves, never the page's own links (Log In, Sign Up, followers,
   Explore). Returns { url, kind } with the url tidied, or null. */
const POST_RULES = [
  [/(^|\.)instagram\.com$/i, /^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)/i,
    m => ({ url:`https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/`, kind:m[1] === 'p' ? 'post' : 'video' })],
  [/(^|\.)tiktok\.com$/i, /^\/(@[\w.-]+)\/(video|photo)\/(\d+)/i,
    m => ({ url:`https://www.tiktok.com/${m[1]}/${m[2]}/${m[3]}`, kind:m[2] === 'photo' ? 'post' : 'video' })],
  [/(^|\.)(x|twitter)\.com$/i, /^\/(\w+)\/status\/(\d+)/i,
    m => ({ url:`https://x.com/${m[1]}/status/${m[2]}`, kind:'post' })],
  [/(^|\.)facebook\.com$/i, /^\/(?:[\w.]+\/)?(reel|videos|watch)\b/i, null],
  [/(^|\.)threads\.net$/i, /^\/@[\w.]+\/post\/[\w-]+/i, null]
];
const isSocial = u => POST_RULES.some(([h]) => h.test(siteOf(u)));
function postLink(u){
  let x; try { x = new URL(u); } catch (e) { return null; }
  const host = x.hostname.replace(/^www\.|^m\./, '');
  for (const [h, path, tidy] of POST_RULES){
    if (!h.test(host)) continue;
    const m = path.exec(x.pathname);
    if (!m) return null;
    return tidy ? tidy(m) : { url:x.origin + x.pathname + x.search, kind:'video' };
  }
  return null;
}

const pad = n => String(n).padStart(3, '0');
const stamp = s => { const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r.toFixed(1).padStart(4, '0')}`; };

/* ---------------------------------------------------------------- a job */
function makeJob(emit) {
  let child = null, stopped = false;
  const run = (program, args, onLine) => new Promise((resolve) => {
    if (stopped) return resolve({ code: -1, out: '', err: '' });
    let out = '', err = '';
    try { child = spawn(program, args, { windowsHide: true }); }
    catch (e) { return resolve({ code: -1, out: '', err: e.message }); }
    const feed = (buf, which) => d => {
      const s = d.toString();
      if (which === 'out') out += s; else err += s;
      if (onLine) s.split(/\r?\n|\r/).forEach(l => { if (l.trim()) onLine(l, which); });
    };
    child.stdout.on('data', feed(out, 'out'));
    child.stderr.on('data', feed(err, 'err'));
    child.on('error', e => { err += e.message; });
    child.on('close', code => { child = null; resolve({ code, out, err }); });
  });
  return {
    run, emit,
    get stopped() { return stopped; },
    stop() { stopped = true; if (child) { try { child.kill(); } catch (e) {} } }
  };
}

function writeManifest(dir, m) {
  const file = path.join(dir, 'manifest.json');
  let old = null;
  try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* new */ }
  const items = (old && Array.isArray(old.items) ? old.items : []).filter(it => !m.items.some(x => x.file === it.file));
  fs.writeFileSync(file, JSON.stringify({ ...m, items: items.concat(m.items) }, null, 2));
}

/* ---------------------------------------------------------------- videos */
async function cutTimes(job, ffmpeg, video, o) {
  const dur = await duration(job, ffmpeg, video);
  let starts = [0];
  if (+o.ytEvery > 0) {
    for (let t = +o.ytEvery; t < dur - 0.2; t += +o.ytEvery) starts.push(t);
  } else {
    /* every frame's scene score, and a 16×9 grey thumbnail of every frame
       (to tell a cut from a one-frame flicker), in one read */
    const tiny = path.join(os.tmpdir(), 'cs4-tiny-' + process.pid + '-' + Date.now() + '.gray');
    const r = await job.run(ffmpeg, ['-hide_banner', '-nostats', '-i', video, '-an', '-sn',
      '-filter_complex', `[0:v]split[a][b];[a]scale=320:-2,select='gte(scene,0)',metadata=print:key=lavfi.scene_score,nullsink;[b]scale=16:9:flags=area,format=gray[t]`,
      '-map', '[t]', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-y', tiny]);
    let thumbs = null, scores = sceneScores(r.err);
    try { thumbs = fs.readFileSync(tiny); } catch (e) { thumbs = null; }
    try { fs.unlinkSync(tiny); } catch (e) {}
    /* an older ffmpeg (no -fps_mode): the scores alone */
    if (scores.length < 2) {
      const r2 = await job.run(ffmpeg, ['-hide_banner', '-nostats', '-i', video, '-an', '-sn',
        '-vf', `scale=320:-2,select='gte(scene,0)',metadata=print:key=lavfi.scene_score`, '-f', 'null', '-']);
      scores = sceneScores(r2.err); thumbs = null;
    }
    starts = cutsFrom(scores, o.ytSens, thumbs);
  }
  return starts.map((s, i) => ({ start: s, end: i + 1 < starts.length ? starts[i + 1] : Math.max(s + 0.1, dur) }));
}
/* a video's own id from its link: /reel/<id>, /p/<id>, /video/<id>, ?v=<id>, the last part */
function videoId(u) {
  try {
    const x = new URL(u);
    const v = x.searchParams.get('v');
    if (v) return v;
    const parts = x.pathname.split('/').filter(Boolean);
    const k = parts.findIndex(p => /^(reel|reels|p|tv|video|videos|shorts|watch)$/i.test(p));
    return (k >= 0 && parts[k + 1]) || parts.pop() || '';
  } catch (e) { return ''; }
}
/* ffmpeg's metadata=print lines → [{ t, s }] */
function sceneScores(text) {
  const out = [];
  let t = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /pts_time:([\d.]+)/.exec(line);
    if (m) { t = +m[1]; continue; }
    const k = /lavfi\.scene_score=([\d.]+)/.exec(line);
    if (k && t !== null) { out.push({ t, s: +k[1] }); t = null; }
  }
  return out;
}
/* Where the shots start. A cut is either a big jump in the picture (the
   "Cut sensitivity" threshold — a hard cut between different scenes) or a
   clear spike over what the frames around it are doing: the cut between two
   shots in the same room, same light, same colours, which scores far below
   the threshold but still stands out from the frames on either side
   (camera moves and grain rise and fall smoothly; a cut is one frame). */
const SPIKE = { high: 2.5, normal: 3, low: 4.5 };
const SPIKE_FLOOR = { high: 0.025, normal: 0.035, low: 0.06 };
const PERSIST = { high: 2, normal: 2.5, low: 3.5 };
function cutsFrom(sc0, sens, thumbs) {
  /* a repeated frame (24p in a 30p file, a frozen frame) scores ~0 and would
     make the next real frame look like a spike: leave those out */
  const sc = (sc0 || []).map((x, k) => ({ ...x, k })).filter((x, i) => i === 0 || x.s >= 0.00005);
  /* how different the picture is a few frames after from a few frames before
     (16×9 grey thumbnails, 0–255): a cut changes it for good; a compression
     flicker or a one-frame glitch doesn't */
  const N = 144, nThumbs = thumbs ? Math.floor(thumbs.length / N) : 0;
  const okThumbs = nThumbs && nThumbs >= (sc0 || []).length - 2;
  const jump = k => {                         /* 2 frames after vs 2 before, mean |Δ| */
    if (k < 2 || k > nThumbs - 3) return 0;
    let d = 0;
    for (let p = 0; p < N; p++) {
      const a = (thumbs[(k - 2) * N + p] + thumbs[(k - 1) * N + p]) / 2, b = (thumbs[(k + 1) * N + p] + thumbs[(k + 2) * N + p]) / 2;
      d += Math.abs(a - b);
    }
    return d / N;
  };
  /* … and how that compares with the jumps around it (motion makes every
     jump big; a cut's stands out) */
  const lasting = k => {
    if (!okThumbs) return Infinity;           /* no thumbnails: trust the score */
    const here = jump(k), around = [];
    for (let j = k - 15; j <= k + 15; j++) if (Math.abs(j - k) > 3 && j >= 2 && j <= nThumbs - 3) around.push(jump(j));
    around.sort((a, b) => a - b);
    const med = around.length ? around[around.length >> 1] : 0;
    return here < 1.5 ? 0 : here / Math.max(med, 0.3);
  };
  const persist = PERSIST[sens] || PERSIST.normal;
  const th = SCENE[sens] || SCENE.normal, ratio = SPIKE[sens] || SPIKE.normal, floor = SPIKE_FLOOR[sens] || SPIKE_FLOOR.normal;
  const starts = [0];
  /* the frames within a time window of frame i (not i itself) */
  const within = (i, a, b) => { const v = [], t0 = sc[i].t; for (let j = i - 1; j >= 1 && sc[j].t >= t0 - a; j--) v.push(sc[j]); const w = [];
    for (let j = i + 1; j < sc.length && sc[j].t <= t0 + b; j++) w.push(sc[j]); return { before:v, after:w }; };
  const med = list => { const v = list.map(x => x.s).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; };
  for (let i = 1; i < sc.length; i++) {
    const { t, s } = sc[i];
    let cut = s > th;
    if (!cut && s >= floor) {
      const near = within(i, 0.12, 0.12), wide = within(i, 0.45, 0.45), side = within(i, 0.22, 0.22);
      /* a local peak (nothing higher within ~3 frames) … */
      const peak = !near.before.concat(near.after).some(x => x.s > s);
      /* … standing alone: a cut is one frame, a move spreads over its neighbours */
      const nb = Math.max(near.before[0] ? near.before[0].s : 0, near.after[0] ? near.after[0].s : 0);
      /* … calm on both sides: a jittery or stepping move keeps scoring near
         its peaks; the frames either side of a cut are steady */
      const calm = med(side.before) <= s * 0.35 && med(side.after) <= s * 0.35;
      /* … and well over what the frames around it are doing */
      cut = peak && nb <= s * 0.4 && calm && s >= ratio * Math.max(med(wide.before.concat(wide.after)), 0.004) && lasting(sc[i].k) >= persist;
    }
    if (cut && t - starts[starts.length - 1] >= MIN_SHOT) starts.push(t);
  }
  return starts;
}
async function duration(job, ffmpeg, video) {
  const r = await job.run(ffmpeg, ['-hide_banner', '-i', video]);
  const m = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(r.err);
  return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : 0;
}

/* Firefox keeps its sign-in where yt-dlp can read it (Chrome and Edge lock
   and encrypt theirs on Windows) */
function hasFirefox() {
  const dirs = process.platform === 'win32'
    ? [process.env.APPDATA && path.join(process.env.APPDATA, 'Mozilla', 'Firefox', 'Profiles')]
    : [path.join(os.homedir(), '.mozilla', 'firefox'), path.join(os.homedir(), 'snap', 'firefox', 'common', '.mozilla', 'firefox'), path.join(os.homedir(), 'Library', 'Application Support', 'Firefox', 'Profiles')];
  return dirs.some(d => d && fs.existsSync(d));
}
/* a newer yt-dlp — once per run of the app: winget's when it came from
   winget, pipx's on Linux, else its own -U */
let freshened = null;
async function freshen(job, t) {
  if (freshened !== null) return freshened;
  job.emit('  YouTube asked for a sign-in — updating yt-dlp first (YouTube keeps changing, yt-dlp keeps up)…');
  let r = { code: 1 };
  const winget = t.winget && /winget/i.test(t.ytdlp || '');
  if (winget) r = await job.run(t.winget, ['upgrade', '-e', '--id', 'yt-dlp.yt-dlp', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity']).catch(() => ({ code: 1 }));
  else if (process.platform !== 'win32' && /pipx|\.local/.test(t.ytdlp || '') && onPath('pipx')) r = await job.run(onPath('pipx'), ['upgrade', 'yt-dlp']).catch(() => ({ code: 1 }));
  if (r.code !== 0) r = await job.run(t.ytdlp, ['-U']).catch(() => ({ code: 1 }));
  const out = ((r.out || '') + (r.err || ''));
  freshened = r.code === 0 && !/no applicable upgrade|up to date|is up-to-date|already/i.test(out);
  job.emit(freshened ? '  ✓ yt-dlp updated — trying again' : '  yt-dlp is already the newest');
  return freshened;
}

/* yt-dlp one video into tmp, with the sign-in fallbacks (below) — for a
   whole grab (grabVideo) and a reference's section (grabSection) */
async function fetchVideo(job, t, url, tmp, o, extra) {
  const base = ['--no-playlist', '--no-part', '--no-mtime', '--newline', '--restrict-filenames',
    '-f', (extra && extra.format) || VIDEO_FORMAT, ...((extra && extra.args) || []), '--merge-output-format', 'mp4', '--ffmpeg-location', path.dirname(t.ffmpeg),
    '-o', path.join(tmp, 'video.%(ext)s'),
    '--print', 'before_dl:@@T %(title)s', '--print', 'before_dl:@@C %(description)j', '--print', 'before_dl:@@U %(upload_date)s',
    '--print', 'after_move:@@F %(filepath)s', '--no-simulate'];
  /* v4: the app's own sign-in (made in its window, borrowed or pasted) comes
     first — Chrome's own often can't be read — then the browser picked */
  /* once this grab has found the app's sign-in expired, it isn't tried again
     for every link — each try is a wasted request Instagram counts against us */
  const jar = !job._jarDead && isSocial(url) && await Browser.isSignedIn(url).catch(() => false) ? await Browser.cookieFile(url, tmp).catch(() => null) : null;
  const browser = o.cookies && o.cookies !== 'none' ? o.cookies : '';
  const bname = browser ? (BROWSERS[browser] || browser) : '';
  let title = '', file = '', last = 0, caption = '', posted = '';
  const attempt = (how, quiet, which, more) => {
    const args = base.slice();
    if (how === 'jar') args.push('--cookies', jar);
    else if (how === 'browser') args.push('--cookies-from-browser', which || browser);
    if (more) args.push(...more);
    args.push(url);
    return job.run(t.ytdlp, args, l => {
      if (l.startsWith('@@T ')) title = l.slice(4).trim();
      else if (l.startsWith('@@C ')) { try { caption = String(JSON.parse(l.slice(4)) || ''); } catch (e) {} }
      else if (l.startsWith('@@U ')) posted = /^\d{8}$/.test(l.slice(4).trim()) ? l.slice(4).trim() : '';
      else if (l.startsWith('@@F ')) file = l.slice(4).trim();
      else if (/\[download\]\s+[\d.]+%/.test(l)) { const now = Date.now(); if (now - last > 1500) { last = now; job.emit('  ' + l.replace(/^\[download\]\s*/, 'downloading ')); } }
      else if (/cookies are no longer valid/i.test(l)) {
        /* once per grab, in plain words: the saved sign-in expired; public posts still come down */
        if (!job._cookieTip) { job._cookieTip = true; job.emit('  ⚠ Instagram signed this app out — public reels still download. If private ones fail, use Find links on the profile and sign in again in the window that opens.'); }
      }
      else if (!quiet && /^ERROR|WARNING: .*(sign in|login|cookies|private)/i.test(l)) job.emit('  ' + l);
    });
  };
  /* A browser's cookie file can't be read while that browser is open on
     Windows (and newer Chrome locks it for good) — yt-dlp stops dead with
     "Could not copy Chrome cookie database". A public video needs no sign-in,
     so: YouTube (and anything not social) goes without the browser's cookies
     first and only asks for them if the site wants a sign-in; and whenever
     the browser's cookies can't be read, it goes again without them. */
  const lockedJar = e => /could not copy .*cookie database|failed to decrypt|cookies? database|unable to (?:read|open) .*cookie|permission denied.*cookies|could not find .*cookies/i.test(e || '');
  const wantsSignIn = e => /sign in|log ?in|not a bot|confirm your age|private|members-only/i.test(e || '');
  /* a quiet try that failed still says why, so a link never just goes silent */
  const why = rr => (rr && rr.code !== 0 ? (rr.err || '').match(/^ERROR.*$/gm) || [] : []).slice(0, 2).forEach(x => job.emit('  ' + x));
  let r;
  if (job._jarDead && isSocial(url)) {
    job.emit('  downloading without the sign-in…');
    r = await attempt('none', true); why(r);
  }
  else if (jar) {
    r = await attempt('jar', true);
    /* the app's saved sign-in expired (Instagram answers 401, or yt-dlp says
       the cookies are no longer valid): a public post comes without it */
    if (r.code !== 0 && /HTTP Error 401|cookies are no longer valid|login required|unauthorized/i.test(r.err || '')) {
      job._jarDead = true;
      if (!job._jarTip) { job._jarTip = true; job.emit('  ⚠ The app’s Instagram sign-in has expired, so this grab carries on without it (public reels still come down). To sign in again: Find links on the profile, sign in in the window that opens.'); }
      job.emit('  downloading without the sign-in…');
      r = await attempt('none', true); why(r);
    } else why(r);
  }
  else if (browser && isSocial(url)) {
    r = await attempt('browser', true);
    if (r.code !== 0 && lockedJar(r.err)) { job.emit(`  ${bname}'s sign-in can't be read while it's open — trying without it`); r = await attempt('none'); }
    else if (r.code !== 0) (r.err.match(/^ERROR.*$/gm) || []).slice(0, 2).forEach(x => job.emit('  ' + x));
  } else {
    r = await attempt('none', true);
    /* YouTube's "sign in to confirm you're not a bot": a fresh yt-dlp often
       gets past it (YouTube keeps changing, yt-dlp keeps up) — then the
       browser picked, then Firefox's sign-in, which Windows doesn't lock */
    if (r.code !== 0 && wantsSignIn(r.err) && /youtu/i.test(url) && await freshen(job, t)) r = await attempt('none', true);
    if (r.code !== 0 && wantsSignIn(r.err)) {
      const tries = [browser, hasFirefox() ? 'firefox' : ''].filter((b, k, a) => b && a.indexOf(b) === k);
      let locked = '';
      for (const b of tries) {
        const n = BROWSERS[b] || b;
        job.emit(`  it wants a sign-in — trying with ${n}'s`);
        const r2 = await attempt('browser', true, b);
        if (r2.code === 0) { r = r2; break; }
        if (lockedJar(r2.err)) { locked = n; job.emit(`  ${n}'s sign-in can't be read on this PC`); }
      }
      if (r.code !== 0 && /youtu/i.test(url)) job.emit(hasFirefox()
        ? '  YouTube wants you signed in for this one: open Firefox, sign in to YouTube there once, then grab it again (Chrome and Edge lock their sign-in on Windows).'
        : '  YouTube wants you signed in for this one. Chrome and Edge lock their sign-in on Windows, so install Firefox, sign in to YouTube there once, then grab it again.');
      else if (r.code !== 0 && locked) job.emit(`  close ${locked} and try again, or sign in in the app's own window (Find links)`);
    }
  }
  /* Instagram sometimes refuses the pieces yt-dlp asks for ("HTTP Error 416:
     Requested Range Not Satisfiable"), more so with an expired sign-in:
     once more, signed out, one whole file, starting fresh */
  if (r && r.code !== 0 && /HTTP Error 416/i.test(r.err || '')) {
    job.emit('  Instagram refused part of it — trying once more as one whole file');
    try { for (const f of fs.readdirSync(tmp)) fs.rmSync(path.join(tmp, f), { force: true }); } catch (e) {}
    const r2 = await attempt('none', true, '', ['--no-continue', '-f', 'b/bv*+ba']);
    if (r2.code === 0) r = r2;
  }
  if (!file || !fs.existsSync(file)) {
    const any = fs.readdirSync(tmp).find(f => /\.(mp4|webm|mkv|mov)$/i.test(f));
    if (any) file = path.join(tmp, any);
  }
  if (!file || !fs.existsSync(file)) {
    const any = fs.readdirSync(tmp).find(f => /\.(mp4|webm|mkv|mov)$/i.test(f));
    if (any) file = path.join(tmp, any);
  }
  return { r, title, file, caption, posted };
}

/* Instagram (and TikTok) call every post "Video by <name>". A name you can
   tell apart: the caption's opening words, else who posted it and when. */
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const genericTitle = t => !t || /^(video|reel|post|photo|tiktok) by\b/i.test(t);
function niceName(title, caption, posted) {
  if (!genericTitle(title)) return title;
  const words = String(caption || '').split(/\n/)[0]
    .replace(/https?:\/\/\S+/g, ' ').replace(/[#@][\w.]+/g, ' ')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ')
    .split(/\s+/).filter(Boolean);
  let nm = '';
  for (const w of words) { if ((nm + ' ' + w).trim().length > 48) break; nm = (nm + ' ' + w).trim(); }
  nm = nm.replace(/[\s,.;:!-]+$/, '');
  const who = (String(title || '').match(/\bby\s+(\S+)/i) || [])[1] || '';
  const when = posted ? `${MON[+posted.slice(4, 6) - 1]} ${+posted.slice(6)}${posted.slice(0, 4) !== String(new Date().getFullYear()) ? ', ' + posted.slice(0, 4) : ''}` : '';
  if (nm.length >= 4) return nm;
  return [who, when].filter(Boolean).join(' · ') || title || '';
}

/* v4: a reference on a shot (refclip.js) — just start→end of a video, kept
   as an mp4 to watch with sound, and a 3-second GIF from its start for the
   shot card. Files stay in a temp folder; the app reads them in and keeps
   them in its own Library (References), then they're deleted here. */
async function grabSection(job, t, url, start, end, o) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs4-ref-'));
  start = Math.max(0, +start || 0); end = Math.max(0, +end || 0);
  const span = `*${start}-${end > start ? end : 'inf'}`;
  job.emit(`▶ ${url}  (${span.slice(1)} s)`);
  const { r, title, file } = await fetchVideo(job, t, url, tmp, o || {}, { args: ['--download-sections', span, '--force-keyframes-at-cuts'] });
  if (job.stopped) return { ok: false, why: 'Stopped' };
  if (r.code !== 0 || !file) {
    const why = (r.err.match(/ERROR:.*$/m) || [''])[0].replace(/^ERROR:\s*/, '');
    return { ok: false, why: why || 'yt-dlp couldn’t get it', tmp };
  }
  const gif = path.join(tmp, 'ref.gif');
  const g = await job.run(t.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '0', '-t', '3', '-i', file,
    '-filter_complex', `fps=${GIF_FPS},scale='min(${GIF_W},iw)':-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=${GIF_COLOURS}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
    '-loop', '0', gif]);
  return { ok: true, title, clip: file, gif: g.code === 0 && fs.existsSync(gif) ? gif : null, tmp };
}

/* v4: a swipe's cover, made from the video itself (Kris, 2026-12-02: "capture
   the first second or few seconds of the video so we know what it is before
   playing it"). Only the first few seconds are fetched, signed in like any
   grab. Gives a still from about the first second (the card's picture) and
   the first 3 seconds as a small silent mp4 (the preview that plays on the
   card). A photo post has no video: its own picture is taken instead. */
const COVER_W = 540, PREVIEW_W = 360, PREVIEW_SECS = 3;
const COVER_FORMAT = 'bv*[height<=720]/b[height<=720]/bv*/b';
async function grabCover(job, t, url, o) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs4-cover-'));
  const read = f => { try { return fs.existsSync(f) && fs.statSync(f).size > 1500 ? fs.readFileSync(f) : null; } catch (e) { return null; } };
  try {
    const { r, file } = await fetchVideo(job, t, url, tmp, o || {},
      { format: COVER_FORMAT, args: ['--download-sections', `*0-${PREVIEW_SECS + 1}`, '--force-keyframes-at-cuts'] });
    if (job.stopped) return { ok: false, why: 'Stopped' };
    if (r.code !== 0 || !file) {
      const why = (r.err.match(/ERROR:.*$/m) || [''])[0].replace(/^ERROR:\s*/, '');
      /* a photo post or carousel: the page's own picture */
      if (/no video/i.test(r.err) && isSocial(url) && Browser.available()) {
        const pic = await Browser.pagePicture(url).catch(() => null);
        if (pic) return { ok: true, still: pic, photo: true };
      }
      return { ok: false, why: why || 'yt-dlp couldn’t get it', signIn: /sign in|log ?in|cookies|private|rate.?limit/i.test(r.err) };
    }
    const still = path.join(tmp, 'still.jpg'), prev = path.join(tmp, 'preview.mp4');
    const frame = at => job.run(t.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(at), '-i', file,
      '-frames:v', '1', '-vf', `scale='min(${COVER_W},iw)':-2`, '-q:v', '4', still]);
    await frame(1);
    if (!read(still)) await frame(0);       /* shorter than a second */
    await job.run(t.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '0', '-t', String(PREVIEW_SECS), '-i', file, '-an',
      '-vf', `scale='min(${PREVIEW_W},iw)':-2,fps=24`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', prev]);
    const pic = read(still);
    return pic ? { ok: true, still: pic, preview: read(prev) } : { ok: false, why: 'Couldn’t take a frame from it' };
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  }
}

/* a video already grabbed into this library (its manifest names this link and
   holds files) — grabbing a list again skips it rather than fetching it twice */
const sameLink = (a, b) => String(a || '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase() === String(b || '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
function grabbedBefore(outRoot, site, url) {
  const base = path.join(outRoot, safeName(site));
  let names = [];
  try { names = fs.readdirSync(base); } catch (e) { return null; }
  for (const n of names) {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(base, n, 'manifest.json'), 'utf8'));
      if (m && sameLink(m.source, url) && Array.isArray(m.items) && m.items.length) return { dir: path.join(base, n), n: m.items.length };
    } catch (e) { /* not a grab folder */ }
  }
  return null;
}

async function grabVideo(job, t, url, outRoot, o) {
  const site = siteOf(url);
  job.emit(`▶ ${url}`);
  const had = grabbedBefore(outRoot, site, url);
  if (had && !o.regrab) { job.emit(`  already in the Library (${had.n} file${had.n === 1 ? '' : 's'}) — skipped`); return 0; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs3-grab-'));
  const { r, title: rawTitle, file, caption, posted } = await fetchVideo(job, t, url, tmp, o);
  const title = niceName(rawTitle, caption, posted);
  if (job.stopped) return 0;
  if (r.code !== 0 || !file) {
    const why = (r.err.match(/ERROR:.*$/m) || [''])[0];
    job.emit(`  ✗ Couldn't download it${why ? ': ' + why.replace(/^ERROR:\s*/, '') : ''}`);
    if (/no video|there is no video/i.test(r.err) && isSocial(url) && Browser.available()) {
      /* a photo post or carousel: take its pictures the way a page is taken */
      job.emit('  a photo post — taking its pictures instead');
      const g = await Browser.grabPage(job, url, outRoot, o, { safeName, siteOf, pad, writeManifest }).catch(() => null);
      return g ? g.n : 0;
    }
    if (/sign in|login|cookies|rate.?limit|private/i.test(r.err)) job.emit('  Tip: this site wants you signed in. Scan the profile once with Find links and sign in in the window that opens — or pick a browser under settings.');
    return 0;
  }
  /* one folder per video: Instagram calls every reel "Video by <name>", so
     a generic title — or a folder already holding a different video — gets
     the video's own id (its GIFs were overwriting each other's) */
  const vid = videoId(url);
  let page = safeName(title) || safeName(vid) || 'video';
  const taken = d => { try { const m = JSON.parse(fs.readFileSync(path.join(d, 'manifest.json'), 'utf8')); return m && m.source && m.source !== url; } catch (e) { return false; } };
  if (vid && (genericTitle(rawTitle) || !title || taken(path.join(outRoot, safeName(site), page)))) page = safeName(`${title || 'Video'} · ${vid}`);
  const dir = path.join(outRoot, safeName(site), page);
  for (const k of ['gifs', 'images', 'videos']) fs.mkdirSync(path.join(dir, k), { recursive: true });
  job.emit(`  ✓ downloaded “${title || page}” — finding the cuts…`);

  const shots = (await cutTimes(job, t.ffmpeg, file, o)).slice(0, Math.max(1, o.ytMax | 0 || 200));
  if (job.stopped) return 0;
  job.emit(`  ${shots.length} shot${shots.length === 1 ? '' : 's'}`);
  const items = [];
  const what = o.ytWhat || 'both';
  const gifSecs = Math.max(1, Math.min(15, +o.gifSecs || 3));
  const gifMax = Math.max(1, o.gifMax | 0 || 200);
  let gifs = 0, stills = 0;
  for (let i = 0; i < shots.length && !job.stopped; i++) {
    const s = shots[i], len = s.end - s.start;
    const label = `Shot ${i + 1} · ${stamp(s.start)}`;
    if (what !== 'gifs') {
      const name = `still-${pad(i + 1)}.jpg`;
      const at = s.start + Math.min(len / 2, 1.0);
      const r2 = await job.run(t.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', at.toFixed(2), '-i', file,
        '-frames:v', '1', '-vf', `scale='min(${STILL_W},iw)':-2`, '-q:v', '3', path.join(dir, 'images', name)]);
      if (r2.code === 0) { stills++; items.push({ file: 'images/' + name, label, link: url, order: i * 2 }); }
    }
    if (what !== 'stills' && gifs < gifMax && len >= MIN_SHOT) {
      const name = `gif-${pad(i + 1)}.gif`;
      const d = o.gifMode === 'span' ? gifSecs : Math.min(gifSecs, len);
      const r3 = await job.run(t.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', s.start.toFixed(2), '-t', d.toFixed(2), '-i', file,
        '-filter_complex', `fps=${GIF_FPS},scale='min(${GIF_W},iw)':-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=${GIF_COLOURS}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
        '-loop', '0', path.join(dir, 'gifs', name)]);
      if (r3.code === 0) { gifs++; items.push({ file: 'gifs/' + name, label, link: url, order: i * 2 + 1 }); }
    }
    if ((i + 1) % 10 === 0) job.emit(`  … ${i + 1} of ${shots.length} shots`);
  }
  if (o.keepVideo && !job.stopped) {
    const name = 'video.mp4';
    try { fs.copyFileSync(file, path.join(dir, 'videos', name)); items.push({ file: 'videos/' + name, label: 'Whole video', link: url, order: -1 }); } catch (e) { /* skip */ }
  }
  for (const k of ['gifs', 'images', 'videos']) { try { if (!fs.readdirSync(path.join(dir, k)).length) fs.rmdirSync(path.join(dir, k)); } catch (e) {} }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  writeManifest(dir, { site: safeName(site), page, title, caption: String(caption || '').slice(0, 2000), posted, source: url, grabbedAt: new Date().toISOString(), items });
  /* grabbed again under a new name (a caption instead of "Video by …"): the old folder goes, so it isn't there twice */
  if (had && had.dir !== dir && items.length && !job.stopped) { try { fs.rmSync(had.dir, { recursive: true, force: true }); job.emit('  replaced the earlier copy'); } catch (e) {} }
  job.emit(`  ✓ ${stills} still${stills === 1 ? '' : 's'}, ${gifs} GIF${gifs === 1 ? '' : 's'}${o.keepVideo ? ', the video' : ''} → ${dir}`);
  return items.length;
}

/* ---------------------------------------------------------------- pages */
async function fetchText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,*/*' }, redirect: 'follow' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return { html: await r.text(), url: r.url || url };
}
const decode = s => String(s).replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&#47;/g, '/').replace(/&quot;/g, '"');
function mediaOn(html, base) {
  const out = new Map();
  const add = (u, kind) => {
    if (!u || /^data:|^blob:|^javascript:/i.test(u)) return;
    let abs; try { abs = new URL(decode(u.trim()), base).href; } catch (e) { return; }
    const k = kind || kindOfUrl(abs);
    if (k && !out.has(abs)) out.set(abs, k);
  };
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = /\s(?:data-src|data-original|src)\s*=\s*["']([^"']+)["']/i.exec(tag);
    const set = /\ssrcset\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (set) {
      /* the widest picture in the set */
      const best = set[1].split(',').map(x => x.trim().split(/\s+/)).sort((a, b) => (parseFloat(b[1]) || 0) - (parseFloat(a[1]) || 0))[0];
      if (best) add(best[0], kindOfUrl(best[0]) || 'image');
    } else if (src) add(src[1], kindOfUrl(src[1]) || 'image');
  }
  for (const m of html.matchAll(/<(?:video|source)\b[^>]*\ssrc\s*=\s*["']([^"']+)["']/gi)) add(m[1], kindOfUrl(m[1]) || 'video');
  for (const m of html.matchAll(/<meta\b[^>]*(?:og:image|og:video|twitter:image)[^>]*content\s*=\s*["']([^"']+)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/<a\b[^>]*\shref\s*=\s*["']([^"']+\.(?:gif|mp4|webm|jpe?g|png|webp)(?:\?[^"']*)?)["']/gi)) add(m[1]);
  return [...out.entries()].map(([url, kind]) => ({ url, kind }));
}
function linksOn(html, base) {
  const out = new Map();
  for (const m of html.matchAll(/<a\b[^>]*\shref\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(decode(m[1]), base); } catch (e) { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    const txt = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!out.has(u.href)) out.set(u.href, txt);
  }
  return [...out.entries()].map(([url, title]) => ({ url, title }));
}
const titleOf = html => decode(((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '').replace(/\s+/g, ' ').trim());

async function download(url, file, referer) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Referer': referer || url }, redirect: 'follow' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const len = +r.headers.get('content-length') || 0;
  if (len > MAX_FILE_BYTES) throw new Error('too big');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 2048) throw new Error('too small');
  fs.writeFileSync(file, buf);
  return { type: r.headers.get('content-type') || '', bytes: buf.length };
}

async function grabPage(job, t, url, outRoot, o) {
  job.emit(`▶ ${url}`);
  /* inside the app: read the page in a real browser window (scripts, lazy
     pictures, infinite scroll, Cloudflare's check, popups with bigger GIFs) */
  if (Browser.available()) {
    const r = await Browser.grabPage(job, url, outRoot, o, { safeName, siteOf, pad, writeManifest });
    if (r && r.n === 0 && t.ytdlp && t.ffmpeg && !job.stopped) { job.emit('  no pictures on the page itself — trying it as a video'); return grabVideo(job, t, url, outRoot, o); }
    if (r && o.follow && !job.stopped) {
      const host = siteOf(r.url || url);
      const more = [...new Set(r.links.map(l => l.url.split('#')[0]))].filter(u => siteOf(u) === host && u !== (r.url || url) && !kindOfUrl(u)).slice(0, Math.max(1, o.maxPages | 0 || 20));
      job.emit(`  following ${more.length} page${more.length === 1 ? '' : 's'} on ${host}`);
      let n = r.n;
      for (const u of more) { if (job.stopped) break; n += await grabPage(job, t, u, outRoot, { ...o, follow: false }); }
      return n;
    }
    return r ? r.n : 0;
  }
  let page;
  try { page = await fetchText(url); } catch (e) { job.emit(`  ✗ Couldn't open the page: ${e.message}`); return 0; }
  const title = titleOf(page.html);
  const media = mediaOn(page.html, page.url).slice(0, MAX_PAGE_FILES);
  if (!media.length) {
    if (t.ytdlp && t.ffmpeg) { job.emit('  no pictures on the page itself — trying it as a video'); return grabVideo(job, t, url, outRoot, o); }
    job.emit('  ✗ No pictures, GIFs or clips found on that page'); return 0;
  }
  const site = siteOf(page.url);
  const pname = safeName(title) || safeName(new URL(page.url).pathname.split('/').filter(Boolean).pop()) || 'page';
  const dir = path.join(outRoot, safeName(site), pname);
  const items = [];
  const counts = { gif: 0, video: 0, image: 0 };
  for (let i = 0; i < media.length && !job.stopped; i++) {
    const m = media[i];
    const sub = m.kind === 'gif' ? 'gifs' : m.kind === 'video' ? 'videos' : 'images';
    let ext = (/\.([a-z0-9]{2,5})(?:$|\?)/i.exec(new URL(m.url).pathname) || [])[1] || (m.kind === 'gif' ? 'gif' : m.kind === 'video' ? 'mp4' : 'jpg');
    ext = ext.toLowerCase();
    const name = `${pad(i + 1)}-${safeName(path.basename(new URL(m.url).pathname, '.' + ext)).slice(0, 40) || m.kind}.${ext}`;
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
    try {
      await download(m.url, path.join(dir, sub, name), page.url);
      counts[m.kind]++;
      items.push({ file: sub + '/' + name, label: '', link: m.url, order: i });
    } catch (e) { /* skipped: icons, broken, too big */ }
  }
  if (!items.length) { job.emit('  ✗ Nothing on that page could be downloaded'); return 0; }
  writeManifest(dir, { site: safeName(site), page: pname, title, source: page.url, grabbedAt: new Date().toISOString(), items });
  job.emit(`  ✓ ${counts.gif} GIFs, ${counts.video} clips, ${counts.image} pictures → ${dir}`);
  if (o.follow) {
    const host = siteOf(page.url);
    const more = linksOn(page.html, page.url).filter(l => siteOf(l.url) === host && l.url !== page.url).slice(0, Math.max(1, o.maxPages | 0 || 20));
    job.emit(`  following ${more.length} page${more.length === 1 ? '' : 's'} on ${host}`);
    for (const l of more) { if (job.stopped) break; await grabPage(job, t, l.url, outRoot, { ...o, follow: false }); }
  }
  return items.length;
}

/* ---------------------------------------------------------------- entry points */
async function grab(job, t, links, outRoot, o) {
  let n = 0, ok = 0;
  for (const url of links) {
    if (job.stopped) break;
    const got = (isVideoLink(url) || kindOfUrl(url) === 'video') && t.ytdlp && t.ffmpeg
      ? await grabVideo(job, t, url, outRoot, o)
      : await grabPage(job, t, url, outRoot, o);
    if (got) ok++;
    n += got;
  }
  job.emit(`Done: ${n} file${n === 1 ? '' : 's'} from ${ok} of ${links.length} link${links.length === 1 ? '' : 's'}.`);
  return ok ? 0 : 1;
}

const BROWSERS = { firefox: 'Firefox', chrome: 'Chrome', edge: 'Edge' };
/* v4: "use Firefox's sign-in" (or Chrome's, Edge's) for scans too: yt-dlp
   reads that browser's cookies; the site's go into the app's window */
async function browserSignIn(job, t, url, browser) {
  const name = BROWSERS[browser];
  if (!name) return false;
  if (!t.ytdlp) { job.emit(`  Using ${name}'s sign-in needs yt-dlp — press “Install yt-dlp and ffmpeg”. Using the app's own sign-in instead.`); return false; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs4-jar-'));
  const jar = path.join(tmp, 'cookies.txt');
  try {
    /* a link that goes nowhere: yt-dlp still reads the browser and writes the file */
    const r = await job.run(t.ytdlp, ['--cookies-from-browser', browser, '--cookies', jar, '--simulate', '--no-warnings', 'http://127.0.0.1:9/']);
    const text = fs.existsSync(jar) ? fs.readFileSync(jar, 'utf8') : '';
    const n = await Browser.importCookies(url, text);
    const site = siteOf(url).replace(/^www\./, '');
    if (n && await Browser.isSignedIn(url)) {
      job.emit(`  ✓ using ${name}'s sign-in for ${site}`); return true;
    }
    const err = String((r && r.err) || '');
    if (/decrypt|dpapi|app.?bound/i.test(err)) job.emit(`  ✗ ${name} keeps its sign-ins locked away, so they can't be borrowed. Use “Paste a sign-in…” next to Signed-in sites (copy it from ${name} once), or Firefox's.`);
    else if (/could not copy|database is locked|permission/i.test(err)) job.emit(`  ✗ ${name} has its sign-ins open — close ${name} and scan again, or use Firefox.`);
    else if (/could not find|not find .*profile|no such file/i.test(err)) job.emit(`  ✗ ${name} isn't set up on this computer.`);
    else job.emit(`  ✗ Not signed in to ${site} in ${name} — sign in there, or in the app's own window.`);
    return false;
  } catch (e) { return false; } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {} }
}

async function scan(job, t, url, max, link, o = {}) {
  job.emit(`Looking for links on ${url}…`);
  if (isSocial(url) && !postLink(url) && Browser.available() && o.cookies && o.cookies !== 'none' && !(await Browser.isSignedIn(url).catch(() => false)))
    await browserSignIn(job, t, url, o.cookies);
  /* v4: a profile on Instagram, TikTok, X… — yt-dlp can't list those, and a
     plain look at the page signed out sees only its login wall. Open it in
     the app's window (signing in once if asked), scroll, keep posts and reels. */
  if (isSocial(url) && !postLink(url) && Browser.available()) {
    const list = await Browser.postLinks(job, url, postLink, max);
    if (!list) { job.emit('✗ The page couldn’t be opened'); return 1; }
    for (const l of list) link({ url: l.url, title: l.title || l.url.replace(/^https:\/\/(www\.)?/, ''), kind: l.kind, thumb: l.thumb || '' });
    job.emit(list.length ? `${list.length} post${list.length === 1 ? '' : 's'} and reel${list.length === 1 ? '' : 's'} found`
      : 'No posts found — is the profile private, or did the sign-in not finish?');
    return list.length ? 0 : 1;
  }
  if (isVideoLink(url) && t.ytdlp) {
    let n = 0;
    await job.run(t.ytdlp, ['--flat-playlist', '--playlist-end', String(max), '--print', '@@L %(url)s\t%(title)s', url], l => {
      if (!l.startsWith('@@L ')) return;
      const [u, title] = l.slice(4).split('\t');
      if (/^https?:/.test(u)) { n++; link({ url: u, title: title && title !== 'NA' ? title : u, kind: 'video' }); }
    });
    if (n) { job.emit(`${n} video link${n === 1 ? '' : 's'} found`); return 0; }
  }
  if (Browser.available()) {
    const p = await Browser.pageLinks(job, url);
    if (!p) { job.emit('✗ The page couldn’t be opened'); return 1; }
    const host = siteOf(p.url || url);
    const seen = new Set();
    let n = 0;
    for (const it of p.items) {
      const u = it.src;
      if (n >= max || !u || seen.has(u) || !(kindOfUrl(u) === 'gif' || kindOfUrl(u) === 'video' || /\.webp(\?|$)/i.test(u))) continue;
      seen.add(u); n++; link({ url: u, title: it.title || u.split('/').pop(), kind: kindOfUrl(u) || 'gif' });
    }
    for (const l of p.links) {
      const u = l.url.split('#')[0];
      if (n >= max || seen.has(u) || !(siteOf(u) === host || isVideoLink(u))) continue;
      /* on a social site, its own links (Log In, Sign Up, Explore) aren't videos */
      const post = isSocial(u) ? postLink(u) : null;
      if (isSocial(u) && !post) continue;
      seen.add(u); n++; link({ url: post ? post.url : u, title: l.title || u, kind: post ? post.kind : (isVideoLink(u) ? 'video' : 'page') });
    }
    job.emit(`${n} link${n === 1 ? '' : 's'} found`);
    return 0;
  }
  try {
    const p = await fetchText(url);
    const host = siteOf(p.url);
    const media = mediaOn(p.html, p.url).filter(m => m.kind !== 'image');
    const pages = linksOn(p.html, p.url).filter(l => siteOf(l.url) === host || isVideoLink(l.url));
    let n = 0;
    for (const m of media) { if (n >= max) break; n++; link({ url: m.url, title: m.url.split('/').pop(), kind: m.kind }); }
    for (const l of pages) { if (n >= max) break; n++; link({ url: l.url, title: l.title || l.url, kind: isVideoLink(l.url) ? 'video' : 'page' }); }
    job.emit(`${n} link${n === 1 ? '' : 's'} found`);
    return 0;
  } catch (e) { job.emit('✗ ' + e.message); return 1; }
}

/* install yt-dlp (winget brings ffmpeg with it) */
async function setup(job, t) {
  if (process.platform === 'linux') { job.emit('On Linux Mint: open a terminal and run   sudo apt install ffmpeg pipx && pipx install yt-dlp   then press Check again.'); return 1; }
  if (process.platform !== 'win32') { job.emit('Install yt-dlp and ffmpeg with your package manager (brew install yt-dlp ffmpeg), then press Check again.'); return 1; }
  if (!t.winget) { job.emit('winget (App Installer) isn\'t on this PC. Install “App Installer” from the Microsoft Store, or get yt-dlp from github.com/yt-dlp/yt-dlp and ffmpeg from ffmpeg.org.'); return 1; }
  const steps = [];
  if (!t.ytdlp) steps.push('yt-dlp.yt-dlp');
  if (!t.ffmpeg) steps.push('yt-dlp.FFmpeg');
  let code = 0;
  for (const id of steps) {
    job.emit(`Installing ${id} with winget…`);
    const r = await job.run(t.winget, ['install', '-e', '--id', id, '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'], l => {
      if (/[a-z]/i.test(l) && !/^[\s\-\\|/█▒]+$/.test(l)) job.emit('  ' + l.trim());
    });
    if (r.code !== 0) code = r.code;
  }
  return code;
}

module.exports = { grabbedBefore, niceName, Browser, tools, grab, grabSection, grabCover, PREVIEW_SECS, scan, setup, makeJob, isVideoLink, isSocial, postLink, mediaOn, cutTimes, cutsFrom, sceneScores, videoId, BUILD, SCENE, GIF_FPS, GIF_W, MIN_SHOT };
/* tests: forget that yt-dlp was already updated this run */
module.exports._resetFreshen = () => { freshened = null; };
