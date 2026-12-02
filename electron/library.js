/* Creator Studio 3 — the Library's laptop half.

   The Library keeps GIFs, clips and stills. On the phone they live inside the
   app. On the laptop it can also show folders on disk, the way Shotline does:
   ~/Shot Library (<library>/<site>/<page>/{gifs,videos,images} + manifest.json)
   and any folder you add. This file reads those folders with Shotline's rules,
   serves their files to the page (cs3lib://), moves deleted ones into
   _Deleted, copies a board into a folder, and runs Shot Library's grabber.

   Rules carried over from Shotline's library.rs / grab.rs; see MECHANICS.md. */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const Builtin = require('./grab-builtin');

const home = () => process.env.SHOT_LIBRARY_HOME || os.homedir();
const defaultRoot = () => path.join(home(), 'Shot Library');

/* folders the page may read from: Shot Library plus whatever it told us */
const roots = new Set();
const allowed = file => {
  const f = path.resolve(file).toLowerCase();
  return [defaultRoot(), ...roots].some(r => {
    const base = path.resolve(r).toLowerCase();
    return f === base || f.startsWith(base + path.sep);
  });
};

const { kindOf, animatedWebp, scanRoot } = require('./libscan');

const isDir = p => { try { return !!p && fs.statSync(p).isDirectory(); } catch (e) { return false; } };
const inside = (a, b) => {
  const x = path.resolve(a).toLowerCase(), y = path.resolve(b).toLowerCase();
  return x === y || x.startsWith(y + path.sep) || y.startsWith(x + path.sep);
};

/* v4: every folder the Library reads. A folder can have a copy (on this computer,
   say, for one on the NAS): when the folder can't be reached its copy is read
   in its place, under the folder's own name. */
function scanAll(list, mirrors) {
  roots.clear();
  const out = { items: [], pages: [], roots: [], errors: [], fallback: [] };
  const all = [defaultRoot(), ...(list || [])].filter((r, i, a) => r && a.indexOf(r) === i);
  const copies = mirrors && typeof mirrors === 'object' ? mirrors : {};
  for (const r of all) {
    const copy = typeof copies[r] === 'string' && copies[r] && !inside(copies[r], r) ? copies[r] : '';
    if (copy && isDir(copy)) roots.add(copy);
    let from = r;
    if (!isDir(r)) {
      if (copy && isDir(copy)) { from = copy; out.fallback.push({ root: r, copy }); }
      else { if (r !== defaultRoot()) out.errors.push('No folder at ' + r); continue; }
    }
    roots.add(from);
    out.roots.push(r);
    try { const s = scanRoot(from, r); out.items.push(...s.items); out.pages.push(...s.pages); }
    catch (err) { out.errors.push(r + ': ' + err.message); }
  }
  return out;
}

/* v4: keep a copy of a folder. New and changed files go across (same size and
   not newer = already there). Nothing in the copy is ever deleted, so losing
   or emptying one side can't empty the other. */
