/* Guiding light — the videos a vlog episode is styled after.

   Kris, 12 Dec 2026: "a section where I can add a video link from swipe or
   YouTube or something that inspires or I want to mimic the style of while
   shooting so it shows as my guiding light" — folded like the Plan's other
   sections, so it isn't in the way.

   Kept on the episode (vlog.guides, synced with it):
     { id, swipeId?, url, title, author, note }
   A swipe's link and title are copied in, so the guide still plays if the
   swipe is deleted later; while the swipe is there its newer details win.

     GuideLight.sub(v)                   the folded line
     GuideLight.html(v)                  the section's body
     GuideLight.wire(root, { get, save, redraw })   its buttons
     GuideLight.fill(root, guides)       covers, after drawing
     GuideLight.play(guides, i)          watch in the swipe player
     GuideLight.shootButton(guides)      the line in Shoot mode            */
(function(global){
  const esc = s => U.esc(s);
  const gid = () => 'gl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const list = v => (v && Array.isArray(v.guides)) ? v.guides : [];
  const site = u => { try { return new URL(u).hostname.replace(/^(www|m)\./, ''); } catch(e){ return 'link'; } };
  const nameOf = g => (g.title && !/^untitled swipe$/i.test(g.title)) ? g.title : (g.author ? '@' + g.author : site(g.url));

  function sub(v){
    const g = list(v);
    if(!g.length) return 'The videos whose style you\'re going for';
    return `${g.length} video${g.length === 1 ? '' : 's'} · ${nameOf(g[0])}`.slice(0, 70);
  }

  function html(v, o){
    const g = list(v);
    const intro = o && o.intro != null ? o.intro : `The look you're chasing this week. Write what to take
      from each one — pacing, the grade, a transition — and it shows in Shoot mode too.`;
    return `${intro ? `<p class="hintline" style="margin:0 0 12px">${intro}</p>` : ''}
      ${g.map((x, k) => `<div class="gl-card" data-glid="${esc(x.id)}">
        <button class="gl-cov" data-gl="play" data-k="${k}" data-glcover="${esc(x.id)}" aria-label="Play ${esc(nameOf(x))}"><span>▶</span></button>
        <div class="gl-txt">
          <b>${k === 0 && g.length > 1 ? '<i class="gl-main">Main</i> ' : ''}${esc(nameOf(x))}</b>
          <small>${esc([x.author && nameOf(x) !== '@' + x.author ? '@' + x.author : '', x.swipeId ? 'Swipe file' : site(x.url)].filter(Boolean).join(' · '))}</small>
          <button class="gl-note${x.note ? '' : ' empty'}" data-gl="note" data-k="${k}">${x.note ? esc(x.note) : esc((o && o.notePrompt) || '+ What to take from it')}</button>
        </div>
        <div class="gl-ops">
          ${g.length > 1 && k > 0 ? `<button class="btn-sm" data-gl="main" data-k="${k}" title="Make this the main one">↑</button>` : ''}
          <button class="btn-sm" data-gl="rm" data-k="${k}" aria-label="Remove">✕</button>
        </div>
      </div>`).join('')}
      <div style="display:flex;gap:8px;margin:${g.length ? '10px' : '0'} 0 4px">
        <button class="btn-ghost" data-gl="swipe" style="flex:1">+ From swipe file</button>
        <button class="btn-ghost" data-gl="link" style="flex:1">+ Paste a link</button>
      </div>`;
  }

  /* covers: the swipe's own, YouTube's, or the made-up art */
  const urls = new Map();
  async function coverOf(g){
    if(g.swipeId){
      if(urls.has(g.swipeId)) return urls.get(g.swipeId);
      try {
        const b = await Store.get('swipe-thumb', g.swipeId);
        if(b instanceof Blob){ const u = URL.createObjectURL(b); urls.set(g.swipeId, u); return u; }
      } catch(e){}
    }
    const yt = global.Embed && Embed.poster(g.url);
    if(yt) return yt;
    return U.generatedArt ? U.generatedArt(g.id, nameOf(g), 200, 200) : '';
  }
  const css = u => /^url\(/.test(u) ? u : `url("${String(u).replace(/"/g, '%22')}")`;
  async function fill(root, guides){
    for(const g of guides || []){
      const el = root && root.querySelector(`[data-glcover="${CSS.escape(g.id)}"]`);
      if(!el) continue;
      const u = await coverOf(g);
      if(u) el.style.backgroundImage = css(u);
    }
  }

  /* the swipe's newer details where it's still there */
  async function fresh(guides){
    const out = [];
    for(const g of guides){
      let s = null;
      if(g.swipeId) try { s = await Store.get('swipes', g.swipeId); } catch(e){}
      out.push(s ? { ...s, title:s.title || g.title, url:s.url || g.url } : { id:g.id, url:g.url, title:g.title, author:g.author, source:'link' });
    }
    return out;
  }
  async function play(guides, i){
    if(!guides || !guides.length || !global.SwipePlayer) return;
    const items = await fresh(guides);
    const covers = {};
    for(let k = 0; k < guides.length; k++){ const u = await coverOf(guides[k]); if(u) covers[items[k].id] = css(u); }
    SwipePlayer.open(items, i || 0, { noun:'guiding light', cover: s => covers[s.id] || '' });
  }

  function shootButton(guides){
    if(!guides || !guides.length) return '';
    const g = guides[0];
    return `<button class="sr-tw sr-guide" data-srguide title="Watch the video you're styling this after">✦ Guiding light · ${esc(nameOf(g))}${guides.length > 1 ? ` · +${guides.length - 1}` : ''}</button>
      ${g.note ? `<p class="sr-note sr-gnote">${esc(g.note)}</p>` : ''}`;
  }

  /* ---------------- adding ---------------- */

  const NOTE = { title:'What to take from it', hint:'The pacing, the colour, a camera move, how they talk to camera…', ph:'Fast cuts on the beat, warm grade, handheld close-ups' };
  function noteSheet(cur, onSave, w){
    w = w || NOTE;
    App.sheet(`<h2 style="margin:0 0 4px">${esc(w.title)}</h2>
      <p class="hintline" style="margin:0 0 10px">${esc(w.hint)}</p>
      <div class="field"><textarea id="gl-n" rows="3" placeholder="${esc(w.ph)}">${esc(cur || '')}</textarea></div>
      <div class="sheetcta"><button class="btn-primary" data-ok>Save</button></div>`, sh => {
      const t = sh.querySelector('#gl-n'); setTimeout(() => { if(!sh.contains(document.activeElement)) t.focus(); }, 50);
      sh.querySelector('[data-ok]').addEventListener('click', () => { App.closeSheet(); onSave(t.value.trim()); });
    });
  }

  function linkSheet(onAdd, w){
    w = w || NOTE;
    App.sheet(`<h2 style="margin:0 0 10px">Paste a link</h2>
      <div class="field"><label for="gl-u">YouTube, Instagram, TikTok, Facebook…</label>
        <input id="gl-u" type="url" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://youtu.be/…"></div>
      <div class="field"><label for="gl-t">Name it (optional)</label>
        <input id="gl-t" type="text" placeholder="Fetched for you where the site allows"></div>
      <div class="field"><label for="gl-n2">${esc(w.title)}</label>
        <textarea id="gl-n2" rows="2" placeholder="${esc(w.ph)}"></textarea></div>
      <p class="hintline" id="gl-msg" style="margin:0"></p>
      <div class="sheetcta"><button class="btn-primary" data-ok>Add</button></div>`, sh => {
      const $ = q => sh.querySelector(q);
      setTimeout(() => { if(!sh.contains(document.activeElement) || document.activeElement === document.body) $('#gl-u').focus(); }, 50);
      (async () => { try { const c = navigator.clipboard && await navigator.clipboard.readText(); if(c && /^https?:\/\//.test(c.trim()) && !$('#gl-u').value) $('#gl-u').value = c.trim(); } catch(e){} })();
      $('[data-ok]').addEventListener('click', async () => {
        let url = $('#gl-u').value.trim();
        if(url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
        try { new URL(url); } catch(e){ $('#gl-msg').textContent = 'That doesn\'t look like a link'; $('#gl-msg').style.color = 'var(--red)'; return; }
        const btn = $('[data-ok]'); btn.disabled = true; btn.textContent = 'Adding…';
        let title = $('#gl-t').value.trim(), author = '';
        if(!title && global.LinkMeta){
          try { const m = await Promise.race([LinkMeta.get(url), new Promise(r => setTimeout(() => r({}), 6000))]); title = (m && m.title) || ''; author = (m && m.author) || ''; } catch(e){}
        }
        App.closeSheet();
        onAdd({ id:gid(), url, title, author, note:$('#gl-n2').value.trim() });
      });
    });
  }

  /* a sheet of the swipe file: search, a folder, tap one */
  async function swipeSheet(have, onAdd){
    const { values } = await Store.all('swipes');
    const all = values.filter(s => s && s.url).sort((a, b) => (b.savedAt || b.createdAt || 0) - (a.savedAt || a.createdAt || 0));
    if(!all.length) return U.toast('Your swipe file is empty');
    const folders = global.SwipeFolders ? await SwipeFolders.tree() : [];
    const taken = new Set(have.map(g => g.swipeId).filter(Boolean));
    let q = '', fold = '', within = null;
    const shown = () => all.filter(s => (!within || (s.folders || []).some(f => within.has(f))) &&
      (!q || [s.title, s.author, s.note, s.url].join(' ').toLowerCase().includes(q))).slice(0, 60);
    App.sheet(`<h2 style="margin:0 0 10px">From your swipe file</h2>
      <input id="gl-q" type="search" placeholder="Search titles and creators" style="width:100%;margin:0 0 8px">
      ${folders.length ? `<select id="gl-f" style="width:100%;margin:0 0 10px"><option value="">Every folder</option>
        ${folders.map(f => `<option value="${esc(f.id)}">${'  '.repeat(f.depth)}${esc(f.emoji || '📁')} ${esc(f.name)}</option>`).join('')}</select>` : ''}
      <div class="gl-pick" id="gl-list"></div>`, sh => {
      const box = sh.querySelector('#gl-list');
      const draw = () => {
        const rows = shown();
        box.innerHTML = rows.length ? rows.map(s => `<button class="gl-row${taken.has(s.id) ? ' on' : ''}" data-sw="${esc(s.id)}">
          <span class="gl-th" data-glcover="${esc(s.id)}"></span>
          <span class="gl-rt"><b>${esc(nameOf(s))}</b><small>${esc([s.author && nameOf(s) !== '@' + s.author ? '@' + s.author : '', site(s.url)].filter(Boolean).join(' · '))}</small></span>
          ${taken.has(s.id) ? '<span class="gl-tick">✓</span>' : ''}</button>`).join('')
          : '<p class="hintline">Nothing matches.</p>';
        fill(box, rows.map(s => ({ id:s.id, swipeId:s.id, url:s.url, title:s.title })));
      };
      draw();
      let t = null;
      sh.querySelector('#gl-q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { q = e.target.value.trim().toLowerCase(); draw(); }, 150); });
      const fs = sh.querySelector('#gl-f');
      if(fs) fs.addEventListener('change', async () => { fold = fs.value; within = fold ? await SwipeFolders.within(fold) : null; draw(); });
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-sw]');
        if(!b) return;
        if(taken.has(b.dataset.sw)) return U.toast('Already added');
        const s = all.find(x => x.id === b.dataset.sw);
        App.closeSheet();
        onAdd({ id:gid(), swipeId:s.id, url:s.url, title:s.title || '', author:s.author || '', note:'' });
      });
    });
  }

  /* the section's buttons. get() returns the episode, save(v) keeps it,
     redraw() draws the section again */
  function wire(root, o){
    root.addEventListener('click', async e => {
      const b = e.target.closest('[data-gl]');
      if(!b || !root.contains(b)) return;
      e.preventDefault();
      const v = o.get(); if(!v) return;
      const g = list(v), k = +b.dataset.k, a = b.dataset.gl;
      const keep = async () => { v.guides = g; await o.save(v); o.redraw(); };
      if(a === 'play') return play(g, k);
      if(a === 'rm'){ if(!confirm(`Remove “${nameOf(g[k])}”?`)) return; g.splice(k, 1); return keep(); }
      if(a === 'main'){ g.unshift(g.splice(k, 1)[0]); return keep(); }
      if(a === 'note') return noteSheet(g[k].note, n => { g[k].note = n; keep(); }, o.noteWords);
      if(a === 'link') return linkSheet(x => { g.push(x); keep(); U.toast('Added'); }, o.noteWords);
      if(a === 'swipe') return swipeSheet(g, x => { g.push(x); keep(); noteSheet('', n => { if(n){ x.note = n; keep(); } }, o.noteWords); });
    });
  }

  (function css(){
    if(document.getElementById('gl-css')) return;
    const st = document.createElement('style'); st.id = 'gl-css';
    st.textContent = `
    .gl-card{display:flex;gap:12px;align-items:flex-start;padding:10px;margin:0 0 8px;border:1px solid var(--line);
      border-radius:var(--r);background:var(--surface-2)}
    .gl-cov{flex:none;width:78px;height:104px;border-radius:8px;border:none;background:#221F1A center/cover no-repeat;
      display:flex;align-items:center;justify-content:center;cursor:pointer}
    .gl-cov span{width:30px;height:30px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;font-size:13px;
      display:flex;align-items:center;justify-content:center}
    .gl-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
    .gl-txt b{font-size:15px;line-height:1.3;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
    .gl-txt small{font-size:12.5px;color:var(--muted)}
    .gl-main{font-style:normal;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--orange);
      border:1px solid var(--orange);border-radius:4px;padding:1px 4px;vertical-align:2px}
    .gl-note{margin-top:4px;text-align:left;background:none;border:none;padding:0;color:var(--cream);font-size:14px;line-height:1.4;cursor:pointer}
    .gl-note.empty{color:var(--orange)}
    .gl-ops{display:flex;flex-direction:column;gap:6px}
    .gl-pick{display:flex;flex-direction:column;gap:6px;max-height:55vh;overflow:auto}
    .gl-row{display:flex;align-items:center;gap:10px;padding:6px;border:1px solid var(--line);border-radius:var(--r);
      background:var(--surface-2);color:var(--cream);text-align:left;cursor:pointer}
    .gl-row.on{opacity:.55}
    .gl-th{flex:none;width:44px;height:58px;border-radius:6px;background:#221F1A center/cover no-repeat}
    .gl-rt{flex:1;min-width:0;display:flex;flex-direction:column}
    .gl-rt b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .gl-rt small{font-size:12px;color:var(--muted)}
    .gl-tick{color:var(--orange);padding:0 6px}
    .sr-guide{color:var(--orange)}
    .sr-gnote{margin-top:4px}`;
    document.head.appendChild(st);
  })();

  global.GuideLight = { sub, html, wire, fill, play, shootButton, list };
})(window);
