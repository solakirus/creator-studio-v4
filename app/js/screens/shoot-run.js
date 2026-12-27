/* Shoot mode — one shot at a time, full screen, while filming.

   Opens on a task's shot page (or its steps, when it has no page): the shot's
   GIF moving, clip playing or still filling the screen, its type and line big
   enough to read from behind a camera, what comes next underneath.

     Got it      marks the shot taken (the same tick as its step) and moves to
                 the next one not taken yet
     ‹  ›        back and on without ticking anything; swipe does the same
     tap picture hides everything but the picture, to frame against it
     keys        ← → move, Space or Enter is Got it, S shows the script,
                 [ ] or PgUp/PgDn change page, Esc closes
     Pages       a task with more than one page of shots: ‹ Page 1 of 2 › up
                 top, and › past a page's last shot goes on to the next one.
                 A page done → Next page, or the next shoot task on today's
                 list (also ⏭ Next task up top at any time).
     Script      the shot's script lines, behind a reveal — frame the shot
                 first, then read what is said over it

   When every shot is in, it says so and offers to mark the task done.

   Callouts (23 Nov 2026, js/voice.js) — Settings → Voice → Shot callouts:
     When I tap (default)  silent until you tap 🔊 up top, which says the
                           shot you're on: "Shot 4 of 9, Wide: coffee pour."
     Every shot            says where you start, the next shot after each
                           Got it, where you land after moving by hand, and
                           "That's every shot" at the end. 🔊 is lit; a tap
                           silences it (back to When I tap).
     Off                   no 🔊 at all.
   Hold 🔊 to switch between When I tap and Every shot from here.
   The screen stays awake while it is open (where the device allows).

     Screens.push('shoot-run', { id: taskId, at: shotIndex?, page: pageIndex? }) */