const COPY_SKIP = ['_Deleted', '_logs'];
async function mirrorCopy(from, to, onStep) {
  if (!isDir(from)) throw new Error('No folder at ' + from);
  if (inside(from, to)) throw new Error('The copy can’t be inside the folder (or the other way round)');
  const fsp = fs.promises;
  const st = { copied: 0, same: 0, failed: 0, bytes: 0, errors: [] };
  let seen = 0;
  async function dir(src, dst, depth) {
    if (depth > 12) return;
    let entries = [];
    try { entries = await fsp.readdir(src, { withFileTypes: true }); } catch (e) { st.failed++; st.errors.push(src + ': ' + e.message); return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name.endsWith('.cs4part') || (depth === 0 && COPY_SKIP.includes(e.name))) continue;
      const a = path.join(src, e.name), b = path.join(dst, e.name);
      if (e.isDirectory()) { await dir(a, b, depth + 1); continue; }
      if (!e.isFile()) continue;
      try {
        const sa = await fsp.stat(a);
        let sb = null;
        try { sb = await fsp.stat(b); } catch (err) { sb = null; }
        if (sb && sb.size === sa.size && sa.mtimeMs - sb.mtimeMs < 2000) st.same++;
        else {
          await fsp.mkdir(dst, { recursive: true });
          const part = b + '.cs4part';
          await fsp.copyFile(a, part);
          await fsp.rename(part, b);
          /* keep the time where the share allows it (some SMB mounts don't) */
          try { await fsp.utimes(b, sa.atime, sa.mtime); } catch (err) { /* the size check still works */ }
          st.copied++; st.bytes += sa.size;
        }
      } catch (err) {
        st.failed++;
        if (st.errors.length < 20) st.errors.push(a + ': ' + err.message);
      }
      if (onStep && ++seen % 50 === 0) onStep(st);
    }
  }
  await fsp.mkdir(to, { recursive: true });
  await dir(from, to, 0);
  return st;
}

