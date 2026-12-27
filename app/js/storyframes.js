/* Pictures for the storyboard page (screens/story-page.js): where a shot's
   frame comes from.

     StoryFrames.library(title)        your Library — GIFs, clips, stills
     StoryFrames.library(title, true)  …several at once
     StoryFrames.swipe(title)          your Swipe File: the save's moving
                                       preview or its cover, with its link so
                                       the video can be watched from the shot
     StoryFrames.photo()               a photo, GIF or clip from this device
     StoryFrames.sketch(title, uid)    drawn with the pen, a finger or the mouse
     StoryFrames.fromFile(file)        a dropped or pasted file

   Each gives { uid, … } or null. Everything but the Library makes a new
   Library frame under "My storyboard", so it is in the Library too and goes
   to the other devices with the shots (taskframes.js). */
(function(global){
  const esc = s => U.esc(s);
  const LIB = 'My storyboard';

  async function library(title, multi){
    if(!global.LibView || !global.MediaLib) return null;
    const r = await LibView.pick({ title, multi:!!multi });
    if(!r || (multi && !r.length)) return null;
    if(!multi) return { uid:r };
    const lib = await MediaLib.load(), out = [];
    for(const uid of r){
      const it = MediaLib.find(lib, uid);
      const ts = it && global.ShotTemplates && ShotTemplates.shotFromItem ? await ShotTemplates.shotFromItem(lib, it).catch(() => null) : null;
      out.push({ uid, text:(it && (it.label || it.name)) || '', role:(ts && ts.role) || '', secs:(ts && ts.seconds) || 0 });
    }
    return out;
  }

  const add = (blob, o) => MediaLib.addBlob(blob, { library:LIB, ...o });

  /* a camera photo is far bigger than a frame needs to be */
  async function shrink(file){
    if(!/^image\/(jpeg|png|webp|heic|heif|bmp)/.test(file.type || '') || !global.createImageBitmap) return file;
    try {
      const im = await createImageBitmap(file, { imageOrientation:'from-image' });
      const k = Math.min(1, 1600 / Math.max(im.width, im.height));
      if(k === 1 && file.size < 1500000){ im.close(); return file; }
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im.close();
      return await new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', .88));
    } catch(e){ return file; }
  }
  async function fromFile(file){
    if(!file) return null;
    const b = await shrink(file);
    const name = (file.name || 'photo.jpg').replace(/\.(heic|heif|png|webp|bmp|jpeg)$/i, m => b !== file ? '.jpg' : m);
    const uid = await add(b, { name, label:name.replace(/\.[^.]+$/, ''), page:'Photos' });
    if(!uid){ U.toast('That kind of file can’t be a frame — use a picture, a GIF or a video'); return null; }
    return { uid };
  }
  function photo(){
    return new Promise(done => {
      const i = document.createElement('input');
      i.type = 'file'; i.accept = 'image/*,video/*'; i.hidden = true; i.dataset.spfile = '1';
      document.body.appendChild(i);
      const end = v => { i.remove(); done(v); };
      i.addEventListener('change', async () => end(await fromFile(i.files[0]).catch(e => { U.toast('Couldn’t add that — ' + (e.message || e)); return null; })));
      i.addEventListener('cancel', () => end(null));
      i.click();
    });
  }

  /* ------------------------------------------------------------ sketch */
  const SK_H = 562;                    /* 1000 wide: 16 to 9 */
  function sketchPng(ink){
    const c = document.createElement('canvas'); c.width = 1280; c.height = Math.round(1280 * SK_H / 1000);
    const g = c.getContext('2d'); g.fillStyle = '#1F1C17'; g.fillRect(0, 0, c.width, c.height);
    InkPad.paint(g, ink, 1.28);
    return new Promise(r => c.toBlob(r, 'image/png'));
  }
  async function sketch(title, uid){
    /* a sketch made on this device opens again as strokes */
    let ink = null;
    if(uid && uid.startsWith('db:')) try { ink = ((await Store.get('lib-items', uid.slice(3))) || {}).ink || null; } catch(e){}
    InkPad.css(); css();
    return new Promise(done => {
      const el = document.createElement('div'); el.className = 'sf-over';
      el.innerHTML = `<div class="sf-head"><h2>${esc(title)}</h2><button class="btn-sm" data-no>Cancel</button><button class="btn-sm accent" data-ok>Use this sketch</button></div><div class="sf-pad"></div>`;
      document.body.appendChild(el);
      const pad = InkPad.mount(el.querySelector('.sf-pad'), ink, null, { fixed:SK_H });
      const end = v => { document.removeEventListener('keydown', key, true); pad.destroy(); el.remove(); done(v); };
      const key = e => { if(e.key === 'Escape'){ e.stopPropagation(); e.preventDefault(); end(null); } };
      document.addEventListener('keydown', key, true);
      el.addEventListener('click', async e => {
        e.stopPropagation();
        if(e.target.closest('[data-no]')) return end(null);
        if(!e.target.closest('[data-ok]')) return;
        const cur = JSON.parse(JSON.stringify(pad.get()));
        if(InkPad.isEmpty(cur)) return U.toast('Draw something first, or Cancel');
        const id = await add(await sketchPng(cur), { name:'sketch.png', label:title, page:'Sketches' });
        try { const r = await Store.get('lib-items', id.slice(3)); if(r){ r.ink = cur; await Store.put('lib-items', r); } } catch(err){}
        end({ uid:id });
      });
    });
  }

  /* ------------------------------------------------------------ the Swipe File */
  const bg = s => global.SwipeView ? SwipeView.coverFor(s) : 'none';
  let lastFolder = '';
  async function swipe(title){
    css();
    if(!global.SwipeView){ U.toast('Your Swipe File isn’t available here'); return null; }
    let all = [];
    try { all = ((await Store.all('swipes')).values || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); } catch(e){}
    if(!all.length){ U.toast('Your Swipe File is empty'); return null; }
    let keys = new Set(), prevs = new Set();
    try { keys = new Set(await Store.keys('swipe-thumb')); prevs = new Set(await Store.keys('swipe-preview')); } catch(e){}
    const folders = global.SwipeFolders ? await SwipeFolders.tree() : [];
    if(lastFolder && !folders.some(f => f.id === lastFolder)) lastFolder = '';
    return new Promise(done => {
      let q = '', shown = 60;
      const urls = new Map();
      const el = document.createElement('div'); el.className = 'sf-over';
      el.innerHTML = `<div class="sf-head"><h2>${esc(title)}</h2><button class="btn-sm" data-no>Cancel</button></div>
        <div class="sf-tools"><input type="search" class="sf-q" placeholder="Search your Swipe File" aria-label="Search your Swipe File">
          ${folders.length ? `<select class="sf-f" aria-label="Folder"><option value="">Every folder</option>${folders.map(f => `<option value="${esc(f.id)}" ${f.id === lastFolder ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}</select>` : ''}</div>
        <div class="sf-scroll"><div class="sf-grid"></div></div>`;
      document.body.appendChild(el);
      const grid = el.querySelector('.sf-grid'), scroll = el.querySelector('.sf-scroll');
      const io = new IntersectionObserver(es => es.forEach(async x => {
        if(!x.isIntersecting) return;
        io.unobserve(x.target);
        const id = x.target.dataset.cov;
        if(!urls.has(id)){ const b = await Store.get('swipe-thumb', id).catch(() => null); if(b) urls.set(id, URL.createObjectURL(b)); }
        if(urls.has(id)) x.target.style.backgroundImage = `url(${urls.get(id)})`;
      }), { root:scroll, rootMargin:'300px' });
      async function draw(){
        const inF = lastFolder ? await SwipeFolders.within(lastFolder) : null;
        const list = all.filter(s => (!inF || (s.folders || []).some(f => inF.has(f))) && (!q || [s.title, s.hook, s.why, s.author, (s.tags || []).join(' ')].join(' ').toLowerCase().includes(q)));
        grid.innerHTML = list.slice(0, shown).map(s => `<button class="sf-card" data-sw="${esc(s.id)}"><i ${keys.has(s.id) ? `data-cov="${esc(s.id)}"` : `style="background-image:${bg(s).replace(/"/g, "'")}"`}></i>
            ${prevs.has(s.id) ? '<em>Moving</em>' : keys.has(s.id) || (global.Embed && Embed.poster && Embed.poster(s.url)) ? '' : '<em>Link only</em>'}<span>${esc(s.title || 'Untitled swipe')}</span></button>`).join('')
          + (list.length > shown ? `<button class="sf-more" data-more>Show more (${list.length - shown})</button>` : '')
          || '<p class="hintline">Nothing matches.</p>';
        grid.querySelectorAll('[data-cov]').forEach(n => io.observe(n));
      }
      const end = v => { document.removeEventListener('keydown', key, true); io.disconnect(); urls.forEach(u => URL.revokeObjectURL(u)); el.remove(); done(v); };
      const key = e => { if(e.key === 'Escape'){ e.stopPropagation(); e.preventDefault(); end(null); } };
      document.addEventListener('keydown', key, true);
      el.querySelector('.sf-q').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); shown = 60; draw(); });
      const f = el.querySelector('.sf-f'); if(f) f.addEventListener('change', () => { lastFolder = f.value; shown = 60; draw(); });
      el.addEventListener('click', async e => {
        e.stopPropagation();
        if(e.target.closest('[data-no]')) return end(null);
        if(e.target.closest('[data-more]')){ shown += 120; return draw(); }
        const c = e.target.closest('[data-sw]');
        if(!c) return;
        const s = all.find(x => x.id === c.dataset.sw);
        let uid = '';
        try {
          const mp4 = await Store.get('swipe-preview', s.id).catch(() => null), pic = mp4 ? null : await Store.get('swipe-thumb', s.id).catch(() => null);
          const b = mp4 || pic;
          if(b){ const ext = mp4 ? 'mp4' : /png/.test(b.type) ? 'png' : /webp/.test(b.type) ? 'webp' : /gif/.test(b.type) ? 'gif' : 'jpg';
            uid = await add(b, { name:'swipe.' + ext, label:s.title || 'Swipe', from:'swipe:' + s.id + ':' + ext, link:s.url || '', page:'From the Swipe File', source:'swipe', ...(mp4 ? { kind:'video' } : {}) }) || ''; }
          else {
            const poster = global.Embed && Embed.poster ? Embed.poster(s.url) : null;
            if(poster) uid = await MediaLib.addFromLink(poster, LIB).catch(() => '') || '';
          }
        } catch(err){ console.warn('swipe frame', err); }
        end({ uid, url:s.url || '', title:s.title || '' });
      });
      draw();
    });
  }

  const CSS = `
  .sf-over{position:fixed;inset:0;z-index:70;background:var(--bg);color:var(--cream);display:flex;flex-direction:column;padding:calc(var(--sat,0px) + 12px) 16px calc(var(--sab,0px) + 12px)}
  .sf-head{display:flex;align-items:center;gap:10px;margin:0 0 12px}
  .sf-head h2{flex:1;min-width:0;margin:0;font-family:var(--display),sans-serif;font-weight:900;font-size:21px;line-height:1.2}
  .sf-head .btn-sm{min-height:44px}
  .sf-pad{width:100%;max-width:min(1100px,calc((100vh - 170px) * 1.78));margin:0 auto}
  .sf-tools{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}
  .sf-q,.sf-f{height:44px;padding:0 12px;border:1px solid var(--line);border-radius:var(--r);background:var(--surface-1);color:var(--cream);font:inherit;font-size:15px}
  .sf-q{flex:1 1 200px;min-width:0}.sf-f{flex:0 1 260px;min-width:0}
  .sf-scroll{flex:1;min-height:0;overflow-y:auto}
  .sf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px;padding-bottom:20px}
  .sf-card{position:relative;padding:0;border:1px solid var(--line);border-radius:var(--r);background:var(--surface-1);color:var(--cream);font:inherit;text-align:left;cursor:pointer;overflow:hidden}
  .sf-card:hover,.sf-card:focus-visible{border-color:var(--orange)}
  .sf-card i{display:block;aspect-ratio:4/5;background:#27241F center/cover}
  .sf-card em{position:absolute;left:6px;top:6px;padding:3px 7px;border-radius:3px;background:rgba(10,8,6,.8);font-style:normal;font-size:12px}
  .sf-card span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:7px 9px 9px;font-size:13px;line-height:1.3}
  .sf-more{grid-column:1/-1;height:48px;border:1px solid var(--line);border-radius:var(--r);background:transparent;color:var(--cream);font:inherit;cursor:pointer}`;
  function css(){ if(document.getElementById('sf-css')) return; const st = document.createElement('style'); st.id = 'sf-css'; st.textContent = CSS; document.head.appendChild(st); }

  global.StoryFrames = { library, swipe, photo, sketch, fromFile, LIB };
})(window);