(function(global){
  const esc = s => U.esc(s);   /* shared: util.js */

  /* the pages a task can be shot from: the shot page (0) and the pages kept
     beside it (1…), each with at least one spot */
  function pagesOf(t){
    const out = [];
    if(t.page && (t.page.slots || []).length) out.push(0);
    else if(!t.page && (t.subs || []).length) out.push(0);
    (Array.isArray(t.morePages) ? t.morePages : []).forEach((P, j) => { if(P && (P.slots || []).length) out.push(j + 1); });
    return out;
  }
  const pageAt = (t, k) => k ? (t.morePages || [])[k - 1] || null : t.page;
  const pageName = (t, k) => { const P = pageAt(t, k); return (P && P.name) || (k ? `Page ${k + 1}` : 'Shot page'); };

  /* the shots a task is shot by: its shot page's spots, or its steps. Page k
     past the first: that page's own spots, ticked on the page itself (as the
     task screen does) */
  function shotsOf(t, k){
    if(k){
      const P = pageAt(t, k);
      return ((P && P.slots) || []).map((sl, i) => ({ i, item:sl.item || '', ref:null, role:sl.role || '', text:sl.text || `Shot ${i + 1}`, note:sl.note || '',
        done:!!sl.done, lines:(sl.lines || []).filter(l => String(l.t || '').trim()), beat:'' }));
    }
    if(t.page && Array.isArray(t.page.slots) && t.page.slots.length){
      if(global.TaskPages) TaskPages.match(t);
      const names = t.beatNames || [];
      let cur = 0;
      return t.page.slots.map((sl, i) => {
        const step = (t.subs || []).find(s2 => s2.shot === i) || {};
        if(step.beat != null && step.beat >= 0 && step.beat < names.length) cur = step.beat;
        const beat = names.length ? names[cur] || '' : '';
        const lines = (step.lines || sl.lines || []).filter(l => String(l.t || '').trim());
        /* a spot with no frame: an episode shot's Reference Library still, if it has one */
        const sh = !sl.item && (t.shots || [])[i];
        const ref = sh ? (sh.angles || []).flatMap(a => a.refIds || [])[0] : null;
        const own = step.nm && global.ShotList && ShotList.lineOf && ShotList.lineOf({ text:step.nm, framing:step.fr, movement:step.mv }) === (sl.text || '');
        const main = { i, desc:step.desc || '', spec:own ? specOf(step.fr, step.mv, step.secs) : specOf('', '', step.secs), item:sl.item || '', ref:ref || null, role:sl.role || '', text:(own ? step.nm : sl.text) || `Shot ${i + 1}`, note:step.note || sl.note || '', done:!!step.done, lines, beat, vref:step.vref && step.vref.url ? step.vref : null };
        /* v4: a shot with a task sequence inside it (the Storyboard's ▦):
           a folder for the shots inside it, so those are what gets filmed
           (Kris, 27 Dec 2026), then on to the next shot. Empty spots are
           skipped; a sequence that is all empty is still just the shot. */
        const parts = partsOf(step);
        if(!parts.length) return [main];
        return parts.map(({ p, j }, n) => ({ i, j, n, of:parts.length, parent:main.text, item:p.item || '', ref:null, role:p.role || '',
          text:p.text || `${main.text} · part ${n + 1}`, desc:p.desc || '', spec:specOf(p.framing, p.movement, p.secs), note:p.note || '', done:!!p.done || !!step.done,
          lines:(p.lines || []).filter(l => String(l.t || '').trim()), beat, vref:(p.vref && p.vref.url ? p.vref : main.vref) }));
      }).flat().concat((t.subs || []).filter(x => x.over).map((x, k) => {
        /* past the page's last spot (a page holds 14) */
        const i = t.page.slots.length + k;
        const main = { i, item:x.frame || '', ref:null, role:x.role || '', text:x.nm || x.t || `Shot ${i + 1}`, desc:x.desc || '', spec:specOf(x.fr, x.mv, x.secs), note:x.note || '',
          done:!!x.done, lines:(x.lines || []).filter(l => String(l.t || '').trim()), beat:names.length && x.beat != null ? names[x.beat] || '' : '', vref:x.vref && x.vref.url ? x.vref : null };
        const parts = partsOf(x);
        return parts.length ? parts.map(({ p, j }, n) => ({ ...main, j, n, of:parts.length, parent:main.text, item:p.item || '', role:p.role || '', text:p.text || `${main.text} · part ${n + 1}`,
          desc:p.desc || '', spec:specOf(p.framing, p.movement, p.secs), note:p.note || '', done:!!p.done || !!x.done, lines:(p.lines || []).filter(l => String(l.t || '').trim()) })) : [main];
      }).flat());
    }
    /* steps: an episode sequence's shots keep their Reference Library stills on
       t.shots[i].angles[].refIds — the first one is the shot's frame */
    return (t.subs || []).map((s2, i) => {
      const sh = (t.shots || [])[i];
      const ref = sh && (sh.angles || []).flatMap(a => a.refIds || [])[0];
      return { i, item:s2.frame || '', ref:ref || null, role:'', text:s2.t || `Step ${i + 1}`, note:s2.note || '', done:!!s2.done,
        lines:(s2.lines || []).filter(l => String(l.t || '').trim()), beat:'' };
    });
  }

  const specOf = (f, m, s) => [f, m, +s > 0 ? s + 's' : ''].filter(x => x && x !== '—').join(' · ');
  /* the shots inside a step that hold something, with where each one sits */
  const partsOf = step => (step && step.seq && Array.isArray(step.seq.slots) ? step.seq.slots : []).map((p, j) => ({ p, j })).filter(x => x.p && (x.p.text || x.p.item));
  /* the steps standing for shot i: its page spot's, or the i-th past the page */
  const stepsFor = (t, i) => { const n = t.page && Array.isArray(t.page.slots) ? t.page.slots.length : 0;
    return i < n || !n ? (t.subs || []).filter(x => x.shot === i) : [(t.subs || []).filter(x => x.over)[i - n]].filter(Boolean); };
  const settle = t => { if((t.subs || []).length && t.subs.every(x => x.done)) t.view = 'done'; else if(t.view === 'done') t.view = 'todo'; };

  /* tick one shot — the same rule as the task screen: a page spot ticks the
     steps standing for it; every step ticked makes the task done */
  async function setDone(id, i, v, k, j, dev){
    const t = await Store.get('tasks', id);
    if(!t) return null;
    applyDone(t, i, v, k, j, dev);
    /* a sequence's shoot task: the device goes on the episode's shot too (the Edit timeline reads it there) */
    if(v && dev && t.vlogId && t.beatId && j == null) try {
      const ep = await Store.get('vlogs', t.vlogId);
      const sub = (t.subs || []).find(s2 => s2.shot === i) || (t.subs || [])[i];
      for(const a of (ep && ep.acts) || []) for(const b of a.beats || []) if(b.id === t.beatId){
        const sh = (b.shots || []).find(x => x && typeof x === 'object' && sub && String(x.text || '').trim() && String(sub.t || '').toLowerCase().startsWith(String(x.text).toLowerCase()));
        if(sh && !sh.dev){ sh.dev = dev; b.shotsSig = ''; await Store.put('vlogs', ep); }
      }
    } catch(e){}
    await Store.put('tasks', t);
    if(global.Data && Data.invalidate) Data.invalidate('tasks');
    /* and onto the storyboard's shot */
    if(global.ShotList && ShotList.mirrorTicks) await ShotList.mirrorTicks(t);
    return t;
  }
  function applyDone(t, i, v, k, j, dev){
    /* a part of a shot's task sequence: ticked on that sequence's page */
    if(!k && j != null){
      stepsFor(t, i).forEach(s2 => { const sl = s2.seq && s2.seq.slots; if(!sl || !sl[j]) return;
        if(s2.done && !v) sl.forEach(x => { x.done = true; });      /* it was ticked as a whole: only this one comes off */
        sl[j].done = v; if(v && dev && !sl[j].dev) sl[j].dev = dev;
        /* the shot itself is done when everything inside it is */
        s2.done = partsOf(s2).every(x => x.p.done);
        if(s2.shot != null && t.page && t.page.slots && t.page.slots[i]) t.page.slots[i].done = s2.done; });
      settle(t);
      return t;
    }
    /* v4: what it was shot on — the device chip in shoot mode — on a shot that has none yet */
    if(!k && v && dev){
      if(t.page && Array.isArray(t.page.slots) && t.page.slots.length) stepsFor(t, i).forEach(s2 => { if(!s2.dev) s2.dev = dev; });
      else if(t.subs && t.subs[i] && !t.subs[i].dev) t.subs[i].dev = dev;
    }
    if(k){ const P = pageAt(t, k); if(P && P.slots && P.slots[i]) P.slots[i].done = v; return t; }
    if(t.page && Array.isArray(t.page.slots) && t.page.slots.length){
      if(global.TaskPages) TaskPages.match(t);
      stepsFor(t, i).forEach(s2 => { s2.done = v; });
      if(t.page.slots[i]) t.page.slots[i].done = v;
    } else if(t.subs && t.subs[i]) t.subs[i].done = v;
    settle(t);
    return t;
  }

  const CSS = `
  .screen.sr-screen{position:fixed;inset:0;z-index:5;background:#000;color:#EDE5D2;transform:none!important;transition:opacity .2s;opacity:0}
  .screen.sr-screen.in{opacity:1}
  .sr{position:absolute;inset:0;display:flex;flex-direction:column;user-select:none;-webkit-user-select:none}
  .sr-top{display:flex;align-items:center;gap:10px;padding:calc(var(--sat,0px) + 10px) 12px 8px;background:linear-gradient(#000d,#0000);position:relative;z-index:2}
  .sr-x{width:42px;height:42px;flex:0 0 42px;border:1px solid #ffffff33;border-radius:var(--r,4px);background:#00000066;color:#EDE5D2;font-size:20px;display:flex;align-items:center;justify-content:center}
  .sr-ttl{flex:1;min-width:0;font-family:var(--display),sans-serif;font-weight:900;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sr-dev{flex:0 0 auto;max-width:34vw;height:34px;padding:0 10px;border:1px solid #ffffff44;border-radius:17px;background:#00000066;color:#EDE5D2;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sr-n{font-family:var(--display),sans-serif;font-weight:900;font-size:15px;color:#FB6900}
  .sr-q{padding:0 12px 6px;color:#969185;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;position:relative;z-index:2}
  .sr-q b{color:#EDE5D2;font-weight:600}
  .sr.clean .sr-q{display:none}
  .sr-dots{display:flex;gap:3px;padding:0 12px 6px;position:relative;z-index:2}
  .sr-dots i{flex:1;height:4px;border-radius:2px;background:#ffffff26;cursor:pointer}
  .sr-dots i.done{background:#5BBE6A}.sr-dots i.on{background:#FB6900}
  .sr-dots i.part{flex:.5;height:3px;margin-top:.5px;opacity:.85}
  .sr-pic{flex:1;min-height:0;position:relative;display:flex;align-items:center;justify-content:center;background:#000;touch-action:pan-y}
  .sr-holdtip{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);background:rgba(0,0,0,.55);color:#ddd;font-size:12px;padding:4px 10px;border-radius:99px;pointer-events:none;white-space:nowrap}
  .sr.clean .sr-holdtip{display:none}
  .sr-pic img,.sr-pic video{max-width:100%;max-height:100%;width:100%;height:100%;object-fit:contain;display:block}
  .sr-none{text-align:center;padding:24px;color:#969185}
  .sr-none b{display:block;font-family:var(--display),sans-serif;font-weight:900;font-size:44px;color:#EDE5D2;margin-bottom:6px}
  .sr-taken{position:absolute;top:12px;right:12px;background:#5BBE6A;color:#151515;font-family:var(--display),sans-serif;font-weight:900;font-size:12px;letter-spacing:.1em;text-transform:uppercase;padding:5px 9px;border-radius:3px}
  .sr-cap{padding:12px 16px 4px;background:#151515;border-top:1px solid #2F2C26}
  .sr-k{font-family:var(--display),sans-serif;font-weight:900;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#FB6900;margin:0}
  .sr-t{font-family:var(--display),sans-serif;font-weight:900;font-size:clamp(22px,4.6vw,40px);line-height:1.12;margin:4px 0 0}
  .sr-desc{font-size:clamp(16px,2.4vw,20px);line-height:1.35;margin:6px 0 0}
  .sr-note{color:#969185;font-size:15px;margin:6px 0 0}
  .sr-next{display:flex;align-items:center;gap:10px;margin:10px 0 0;color:#969185;font-size:13.5px;min-height:44px}
  .sr-next .th{width:36px;height:44px;flex:0 0 36px;border-radius:3px;overflow:hidden;background:#27241F}
  .sr-next .th img,.sr-next .th video{width:100%;height:100%;object-fit:cover;display:block}
  .sr-next b{color:#EDE5D2;font-weight:600}
  .sr-bar{display:grid;grid-template-columns:64px 1fr 64px;gap:10px;padding:10px 16px calc(var(--sab,0px) + 14px);background:#151515}
  .sr-bar button{height:58px;border-radius:var(--r,4px);border:1px solid #2F2C26;background:#1F1C17;color:#EDE5D2;font-size:24px}
  .sr-bar button:disabled{opacity:.3}
  .sr-bar .sr-go{background:#FB6900;border-color:#FB6900;color:#151515;font-family:var(--display),sans-serif;font-weight:900;font-size:19px;box-shadow:4px 4px 0 #0A0806}
  .sr-bar .sr-go.undo{background:#1F1C17;color:#5BBE6A;border-color:#5BBE6A;box-shadow:none}
  .sr.clean .sr-top,.sr.clean .sr-dots,.sr.clean .sr-cap,.sr.clean .sr-bar{display:none}
  .sr-all{position:absolute;inset:0;z-index:3;background:#151515f2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center}
  .sr-all h2{font-family:var(--display),sans-serif;font-weight:900;font-size:34px;margin:0}
  .sr-all p{color:#969185;margin:0 0 10px}
  .sr-all button{min-width:240px;height:52px;border-radius:var(--r,4px);border:1px solid #2F2C26;background:#1F1C17;color:#EDE5D2;font-size:16px}
  .sr-all .sr-go{background:#FB6900;border-color:#FB6900;color:#151515;font-family:var(--display),sans-serif;font-weight:900}
  .sr-tw{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:46px;margin:10px 0 0;border:1px solid #4A453C;border-radius:var(--r,4px);background:transparent;color:#EDE5D2;font-size:15px}
  .sr-vref{border-color:rgba(232,133,58,.6);color:#F2B27A}
  .sr-tw svg{width:14px;height:14px;transition:transform .15s}
  .sr-tw.on{border-color:#FB6900;color:#FB6900}
  .sr-tw.on svg{transform:rotate(90deg)}
  .sr-lines{display:flex;flex-direction:column;gap:12px;margin:10px -16px 0;padding:14px 18px;background:#211B13;border-top:2px solid #FB6900;max-height:42vh;overflow-y:auto}
  .sr-line{display:flex;flex-direction:column;gap:4px}
  .sr-line i{align-self:flex-start;font-style:normal;font-family:var(--display),sans-serif;font-weight:900;font-size:10px;letter-spacing:.08em;text-transform:uppercase;padding:2px 6px;border-radius:3px}
  .sr-line i.vo{background:#3A2A14;color:#F2C27A}.sr-line i.cam{background:#1E3324;color:#7FD08C}.sr-line i.txt{background:#22283A;color:#9DB5E8}
  .sr-line span{font-size:clamp(19px,3.4vw,30px);line-height:1.35;font-weight:500}
  .sr-pages{display:flex;align-items:center;gap:8px;padding:0 12px 8px;position:relative;z-index:2}
  .sr-pages button{width:38px;height:34px;flex:0 0 38px;border:1px solid #ffffff33;border-radius:var(--r,4px);background:#00000066;color:#EDE5D2;font-size:18px}
  .sr-pages button:disabled{opacity:.3}
  .sr-pages span{flex:1;min-width:0;text-align:center;font-size:13px;color:#969185;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sr-pages span b{color:#EDE5D2;font-weight:600}
  .sr-skip{height:42px;padding:0 12px;flex:0 0 auto;border:1px solid #ffffff33;border-radius:var(--r,4px);background:#00000066;color:#EDE5D2;font-size:13.5px;white-space:nowrap}
  .sr.clean .sr-pages{display:none}
  .sr-all small{display:block;font-size:12.5px;color:#969185;margin-top:2px;font-weight:400}
  .sr-all .sr-go small{color:#151515aa}
  .sr-all button{height:auto;min-height:52px;padding:8px 16px}
  @media (max-width:520px){ .sr-skip span{display:none} }
.sr-voice{width:42px;height:42px;flex:0 0 42px;border:1px solid #ffffff33;border-radius:var(--r,4px);background:#00000066;color:#969185;display:flex;align-items:center;justify-content:center;padding:0}
.sr-voice svg{width:19px;height:19px}
.sr-voice.on{color:#FB6900;border-color:#FB690088}
  @media (min-width:900px){ .sr-lines{margin:10px -28px 0;padding:16px 28px} }
  @media (min-width:900px){ .sr-cap{padding:14px 28px 6px} .sr-bar{grid-template-columns:90px minmax(240px,420px) 90px;justify-content:center} }`;

  /* swap one shot's frame on this task (the template it came from stays) */
  async function setFrame(id, i, uid, k, j){
    const t = await Store.get('tasks', id);
    if(!t) return null;
    applyFrame(t, i, uid, k, j);
    await Store.put('tasks', t);
    if(global.Data && Data.invalidate) Data.invalidate('tasks');
    return t;
  }
  function applyFrame(t, i, uid, k, j){
    if(!k && j != null){
      stepsFor(t, i).forEach(s2 => { if(s2.seq && s2.seq.slots && s2.seq.slots[j]) s2.seq.slots[j].item = uid || ''; });
      return t;
    }
    if(k){ const P = pageAt(t, k); if(P && P.slots && P.slots[i]) P.slots[i].item = uid || ''; return t; }
    if(t.page && Array.isArray(t.page.slots) && t.page.slots[i]) t.page.slots[i].item = uid || '';
    else if(t.page && (t.page.slots || []).length) stepsFor(t, i).forEach(s2 => { s2.frame = uid || ''; });
    else if(t.subs && t.subs[i]) t.subs[i].frame = uid || '';
    return t;
  }

  async function mount(el, params){
    if(!document.getElementById('sr-css')){ const st = document.createElement('style'); st.id = 'sr-css'; st.textContent = CSS; document.head.appendChild(st); }
    el.classList.add('sr-screen');
    /* v4: a task (params.id), or a sequence, clip or series video lending its
       Steps + Shot page (params.host, shotlist.js) */
    const HO = params.host || null;
    const id = params.id;
    let t = HO ? await HO.load() : await Store.get('tasks', id);
    if(!t){ el.innerHTML = '<div class="sr"><div class="sr-pic"><div class="sr-none"><b>Gone</b>This task isn’t here any more.</div></div></div>'; return; }
    /* which page of the task is being shot; params.page picks one */
    let pages = pagesOf(t);
    let pg = params.page != null && pages.includes(+params.page) ? +params.page : (pages[0] || 0);
    let shots = shotsOf(t, pg);
    const reload = async () => { t = HO ? await HO.load() : (await Store.get('tasks', id)) || t; pages = pagesOf(t); shots = shotsOf(t, pg); };
    /* the next shoot task on today's list with shots left — to go straight on to it */
    let nextTask = null;
    async function findNext(){
      nextTask = null;
      try {
        const day = await Data.todayDay();
        const all = await Data.tasks();
        const key = x => String(x.at || '99:99');
        const ts = all.filter(x => x.day === day && x.view === 'todo' && (!id || x.id !== id) &&
          ((x.page && (x.page.slots || []).length) || (x.kind === 'shoot' && (x.subs || []).length)))
          .sort((a, b) => key(a).localeCompare(key(b)) || (a.id - b.id));
        const me = id ? all.find(x => x.id === id) : null;
        const after = me ? ts.filter(x => key(x) > key(me) || (key(x) === key(me) && x.id > me.id)) : [];
        nextTask = after[0] || ts[0] || null;
      } catch(e){ nextTask = null; }
    }
    /* v4: Shoot today — a day's sequences back to back (params.queue, qi):
       "next task" is the next sequence, and › past the last shot goes on to it */
    const Q = Array.isArray(params.queue) && params.queue.length ? params.queue : null;
    const qi = Q ? Math.max(0, +params.qi || 0) : 0;
    const qParams = (k, extra) => { const x = Q[k]; return { ...(x.id ? { id:x.id } : { host:ShotList.hostBeat(x.vlogId, x.beatId) }), queue:Q, qi:k, no:x.no, onChange:params.onChange, ...(extra || {}) }; };
    if(Q) nextTask = Q[qi + 1] ? { title:Q[qi + 1].title, q:qi + 1 } : null;
    else await findNext();
    /* the episode's guiding light (guidelight.js): the video you're styling it after */
    let guides = [];
    try {
      const vid = (Q && Q[qi] && Q[qi].vlogId) || t.vlogId;
      const ep = vid && global.GuideLight ? await Store.get('vlogs', vid) : null;
      guides = ep ? GuideLight.list(ep) : [];
    } catch(e){ guides = []; }
    const goTask = () => {
      if(!nextTask) return;
      if(Q) return Screens.replace('shoot-run', qParams(nextTask.q));
      const n = nextTask; Screens.replace('shoot-run', { id:n.id, onChange:params.onChange });
    };
    const goPrevSeq = () => { if(Q && qi > 0) Screens.replace('shoot-run', qParams(qi - 1, { atEnd:true })); };
    /* another page with shots still to take, the ones after this first */
    const openPage = () => { const later = pages.filter(k => k > pg).concat(pages.filter(k => k < pg));
      const k = later.find(k => shotsOf(t, k).some(s => !s.done)); return k == null ? null : k; };
    function toPage(k, where){
      if(!pages.includes(k)) return;
      pg = k; shots = shotsOf(t, pg); allShown = false;
      at = where === 'last' ? shots.length - 1 : where === 'open' ? firstOpen() : 0;
      render();
      sayAt(`${VC(pageName(t, pg))}.`, 300);
    }
    if(!shots.length){ el.innerHTML = `<div class="sr"><div class="sr-top"><button class="sr-x" data-x>✕</button></div><div class="sr-pic"><div class="sr-none"><b>No shots</b>Add steps or a shot page first.</div></div></div>`;
      el.querySelector('[data-x]').onclick = () => Screens.pop(); return; }
    function firstOpen(){ const k = shots.findIndex(s => !s.done); return k < 0 ? 0 : k; }
    /* params.at is a shot on the page; its parts (if any) come after it */
    const atShot = params.at != null ? shots.findIndex(x => x.i === +params.at && (params.part == null || x.j === +params.part)) : -1;
    let at = atShot >= 0 ? atShot : params.atEnd ? Math.max(0, shots.length - 1) : firstOpen();
    let clean = false, allShown = false;
    /* the script: see the shot first, then reveal its lines. Stays open or shut
       as you move between shots, and between visits. */
    let scriptOpen = false;
    try { scriptOpen = localStorage.getItem('cs4.sr.script') === '1'; } catch(e){}
    const KIND = { vo:'VO', cam:'On cam', txt:'Text' };
    const TW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';

    let lib = null;
    try { lib = global.MediaLib ? await MediaLib.load() : null; } catch(e){ lib = null; }
    const media = async s => {
      if(!s.item && s.ref && global.Refs){
        const r = await Refs.get(s.ref).catch(() => null);
        const u = r ? await Refs.src(s.ref, r).catch(() => null) : null;
        return u ? { kind: r.kind === 'video' ? 'video' : 'image', url:u } : null;
      }
      if(!s.item || !lib) return null;
      const it = MediaLib.find(lib, s.item);
      if(!it) return null;
      const u = await MediaLib.url(it).catch(() => null);
      return u ? { kind:it.kind, url:u } : null;
    };
    const picHTML = (m, small) => !m ? '' : m.kind === 'video'
      ? `<video src="${esc(m.url)}" ${small ? '' : 'autoplay'} muted loop playsinline preload="${small ? 'metadata' : 'auto'}"></video>`
      : `<img src="${esc(m.url)}" alt="">`;

    /* keep the screen on while shooting */
    let lock = null;
    const wake = async () => { try { if(navigator.wakeLock && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch(e){ lock = null; } };
    wake();
    const onVis = () => { if(document.visibilityState === 'visible' && el.isConnected) wake(); };
    document.addEventListener('visibilitychange', onVis);

    const nextAfter = k => { for(let j = 1; j <= shots.length; j++){ const n = (k + j) % shots.length; if(!shots[n].done) return n; } return -1; };

    /* a shot's number: 2, or 2.3 for the third part of shot 2's sequence */
    const num = x => x.j != null ? `${x.i + 1}.${x.n + 1}` : String(x.i + 1);
    /* the same numbers the storyboard page shows: scene 2, shot 2.3, 2.3b
       inside it (params.no is the scene's number; without it, 3 and 3b) */
    const base = params.base ? +params.base : 0;
    const tag = x => `${params.no ? params.no + '.' : ''}${x.i + 1 - base}${x.j != null ? String.fromCharCode(97 + x.n % 26) : ''}`;

    /* ---- callouts: the shot, said out loud (js/voice.js) ---- */
    const voiceOK = () => !!(global.Voice && Voice.enabled() && Voice.prefs().calls !== 'off');
    const callsOn = () => voiceOK() && Voice.prefs().calls === 'auto';
    const VC = s2 => global.Voice ? Voice.clean(s2) : String(s2 || '');
    /* "Shot 5 of 9, wide: coffee pour." / "Shot 2, part 3 of 4: …" */
    const mainN = () => new Set(shots.map(y => y.i)).size;
    const shotWords = x => {
      const main = mainN();
      const head = x.j != null ? `Shot ${x.i + 1}, part ${x.n + 1} of ${x.of}` : `Shot ${x.i + 1} of ${main}`;
      const left = shots.filter(y => !y.done).length;
      return `${head}${x.role ? ', ' + VC(x.role) : ''}: ${VC(x.text)}.${x.note ? ' ' + VC(x.note) + '.' : ''}` +
        (left > 0 && left <= 3 && !x.done ? ` ${left === 1 ? 'Last one.' : left + ' to go.'}` : '');
    };
    const say = text => { if(callsOn() && text) Voice.speak(text.replace(/\.\.+/g, '.')); };
    let navTimer = null;
    const sayAt = (pre, wait) => {
      clearTimeout(navTimer);
      const run = () => { if(el.isConnected && shots[at]) say((pre ? pre + ' ' : '') + (shots[at].done ? `Shot ${num(shots[at]).replace('.', ', part ')} is already taken.` : shotWords(shots[at]))); };
      wait ? navTimer = setTimeout(run, wait) : run();
    };
    const sayAll = () => {
      const op = openPage();
      const bits = [`That's every shot${pages.length > 1 ? ' on this page' : ''}.`];
      if(op != null) bits.push(`Next page: ${VC(pageName(t, op))}, ${shotsOf(t, op).filter(x => !x.done).length} to take.`);
      else if(nextTask) bits.push(`${Q ? 'Next sequence' : 'Next up'}: ${VC(nextTask.title)}.`);
      else bits.push('Nice work.');
      say(bits.join(' '));
    };
    const VOICE_ON = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 9h4l5-4.5v15L7 15H3z"/><path d="M15.2 8.3a5 5 0 0 1 0 7.4l-1.3-1.4a3 3 0 0 0 0-4.6zM17.7 5.6a8.6 8.6 0 0 1 0 12.8l-1.3-1.4a6.6 6.6 0 0 0 0-10z"/></svg>';
    const VOICE_OFF = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 9h4l5-4.5v15L7 15H3z"/><path d="M15 9.4l1.4-1.4 2.1 2.1 2.1-2.1 1.4 1.4-2.1 2.1 2.1 2.1-1.4 1.4-2.1-2.1-2.1 2.1-1.4-1.4 2.1-2.1z"/></svg>';
    async function render(){
      const s = shots[at];
      const nx = nextAfter(at);
      const [m, mn] = await Promise.all([media(s), nx >= 0 && nx !== at ? media(shots[nx]) : null]);
      const doneN = shots.filter(x => x.done).length;
      const pi = pages.indexOf(pg), more = pages.length > 1;
      const op = openPage();
      el.innerHTML = `<div class="sr${clean ? ' clean' : ''}">
        <div class="sr-top"><button class="sr-x" data-x aria-label="Close shoot mode">✕</button>
          <div class="sr-ttl">${esc(t.title)}</div>
          ${global.Devices ? `<button class="sr-dev" data-srdev title="What you're shooting on — every shot you tick gets it">${esc(Devices.last() || 'Shooting on…')}</button>` : ''}
          <div class="sr-n">${at + 1} / ${shots.length}</div>
          ${voiceOK() ? `<button class="sr-voice${callsOn() ? ' on' : ''}" data-srvoice aria-pressed="${callsOn()}"
            aria-label="${callsOn() ? 'Callouts on every shot — tap to stop' : 'Say this shot'}" title="${callsOn() ? 'Tap: stop calling out shots · Hold: same' : 'Tap: say this shot · Hold: call out every shot'}">${VOICE_ON}</button>` : ''}
          ${nextTask ? `<button class="sr-skip" data-nexttask title="Next: ${esc(nextTask.title)}">⏭<span> ${Q ? 'Next sequence' : 'Next task'}</span></button>` : ''}</div>
        ${Q ? `<div class="sr-q">Sequence ${qi + 1} of ${Q.length} · <b>${esc(Q[qi].title)}</b>${nextTask ? ` · then ${esc(nextTask.title)}` : ' · the last one today'}</div>` : ''}
        ${more ? `<div class="sr-pages"><button data-pgprev aria-label="Previous page" ${pi <= 0 ? 'disabled' : ''}>‹</button>
          <span>Page ${pi + 1} of ${pages.length} · <b>${esc(pageName(t, pg))}</b></span>
          <button data-pgnext aria-label="Next page" ${pi >= pages.length - 1 ? 'disabled' : ''}>›</button></div>` : ''}
        <div class="sr-dots">${shots.map((x, k) => `<i class="${x.done ? 'done' : ''}${k === at ? ' on' : ''}${x.j != null ? ' part' : ''}" data-go="${k}" title="Shot ${tag(x)}"></i>`).join('')}</div>
        <div class="sr-pic" data-pic>${m ? picHTML(m) : `<div class="sr-none"><b>${tag(s)}</b>No reference frame for this shot</div>`}
          ${s.done ? '<span class="sr-taken">✓ Taken</span>' : ''}
          ${at === 0 && global.StarPick ? '<span class="sr-holdtip">Tap: clean view · Hold: swap the frame</span>' : ''}</div>
        <div class="sr-cap">
          <p class="sr-k">Shot ${tag(s)}${s.j != null ? ` · part ${s.n + 1} of ${s.of} · ${esc(s.parent)}` : ''}${s.role ? ' · ' + esc(s.role) : ''}${s.beat ? ' · ' + esc(s.beat) : ''}</p>
          <p class="sr-t">${esc(s.text)}</p>
          ${s.desc ? `<p class="sr-desc">${esc(s.desc)}</p>` : ''}
          ${s.spec ? `<p class="sr-note">${esc(s.spec)}</p>` : ''}
          ${s.note ? `<p class="sr-note">${esc(s.note)}</p>` : ''}
          ${guides.length ? GuideLight.shootButton(guides) : ''}
          ${s.vref && global.RefClip ? `<button class="sr-tw sr-vref" data-vref title="${esc(s.vref.n || 'Play just that section')}">▶ Reference · ${esc(RefClip.site(s.vref.url))} · ${esc(RefClip.label(s.vref))}</button>` : ''}
          ${s.lines.length ? `<button class="sr-tw${scriptOpen ? ' on' : ''}" data-script aria-expanded="${scriptOpen}">${TW} ${scriptOpen ? 'Hide the script' : `Script for this shot · ${s.lines.length} line${s.lines.length === 1 ? '' : 's'}`}</button>
            ${scriptOpen ? `<div class="sr-lines">${s.lines.map(l => `<div class="sr-line"><i class="${l.k || 'vo'}">${KIND[l.k] || 'VO'}</i><span>${esc(l.t)}</span></div>`).join('')}</div>` : ''}` : ''}
          <div class="sr-next">${nx >= 0 && nx !== at ? `${mn ? `<span class="th">${picHTML(mn, true)}</span>` : ''}<span>Up next · <b>${tag(shots[nx])} ${esc(shots[nx].text)}</b>${shots[nx].n === 0 ? ` · ▦ ${shots[nx].of} inside shot ${shots[nx].i + 1}` : ''}${at === shots.length - 1 && pi < pages.length - 1 ? ` · › for ${esc(pageName(t, pages[pi + 1]))}` : ''}</span>`
            : op != null ? `<span>Then the next page · <b>${esc(pageName(t, op))}</b></span>`
            : doneN === shots.length ? '<span>Every shot is taken</span>' : '<span>This is the last one left</span>'}</div>
        </div>
        <div class="sr-bar">
          <button data-prev aria-label="${at === 0 && pi > 0 ? 'Previous page' : 'Previous shot'}" ${at === 0 && pi <= 0 && !(Q && qi > 0) ? 'disabled' : ''}>‹</button>
          <button class="sr-go${s.done ? ' undo' : ''}" data-got>${s.done ? '✓ Taken — undo' : 'Got it'}</button>
          <button data-next aria-label="${at === shots.length - 1 && pi < pages.length - 1 ? 'Next page' : at === shots.length - 1 && Q && nextTask ? 'Next sequence' : 'Next shot'}" ${at === shots.length - 1 && pi >= pages.length - 1 && !(Q && nextTask) ? 'disabled' : ''}>›</button>
        </div>
        ${allShown ? `<div class="sr-all"><h2>All ${shots.length} shots taken</h2><p>${esc(t.title)}${more ? ' · ' + esc(pageName(t, pg)) : ''}</p>
          ${t.view === 'done' ? '<p>The task is ticked off too.</p>' : ''}
          ${op != null ? `<button class="sr-go" data-nextpage>Next page →<small>${esc(pageName(t, op))} · ${shotsOf(t, op).filter(x => !x.done).length} to take</small></button>` : ''}
          ${nextTask ? `<button class="${op == null ? 'sr-go' : ''}" data-nexttask>${Q ? 'Next sequence' : 'Next shoot task'} →<small>${esc(nextTask.title)}</small></button>` : ''}
          <button class="${op == null && !nextTask ? 'sr-go' : ''}" data-x>${Q && !nextTask ? 'Done for today' : `Back to ${HO ? 'the shots' : 'the task'}`}</button><button data-review>Look through them again</button></div>` : ''}
      </div>`;
      /* hold 🔊: switch between "When I tap" and "Every shot" */
      const vb = el.querySelector('[data-srvoice]');
      if(vb) U.onHold(vb, () => {
        const auto = !callsOn();
        Voice.setPrefs({ calls: auto ? 'auto' : 'tap' });
        if(auto) sayAt('Calling out every shot.'); else { Voice.stop(); U.toast('Callouts off — tap 🔊 to hear a shot'); }
        render();
      });
      /* hold the picture to swap it for another starred frame — today only */
      const pic = el.querySelector('[data-pic]');
      if(pic && global.StarPick) U.onHold(pic, () => {
        const s2 = shots[at];
        StarPick.open({ title:`Shot ${num(s2)} — swap its frame for today`, clear:!!s2.item, onPick: async uid => {
          if(HO){ applyFrame(t, s2.i, uid, pg, s2.j); await HO.save(t); await reload(); return render(); }
          const fresh = await setFrame(id, s2.i, uid, pg, s2.j);
          if(fresh){ t = fresh; pages = pagesOf(t); shots = shotsOf(t, pg); }
          await render();
          if(t.pageFrom && t.pageFrom.template) U.toast(`Swapped for today — “${t.pageFrom.template}” stays as it is`);
        } });
      });
    }

    const go = k => {
      const pi = pages.indexOf(pg);
      if(k >= shots.length){ if(pi < pages.length - 1) toPage(pages[pi + 1], 'first'); else if(Q && nextTask) goTask(); return; }
      if(k < 0){ if(pi > 0) toPage(pages[pi - 1], 'last'); else if(Q && qi > 0) goPrevSeq(); return; }
      at = k; render();
      sayAt('', 700);   /* after you stop flicking */
    };
    async function got(){
      const s = shots[at];
      const v = !s.done;
      const dev = global.Devices ? Devices.last() : '';
      if(HO){ applyDone(t, s.i, v, pg, s.j, dev); await HO.save(t); await reload(); }
      else {
        const fresh = await setDone(id, s.i, v, pg, s.j, dev);
        if(fresh){ t = fresh; pages = pagesOf(t); shots = shotsOf(t, pg); }
      }
      if(!v) return render();
      if(navigator.vibrate) try { navigator.vibrate(30); } catch(e){}
      const n = nextAfter(at);
      if(n < 0){ allShown = true; sayAll(); return render(); }
      at = n; render();
      sayAt('Got it.');
    }

    el.addEventListener('click', e => {
      if(e.target.closest('[data-x]')) return Screens.pop();
      if(e.target.closest('[data-review]')){ allShown = false; at = 0; return render(); }
      if(e.target.closest('[data-nextpage]')){ const k = openPage(); if(k != null) toPage(k, 'open'); return; }
      if(e.target.closest('[data-nexttask]')) return goTask();
      if(e.target.closest('[data-pgnext]')){ const pi = pages.indexOf(pg); if(pi < pages.length - 1) toPage(pages[pi + 1], 'open'); return; }
      if(e.target.closest('[data-pgprev]')){ const pi = pages.indexOf(pg); if(pi > 0) toPage(pages[pi - 1], 'open'); return; }
      if(e.target.closest('[data-got]')) return got();
      if(e.target.closest('[data-srvoice]')){
        /* Every shot: a tap quiets it. When I tap: a tap says this shot. */
        if(callsOn()){ Voice.setPrefs({ calls:'tap' }); Voice.stop(); U.toast('Callouts off — tap 🔊 to hear a shot, hold for every shot'); return render(); }
        clearTimeout(navTimer);
        const x = shots[at];
        if(x) Voice.speak(x.done ? `Shot ${num(x).replace('.', ', part ')} is already taken. ${shotWords(x)}` : shotWords(x));
        return;
      }
      if(e.target.closest('[data-srdev]')){ (async () => { const d = await Devices.pick('What are you shooting on?', Devices.last()); if(d !== null){ Devices.setLast(d); render(); } })(); return; }
      if(e.target.closest('[data-srguide]')) return GuideLight.play(guides, 0);
      if(e.target.closest('[data-vref]')){ const s = shots[at]; if(s && s.vref) RefClip.play(s.vref, s.text); return; }
      if(e.target.closest('[data-script]')){ scriptOpen = !scriptOpen; try { localStorage.setItem('cs4.sr.script', scriptOpen ? '1' : '0'); } catch(err){} return render(); }
      if(e.target.closest('[data-prev]')) return go(at - 1);
      if(e.target.closest('[data-next]')) return go(at + 1);
      const d = e.target.closest('[data-go]'); if(d) return go(+d.dataset.go);
      if(e.target.closest('[data-pic]')){ clean = !clean; el.querySelector('.sr').classList.toggle('clean', clean); }
    });
    /* swipe between shots */
    let sx = null, sy = 0;
    el.addEventListener('touchstart', e => { const p = e.touches[0]; sx = p.clientX; sy = p.clientY; }, { passive:true });
    el.addEventListener('touchend', e => {
      if(sx == null) return;
      const p = e.changedTouches[0], dx = p.clientX - sx, dy = p.clientY - sy;
      sx = null;
      if(Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) go(at + (dx < 0 ? 1 : -1));
    }, { passive:true });
    const onKey = e => {
      if(!el.isConnected){ document.removeEventListener('keydown', onKey); return; }
      if(/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) return;
      if(global.SwipePlayer && SwipePlayer.isOpen()) return;      /* watching the guiding light */
      if(e.key === 'ArrowRight') go(at + 1);
      else if(e.key === 'ArrowLeft') go(at - 1);
      else if(e.key === ' ' || e.key === 'Enter'){ e.preventDefault(); got(); }
      else if(e.key === 'PageDown' || e.key === ']'){ const pi = pages.indexOf(pg); if(pi < pages.length - 1) toPage(pages[pi + 1], 'open'); }
      else if(e.key === 'PageUp' || e.key === '['){ const pi = pages.indexOf(pg); if(pi > 0) toPage(pages[pi - 1], 'open'); }
      else if(e.key === 's' || e.key === 'S'){ scriptOpen = !scriptOpen; try { localStorage.setItem('cs4.sr.script', scriptOpen ? '1' : '0'); } catch(err){} render(); }
      /* Esc: screens.js already closes the top screen — popping here too closed two */
    };
    document.addEventListener('keydown', onKey);
    /* let go of the screen lock and listeners once closed */
    const mo = new MutationObserver(() => { if(!el.isConnected){ mo.disconnect(); document.removeEventListener('keydown', onKey);
      clearTimeout(navTimer); try { if(global.Voice && Voice.speaking()) Voice.stop(); } catch(e){}
      document.removeEventListener('visibilitychange', onVis); try { lock && lock.release(); } catch(e){}
      /* the screen underneath shows the ticks made here */
      try { params.onChange && params.onChange(); } catch(e){} } });
    mo.observe(document.getElementById('screens') || document.body, { childList:true });

    await render();
    /* where you start: the task, how far along, the shot in front of you */
    if(!params.quietStart){
      const doneN = shots.filter(x => x.done).length, main = mainN();
      if(doneN === shots.length) say(`${VC(t.title)}. Every shot is already taken.`);
      else sayAt(`${VC(t.title)}. ${main} shot${main === 1 ? '' : 's'}${doneN ? `, ${doneN} done` : ''}.`);
    }
  }

  Screens.register('shoot-run', mount);
  global.ShootRun = { shotsOf, pagesOf, setDone, setFrame, applyDone, applyFrame, open: (id, at, page) => Screens.push('shoot-run', { id, at, page }) };
})(window);