/* the safe name library.rs gives a folder or file */
const safeName = s => String(s || '').replace(/[\u0000-\u001f\\/:*?"<>|]/g, ' ').split(/\s+/).filter(Boolean).join(' ').slice(0, 120);

function serve(req, net) {
  try {
    const u = new URL(req.url);
    const abs = decodeURIComponent(u.pathname.replace(/^\//, ''));
    if (!abs || !allowed(abs) || !fs.existsSync(abs)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(abs).toString(), { headers: req.headers });
  } catch (e) {
    return new Response('Bad request', { status: 400 });
  }
}

/* ---------------------------------------------------------- the grabber (grab.rs) */
function findNode() {
  const exe = process.platform === 'win32' ? 'node.exe' : 'node';
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(d, exe);
    if (d && fs.existsSync(p)) return p;
  }
  for (const p of ['C:\\Program Files\\nodejs\\node.exe', '/usr/local/bin/node', '/usr/bin/node', '/opt/homebrew/bin/node']) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const isGrabRoot = p => !!p && fs.existsSync(path.join(p, 'grabber', 'grab.mjs'));
const isSetUp = p => fs.existsSync(path.join(p, 'node_modules', 'playwright'));
function findGrabber(setting) {
  if (setting && isGrabRoot(setting.trim())) return setting.trim();
  const c = [path.join(home(), 'Documents', 'Craft Anything', 'eyecannndy-com', 'app'),
             path.join(defaultRoot(), 'grabber-kit'),
             path.join(process.cwd(), 'grabber-kit')];
  return c.find(p => isGrabRoot(p) && isSetUp(p)) || c.find(isGrabRoot) || null;
}

let job = null;

function wire({ ipcMain, dialog, shell, net, getWin }) {
  module.exports.serve = req => serve(req, net);
  const send = (ch, v) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send(ch, v); };

  ipcMain.handle('cs3:lib-home', () => ({ path: defaultRoot(), exists: fs.existsSync(defaultRoot()) }));

  ipcMain.handle('cs3:lib-scan', (e, list, mirrors) => scanAll(list, mirrors));

  /* copy each folder into its copy, one after another */
  let copying = false;
  ipcMain.handle('cs3:lib-mirror', async (e, pairs) => {
    if (copying) return { ok: false, why: 'A copy is already running' };
    copying = true;
    const results = [];
    try {
      for (const [from, to] of (Array.isArray(pairs) ? pairs : [])) {
        if (!from || !to) continue;
        if (!isDir(from)) { results.push({ from, to, skipped: 'not reachable' }); continue; }
        roots.add(to);
        try {
          const st = await mirrorCopy(from, to, s => send('cs3:lib-mirror-step', Object.assign({ from, to }, s)));
          results.push(Object.assign({ from, to }, st));
        } catch (err) { results.push({ from, to, error: err.message }); }
      }
    } finally { copying = false; }
    send('cs3:lib-mirror-done', results);
    return { ok: true, results };
  });

  ipcMain.handle('cs3:lib-pick-folder', async () => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openDirectory'], defaultPath: home() });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('cs3:lib-open', (e, target) => {
    const t = String(target || '');
    if (/^https?:\/\//i.test(t)) return shell.openExternal(t);
    if (allowed(t)) return shell.openPath(t);
    return 'not allowed';
  });

  /* "delete" moves into Shot Library/_Deleted, keeping the folders (library.rs trash) */
  /* v4: a frame from another device (frameget.js), saved into this computer's
     Shot Library at its path there — <library>/<video>/… — from bytes the
     page has, or straight from a link (nastime's Shot Library). Never
     overwrites a different file: that one gets " (2)". */
  ipcMain.handle('cs3:lib-save', async (e, o) => {
    try {
      const parts = String((o && o.path) || '').replace(/\\/g, '/').split('/')
        .filter(x => x && x !== '.' && x !== '..').map(x => safeName(x));
      if (!parts.length || !kindOf(parts[parts.length - 1])) return { ok: false, why: 'Not a GIF, clip or picture' };
      const root = path.resolve(defaultRoot());
      let abs = path.join(root, ...parts);
      if (!abs.startsWith(root + path.sep)) return { ok: false, why: 'Outside the Shot Library' };
      let buf;
      if (o.url) {
        if (!/^https?:\/\//i.test(o.url)) return { ok: false, why: 'Bad link' };
        const r = await net.fetch(o.url, { cache: 'no-store' });
        if (!r.ok) return { ok: false, why: 'answered ' + r.status };
        buf = Buffer.from(await r.arrayBuffer());
      } else buf = Buffer.from(o.data || []);
      if (!buf.length) return { ok: false, why: 'Empty' };
      if (fs.existsSync(abs)) {
        if (fs.statSync(abs).size === buf.length) return { ok: true, path: parts.join('/'), same: true };
        const ext = path.extname(abs), stem = abs.slice(0, -ext.length || undefined);
        let n = 2; while (fs.existsSync(`${stem} (${n})${ext}`)) n++;
        abs = `${stem} (${n})${ext}`;
      }
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs + '.cs4part', buf);
      fs.renameSync(abs + '.cs4part', abs);
      return { ok: true, path: path.relative(root, abs).split(path.sep).join('/') };
    } catch (err) { return { ok: false, why: err.message }; }
  });
  /* nastime's Shot Library list, read outside the page (no CORS, no mixed content) */
  ipcMain.handle('cs3:lib-fetchjson', async (e, url) => {
    try {
      if (!/^https?:\/\//i.test(String(url))) return null;
      const r = await net.fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch (err) { return null; }
  });

  ipcMain.handle('cs3:lib-trash', (e, list) => {
    let n = 0;
    const deleted = path.join(defaultRoot(), '_Deleted');
    for (const it of (list || [])) {
      const abs = path.join(it.root, ...String(it.path).split('/'));
      if (!allowed(abs) || !fs.existsSync(abs)) continue;
      const sub = path.resolve(it.root) === path.resolve(defaultRoot()) ? '' : safeName(path.basename(it.root));
      const dest = path.join(deleted, sub, ...String(it.path).split('/'));
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        try { fs.renameSync(abs, dest); } catch (err) { fs.copyFileSync(abs, dest); fs.unlinkSync(abs); }
        n++;
      } catch (err) { /* left where it was */ }
    }
    return n;
  });

  /* a board as a folder: Shot Library/_Boards/<group>/<board> (ui_lib.rs "Make folder") */
  ipcMain.handle('cs3:lib-board-folder', (e, o) => {
    const dest = path.join(defaultRoot(), '_Boards', safeName(o.group) || 'Other', safeName(o.name) || 'Board');
    fs.mkdirSync(dest, { recursive: true });
    let n = 0;
    for (const f of (o.files || [])) {
      try {
        if (f.abs) {
          if (!allowed(f.abs) || !fs.existsSync(f.abs)) continue;
          fs.copyFileSync(f.abs, path.join(dest, safeName(f.name) || path.basename(f.abs)));
        } else if (f.b64) {
          fs.writeFileSync(path.join(dest, safeName(f.name) || 'file'), Buffer.from(f.b64, 'base64'));
        } else continue;
        n++;
      } catch (err) { /* skip that one */ }
    }
    shell.openPath(dest);
    return { n, dest };
  });

  /* Shotline's own plan and the boards Shot Library shares */
  ipcMain.handle('cs3:lib-shotline', () => {
    const read = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } };
    const plan = read(path.join(defaultRoot(), '_Shotline', 'plan.json'));
    const boards = read(path.join(defaultRoot(), '_boards.json'));
    return { templates: (plan && plan.templates) || [], boards: (boards && boards.boards) || [] };
  });

  /* An outside grabber kit (grab.mjs) is used only when one is set up; otherwise
     the grabber built into the app (grab-builtin.js: yt-dlp + ffmpeg). */
  const kitReady = setting => { const root = findGrabber(setting); return root && isSetUp(root) && findNode() ? root : null; };
  /* v4: what the grab is doing, kept here (not in the page), so leaving the
     Library and coming back still shows it — its log, its links, and Stop. */
  const gstate = { running:false, mode:'', what:'', startedAt:0, endedAt:0, code:null, stopped:false, lines:[], links:[] };
  const gsend = (ch, v) => {
    if(ch === 'cs3:grab-line'){ gstate.lines.push(String(v)); if(gstate.lines.length > 500) gstate.lines.splice(0, gstate.lines.length - 500); }
    else if(ch === 'cs3:grab-link' && gstate.links.length < 3000) gstate.links.push(v);
    send(ch, v);
  };
  const gstart = o => Object.assign(gstate, { running:true, mode:o.mode || 'grab', startedAt:Date.now(), endedAt:0, code:null, stopped:false, lines:[], links:[],
    what: o.mode === 'scan' ? String(o.url || '') : o.mode === 'setup' ? 'setting up the grabber' : `${(o.links || []).length} link${(o.links || []).length === 1 ? '' : 's'}` });
  const gdone = code => { Object.assign(gstate, { running:false, endedAt:Date.now(), code }); send('cs3:grab-done', { code }); };
  ipcMain.handle('cs3:grab-status', () => JSON.parse(JSON.stringify(gstate)));
  ipcMain.handle('cs3:grab-find', (e, setting) => {
    const kit = kitReady(setting);
    const t = Builtin.tools();
    return { root: kit || (t.ytdlp && t.ffmpeg ? 'built in' : null), setUp: kit ? true : !!(t.ytdlp && t.ffmpeg), node: kit ? findNode() : true,
      builtin: !kit, ytdlp: t.ytdlp, ffmpeg: t.ffmpeg, winget: !!t.winget, out: defaultRoot(), build: Builtin.BUILD || '', exe: process.execPath };
  });

  /* v4: a sign-in copied from another browser (Chrome's can't be read directly) */
  ipcMain.handle('cs3:grab-signin', async (e, o) => {
    try { return await Builtin.Browser.pasteSignIn(String(o && o.url || ''), String(o && o.text || '')); }
    catch (err) { return { n: 0, signedIn: false, why: err.message }; }
  });
  ipcMain.handle('cs3:grab-signedin', async (e, url) => {
    try { return await Builtin.Browser.isSignedIn(String(url || '')); } catch (err) { return false; }
  });

  /* v4: swipe covers from the video itself (swipecovers.js): one at a time,
     a still and a 3-second preview */
  let coverBusy = false;
  ipcMain.handle('cs4:cover-grab', async (e, o) => {
    if (coverBusy) return { ok: false, why: 'busy', busy: true };
    const t = Builtin.tools();
    if (!(t.ytdlp && t.ffmpeg)) return { ok: false, why: 'yt-dlp isn’t installed yet', noTools: true };
    coverBusy = true;
    const job = Builtin.makeJob(() => {});
    try { return await Builtin.grabCover(job, t, String(o && o.url || ''), { cookies: o && o.cookies }); }
    catch (err) { return { ok: false, why: err.message }; }
    finally { coverBusy = false; }
  });

  /* v4: Pull my saves (Swipe → Import): your saved video links from
     Facebook, Instagram or TikTok, read from the site in the app's window */
  let savesJob = null;
  ipcMain.handle('cs4:saves-pull', async (e, o) => {
    if (savesJob) return { ok: false, why: 'Already pulling saves — one site at a time' };
    if (!Builtin.Browser.available()) return { ok: false, why: 'Only the Windows/Linux app can do this' };
    savesJob = Builtin.makeJob(l => send('cs4:saves-line', String(l)));
    try { return await Builtin.Browser.savedLinks(savesJob, String(o && o.site || ''), { handle: o && o.handle, max: o && o.max }); }
    catch (err) { return { ok: false, why: err.message }; }
    finally { savesJob = null; }
  });
  ipcMain.handle('cs4:saves-stop', () => { if (savesJob) savesJob.stop(); return true; });

  /* v4: a reference's section, for a shot (refclip.js): the mp4 and a
     3-second GIF come back as bytes, and the temp files go */
  let refBusy = false;
  ipcMain.handle('cs4:ref-grab', async (e, o) => {
    if (refBusy) return { ok: false, why: 'Already grabbing a reference — one at a time' };
    const t = Builtin.tools();
    if (!(t.ytdlp && t.ffmpeg)) return { ok: false, why: 'yt-dlp isn’t installed yet — open the Grabber and press “Install yt-dlp and ffmpeg”' };
    refBusy = true;
    const lines = [];
    const b = Builtin.makeJob(l => { lines.push(l); try { e.sender.send('cs4:ref-line', l); } catch (err) {} });
    let res;
    try { res = await Builtin.grabSection(b, t, String(o && o.url || ''), +(o && o.start) || 0, +(o && o.end) || 0, { cookies: o && o.cookies }); }
    catch (err) { res = { ok: false, why: err.message }; }
    refBusy = false;
    const out = { ok: !!res.ok, why: res.why || '', title: res.title || '', lines: lines.slice(-12) };
    if (res.ok) {
      try { out.clip = fs.readFileSync(res.clip); } catch (err) { out.ok = false; out.why = 'The download went missing'; }
      try { if (res.gif) out.gif = fs.readFileSync(res.gif); } catch (err) { /* no gif */ }
    }
    if (res.tmp) { try { fs.rmSync(res.tmp, { recursive: true, force: true }); } catch (err) {} }
    return out;
  });

  ipcMain.handle('cs3:grab-run', (e, o) => {
    if (job) return { ok: false, why: 'A grab is already running' };
    if (!kitReady(o.setting)) {
      const t = Builtin.tools();
      const wantsVideo = o.mode === 'grab' ? (o.links || []).some(Builtin.isVideoLink) : o.mode === 'scan' && Builtin.isVideoLink(o.url || '');
      if (wantsVideo && !(t.ytdlp && t.ffmpeg))
        return { ok: false, why: 'yt-dlp isn’t installed yet — press “Install yt-dlp and ffmpeg”' };
      gstart(o);
      const b = Builtin.makeJob(l => gsend('cs3:grab-line', l));
      job = { kill: () => { gstate.stopped = true; b.stop(); } };
      let work;
      if (o.mode === 'setup') work = Builtin.setup(b, t);
      else if (o.mode === 'scan') work = Builtin.scan(b, t, o.url, Math.max(1, Math.min(2000, o.max | 0 || 200)), l => gsend('cs3:grab-link', l), { cookies: o.cookies });
      else {
        const s = o.opts || {};
        const out = s.out ? (path.isAbsolute(s.out) ? s.out : path.join(defaultRoot(), safeName(s.out))) : defaultRoot();
        fs.mkdirSync(out, { recursive: true });
        roots.add(out);
        work = Builtin.grab(b, t, (o.links || []).filter(l => /^https?:\/\//i.test(l)), out, s);
      }
      Promise.resolve(work).catch(err => { gsend('cs3:grab-line', '✗ ' + err.message); return 1; })
        .then(code => { job = null; gdone(b.stopped ? 1 : (code | 0)); });
      return { ok: true, builtin: true, build: Builtin.BUILD || '' };
    }
    const root = findGrabber(o.setting);
    const node = findNode();
    if (!root || !node) return { ok: false, why: !node ? 'Node.js was not found' : 'The grabber was not found' };
    let program = node, args;
    const script = path.join(root, 'grabber', 'grab.mjs');
    if (o.mode === 'setup') {
      program = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      args = ['install', '--no-audit', '--no-fund'];
    } else if (o.mode === 'scan') {
      args = [script, '--scan', '--scan-max', String(Math.max(1, Math.min(2000, o.max | 0 || 200))), o.url];
    } else {
      const s = o.opts || {};
      const out = s.out ? (path.isAbsolute(s.out) ? s.out : path.join(defaultRoot(), safeName(s.out))) : defaultRoot();
      args = [script, '--out', out];
      if (s.follow) args.push('--follow', '--max', String(Math.max(1, Math.min(500, s.maxPages | 0 || 20))));
      args.push('--yt-every', String(Math.max(0, Math.min(600, +s.ytEvery || 0))),
        '--yt-max', String(Math.max(1, Math.min(10000, s.ytMax | 0 || 200))),
        '--yt-sens', s.ytSens || 'normal', '--yt-mode', s.ytMode || 'download',
        '--yt-what', s.ytWhat || 'both', '--gif-secs', String(Math.max(0, Math.min(15, +s.gifSecs || 3))),
        '--gif-mode', s.gifMode || 'shot', '--gif-max', String(Math.max(1, Math.min(5000, s.gifMax | 0 || 200))));
      if (!s.keepVideo) args.push('--no-video');
      args.push(...(o.links || []).filter(l => /^https?:\/\//i.test(l)));
      roots.add(out);
    }
    const env = Object.assign({}, process.env, { PATH: path.dirname(node) + path.delimiter + (process.env.PATH || '') });
    try {
      job = spawn(program, args, { cwd: root, env, shell: o.mode === 'setup' && process.platform === 'win32' });
      gstart(o);
    } catch (err) {
      job = null;
      return { ok: false, why: err.message };
    }
    const lines = stream => {
      let buf = '';
      stream.on('data', d => {
        buf += d.toString();
        const parts = buf.split(/\r?\n/);
        buf = parts.pop();
        for (const l of parts) {
          if (!l.trim()) continue;
          if (l.startsWith('@@LINK ')) {
            try { gsend('cs3:grab-link', JSON.parse(l.slice(7))); } catch (err) { /* not a link */ }
          } else gsend('cs3:grab-line', l);
        }
      });
    };
    lines(job.stdout); lines(job.stderr);
    job.on('close', code => { job = null; gdone(code); });
    job.on('error', err => { gsend('cs3:grab-line', '✗ Could not start: ' + err.message); });
    return { ok: true };
  });

  ipcMain.handle('cs3:grab-stop', () => { if (job) { gstate.stopped = true; gsend('cs3:grab-line', '… stopping'); try { job.kill(); } catch (e) {} } return true; });
}

module.exports = { wire, serve: () => new Response('Not ready', { status: 503 }), scanRoot, scanAll, mirrorCopy, allowed, kindOf };
