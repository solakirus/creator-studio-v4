/* Swipe player — watch a swipe in a pop-out over the swipe file.

   The play badge on a card used to leave the app for the platform's page.
   Now it opens the platform's own player (embed.js: Instagram, TikTok,
   YouTube, Facebook) in a lightbox over the grid. Step through the swipes
   you're looking at (the filtered list) with ‹ ›, a sideways swipe on the
   dark area, or ← → on a keyboard; close with ✕, Esc or a tap outside.
   A link with no player (X, a newsletter) shows its cover and the way out.

   Sort it: one slim row under the video — a button per filter (Use it for,
   Vibe, Channel, Folder…) with how many are picked. Tapping one opens just
   its options in one more row; tapping it again folds it (the open one is
   remembered). Only that row redraws: the video doesn't reload.

   Delete it while watching (opts.onDelete): 🗑 asks once, the next one plays,
   and it can come back from Settings › Recently deleted.
   Tags while watching: "+ New" at the front of an open group makes an option
   and puts it on this swipe (panel.add); "✎ Edit" closes the player for the
   filter editor and comes back to the same video after (panel.edit).

     SwipePlayer.open(list, index, { cover(s), openSwipe(s), onClose(),
       onDelete: async s => deleted?,
       panel:{ groups: async s => [{ k, label, add?, opts:[{ p, v, label, on, color }] }],
               click: async (s, el) => updatedSwipe,
               add: async (s, groupKey, name) => updatedSwipe,
               edit: back => { …; back() } } })   */
(function(global){
  let box = null, list = [], i = 0, opts = {};

  /* the player's size for its platform, inside the screen */
  function frame(url, room){
    const e = global.Embed ? Embed.forUrl(url) : null;
    if(!e) return null;
    const vw = Math.min(innerWidth, document.documentElement.clientWidth || innerWidth);
    const maxW = vw - 24, maxH = Math.max(220, innerHeight - (room || 190));
    let w, h, src = e.src;
    if(e.kind === 'youtube'){
      const tall = /\/shorts\//i.test(url);
      src += (src.includes('?') ? '&' : '?') + 'autoplay=1';
      if(tall){ h = Math.min(maxH, 760); w = Math.min(maxW, Math.round(h * 9 / 16)); h = Math.round(w * 16 / 9); }
      else { w = Math.min(maxW, 1000); h = Math.round(w * 9 / 16); if(h > maxH){ h = maxH; w = Math.round(h * 16 / 9); } }
    } else if(e.kind === 'tiktok'){ w = Math.min(maxW, 340); h = Math.min(maxH, 740); }
    else if(e.kind === 'instagram'){ w = Math.min(maxW, 400); h = Math.min(maxH, 680); }
    else { w = Math.min(maxW, 420); h = Math.min(maxH, 720); }
    return { kind:e.kind, src, w, h };
  }

  const esc = t => global.U && U.esc ? U.esc(t) : String(t == null ? '' : t);
  const SITE = { instagram:'Instagram', tiktok:'TikTok', youtube:'YouTube', facebook:'Facebook' };
  function siteOf(url){
    const u = String(url || '');
    if(/instagram/i.test(u)) return 'Instagram';
    if(/tiktok/i.test(u)) return 'TikTok';
    if(/youtu/i.test(u)) return 'YouTube';
    if(/facebook|fb\.watch/i.test(u)) return 'Facebook';
    if(/twitter|x\.com/i.test(u)) return 'X';
    return 'the source';
  }

  const GROUP_KEY = 'cs4-spl-group';
  let openGroup = (() => { try { return localStorage.getItem(GROUP_KEY) || ''; } catch(e){ return ''; } })();

  async function drawPanel(){
    const p = box && box.querySelector('.spl-sort');
    if(!p) return;
    if(!opts.panel){ p.hidden = true; return; }
    const groups = (await opts.panel.groups(list[i])).filter(g => g.opts.length);
    if(!box) return;
    if(!groups.some(g => g.k === openGroup)) openGroup = '';
    const g = groups.find(x => x.k === openGroup);
    p.innerHTML = `<div class="spl-groups">${opts.panel.edit ? '<button class="spl-g spl-edit" data-pedit title="Add, rename, recolour or remove your filters and tags">✎ Edit</button>' : ''}${groups.map(x => {
        const n = x.opts.filter(o => o.on).length;
        return `<button class="spl-g" data-pg="${esc(x.k)}" aria-expanded="${x.k === openGroup}"${n ? ' data-has' : ''}>${esc(x.label)}${n ? ` · ${n}` : ''}</button>`;
      }).join('')}</div>
      ${g ? `<div class="spl-opts">${g.add && opts.panel.add ? `<button class="spl-chip spl-new" data-pnew="${esc(g.k)}" data-plabel="${esc(g.label)}">+ New</button>` : ''}${
        g.opts.map(o => `<button class="spl-chip" data-p="${esc(o.p)}" data-v="${esc(o.v)}" aria-pressed="${!!o.on}">${
        o.color ? `<i style="background:${o.color}"></i>` : ''}${esc(o.label)}</button>`).join('')}</div>` : ''}`;
  }

  async function draw(){
    const s = list[i];
    if(!s){ close(); return; }
    await drawPanel();
    if(!box) return;
    /* room for one options row even while folded, so opening one never
       pushes the video about */
    const room = 70 + box.querySelector('.spl-foot').offsetHeight + 20 + (opts.panel && !openGroup ? 42 : 0);
    /* a Facebook share link: followed to the video's own address first
       (opts.resolve), which is kept on the swipe as playUrl */
    /* v4: a moving picture (Transitions: Eyecandy's clips) plays as itself */
    if(s.img){
      const maxW = Math.min(innerWidth, document.documentElement.clientWidth || innerWidth) - 24, maxH = Math.max(200, innerHeight - room);
      box.querySelector('.spl-stage').innerHTML = `<img class="spl-img" src="${esc(s.img)}" alt="" referrerpolicy="no-referrer" style="width:${Math.round(Math.min(maxW, maxH * 16 / 9, 1000))}px;max-height:${maxH}px">
        <div class="spl-none" hidden><p>This one won't load here.</p>${s.url ? `<a class="btn-primary" href="${esc(s.url)}" target="_blank" rel="noopener">Open on Eyecandy</a>` : ''}</div>`;
      const im = box.querySelector('.spl-img');
      im.addEventListener('error', () => { im.remove(); const n = box && box.querySelector('.spl-stage .spl-none'); if(n) n.hidden = false; }, { once:true });
      return chrome(s, s.title || 'Untitled');
    }
    let playUrl = s.playUrl || s.url;
    let why = '';
    if(global.Embed && Embed.facebookNeedsResolving && Embed.facebookNeedsResolving(playUrl)){
      const stage = box.querySelector('.spl-stage');
      stage.innerHTML = '<p class="spl-wait">Finding the video…</p>';
      let r = null;
      try { r = opts.resolve ? await opts.resolve(s) : null; } catch(e){}
      if(!box || list[i] !== s) return;          /* moved on meanwhile */
      if(r){ playUrl = r; s.playUrl = r; }
      else why = 'This is a Facebook share link, and Facebook\'s player can only open the video\'s own address. The phone app looks it up the first time you play it there.';
    }
    const f = why ? null : frame(playUrl, room);
    /* a reference section (refclip.js): YouTube starts and stops there */
    if(f && f.kind === 'youtube' && (s.start || s.end)) f.src += (s.start ? '&t=' + Math.round(s.start) : '') + (s.end ? '&e=' + Math.round(s.end) : '');
    const title = s.title && !/^untitled swipe$/i.test(s.title) ? s.title : (s.author ? '@' + s.author : 'Untitled swipe');
    const cover = opts.cover ? opts.cover(s) : '';
    box.querySelector('.spl-stage').innerHTML = f
      ? `<iframe class="spl-frame" src="${f.src}" style="width:${f.w}px;height:${f.h}px" frameborder="0" referrerpolicy="strict-origin-when-cross-origin"
          allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowfullscreen title="${esc(title)}"></iframe>`
      : `<div class="spl-none" style="background-image:${cover}">
          <p>${esc(why || siteOf(s.url) + ' doesn\'t let its videos play inside other apps.')}</p>
          ${s.url ? `<a class="btn-primary" href="${esc(s.url)}" target="_blank" rel="noopener">Open on ${esc(siteOf(s.url))}</a>` : ''}</div>`;
    chrome(s, title);
  }
  /* the title, the count, the arrows and the buttons under it */
  function chrome(s, title){
    box.querySelector('.spl-title').textContent = title;
    box.querySelector('.spl-count').textContent = list.length > 1 ? `${i + 1} of ${list.length}` : '';
    box.querySelector('[data-spl="prev"]').disabled = i <= 0;
    box.querySelector('[data-spl="next"]').disabled = i >= list.length - 1;
    const src = box.querySelector('[data-spl="source"]');
    src.hidden = !s.url; src.textContent = opts.sourceLabel || `↗ ${siteOf(s.url)}`;
    box.querySelector('[data-spl="swipe"]').hidden = !opts.openSwipe;
    box.querySelector('[data-spl="delete"]').hidden = !opts.onDelete;
    const ig = global.Embed && Embed.instagramPost ? Embed.instagramPost(s.playUrl || s.url) : null;
    box.querySelector('[data-spl="igalt"]').hidden = !ig || !box.querySelector('.spl-frame');
    const acts = box.querySelector('.spl-own');
    acts.innerHTML = (opts.actions || []).map(a => `<button class="btn-sm" data-spla="${esc(a.k)}">${esc(typeof a.label === 'function' ? a.label(s) : a.label)}</button>`).join('');
  }

  function go(d){ const n = i + d; if(n < 0 || n >= list.length) return; i = n; draw(); }

  function onKey(e){
    if(!box) return;
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); }
    else if(e.key === 'ArrowRight'){ e.preventDefault(); e.stopPropagation(); go(1); }
    else if(e.key === 'ArrowLeft'){ e.preventDefault(); e.stopPropagation(); go(-1); }
  }

  function open(items, index, o){
    list = (items || []).filter(Boolean); i = Math.max(0, Math.min(index || 0, list.length - 1)); opts = o || {}; changed = false;
    if(!list.length) return;
    close();
    box = document.createElement('div');
    box.className = 'spl';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Watch the ' + (opts.noun || 'swipe'));
    box.innerHTML = `
      <div class="spl-top">
        <span class="spl-count"></span>
        <button class="spl-alt" data-spl="igalt" hidden title="Instagram has a few players for the same post — try the next one">↻ Try another way</button>
        <button class="spl-x" data-spl="close" aria-label="Close">✕</button>
      </div>
      <div class="spl-mid">
        <button class="spl-nav" data-spl="prev" aria-label="Previous">‹</button>
        <div class="spl-stage"></div>
        <button class="spl-nav" data-spl="next" aria-label="Next">›</button>
      </div>
      <div class="spl-foot">
        <p class="spl-title"></p>
        <div class="spl-sort"></div>
        <div class="spl-acts">
          <span class="spl-own"></span>
          <button class="btn-sm" data-spl="swipe">Open the swipe</button>
          <button class="btn-sm" data-spl="source"></button>
          <button class="btn-sm spl-del" data-spl="delete" hidden aria-label="Delete this swipe">🗑 Delete</button>
        </div>
      </div>`;
    document.body.appendChild(box);
    document.documentElement.classList.add('spl-open');
    box.addEventListener('click', e => {
      const own = e.target.closest('[data-spla]');
      if(own && opts.onAction){ opts.onAction(own.dataset.spla, list[i], () => { if(box) chrome(list[i], list[i].title || 'Untitled'); }); return; }
      const b = e.target.closest('[data-spl]');
      if(b){
        const a = b.dataset.spl;
        if(a === 'close') return close();
        if(a === 'prev') return go(-1);
        if(a === 'next') return go(1);
        if(a === 'source'){ try { global.open(list[i].openUrl || list[i].url, '_blank', 'noopener'); } catch(err){} return; }
        if(a === 'igalt'){
          const s = list[i], ig = Embed.instagramPost(s.playUrl || s.url), fr = box.querySelector('.spl-frame');
          if(!ig || !fr) return;
          const v = (Embed.igVariant(ig.code) + 1) % (Embed.IG_WAYS || 4);
          Embed.setIgVariant(ig.code, v);
          fr.src = fr.src.replace(/&v=\d+/, '') + (v ? '&v=' + v : '');
          if(global.U && U.toast) U.toast(`Instagram’s player ${v + 1} of ${Embed.IG_WAYS || 4}${v ? '' : ' — back to the first'}`);
          return;
        }
        if(a === 'swipe'){ const s = list[i]; close(); if(opts.openSwipe) opts.openSwipe(s); return; }
        if(a === 'delete' && opts.onDelete){
          const s = list[i];
          const name = s.title && !/^untitled/i.test(s.title) ? `“${s.title}”` : 'this swipe';
          if(!confirm(`Delete ${name}? It stays in Settings › Recently deleted for 30 days.`)) return;
          b.disabled = true;
          (async () => {
            let gone = false;
            try { gone = await opts.onDelete(s); } catch(err){}
            if(!box) return;
            b.disabled = false;
            if(gone === false) return;
            changed = true;
            list.splice(list.indexOf(s), 1);
            if(!list.length) return close();
            if(i >= list.length) i = list.length - 1;
            draw();
          })();
          return;
        }
      }
      /* a new option in the open group, put on this swipe */
      const nw = e.target.closest('[data-pnew]');
      if(nw && opts.panel && opts.panel.add){
        const name = (prompt(`New option in ${nw.dataset.plabel}:`) || '').trim();
        if(!name) return;
        (async () => {
          const s = await opts.panel.add(list[i], nw.dataset.pnew, name);
          if(!box) return;
          if(s) list[i] = s;
          changed = true;
          drawPanel();
        })();
        return;
      }
      /* the filter editor is a sheet under this pop-out: step out, come back to the same video */
      if(e.target.closest('[data-pedit]') && opts.panel && opts.panel.edit){
        const keep = { list: list.slice(), i, opts };
        close();
        opts.panel.edit(() => open(keep.list, keep.i, keep.opts));
        return;
      }
      const pg = e.target.closest('[data-pg]');
      if(pg){
        openGroup = openGroup === pg.dataset.pg ? '' : pg.dataset.pg;
        try { localStorage.setItem(GROUP_KEY, openGroup); } catch(err){}
        return drawPanel();
      }
      /* an option or folder in Sort it: only the strip redraws, the video plays on */
      const opt = e.target.closest('.spl-opts [data-p]');
      if(opt && opts.panel){
        (async () => {
          const s = await opts.panel.click(list[i], opt);
          if(s) list[i] = s;
          changed = true;
          drawPanel();
        })();
        return;
      }
      /* the dark around the player closes it */
      if(e.target === box || e.target.classList.contains('spl-mid') || e.target.classList.contains('spl-stage')) close();
    });
    /* a sideways swipe on the dark area steps through (the player itself
       keeps its own touches) */
    let sx = null, sy = null;
    box.addEventListener('pointerdown', e => {
      /* the Sort it rows scroll sideways themselves */
      if(e.target.closest('.spl-foot')){ sx = null; return; }
      sx = e.clientX; sy = e.clientY;
    });
    box.addEventListener('pointerup', e => {
      if(sx === null) return;
      const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
      if(Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5){ moved = true; go(dx < 0 ? 1 : -1); }
    });
    let moved = false;
    box.addEventListener('click', e => { if(moved){ moved = false; e.stopPropagation(); } }, true);
    document.addEventListener('keydown', onKey, true);
    draw();
  }

  /* Back (the phone's button or gesture) closes it: app.js goBack asks first */
  let changed = false;
  function close(){
    if(!box) return;
    box.remove(); box = null;
    document.documentElement.classList.remove('spl-open');
    document.removeEventListener('keydown', onKey, true);
    /* sorted something while watching: the grid behind catches up */
    if(changed && opts.onClose){ changed = false; opts.onClose(); }
  }

  global.SwipePlayer = { open, close, isOpen: () => !!box };
})(window);
