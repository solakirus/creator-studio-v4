/* The storyboard page (Kris, 27 Dec 2026) — a whole video on one full page.

   Covers    one picture per scene. A scene is a vlog's sequence, or a beat of
             a clip. Tap it to see its shots.
   A scene   its shots. A shot can hold shots of its own ("Making coffee": the
             beans, the kettle, the pour); then it is a folder for them, and
             those are what gets filmed. Tap it to go in.
   List      every scene, shot and sub-shot as rows, to name and describe in
             one go. Enter: the next shot. Tab: put it inside the one above.
   Panel     one shot: its picture (Library, Swipe File, photo, sketch), words,
             what is said, type, move, length, the cut to the next one.

   Nothing is copied: it edits the sequence's or clip's own shot list, the one
   the day screen, the Steps, shoot mode and the Edit cut list read. Shots are
   numbered by where they are: scene 2, shot 2.3, 2.3b inside it.

     Screens.push('story-page', { vlogId, actId? } | { clipId })
     Screens.push('story-day',  { day? })     that day's scenes in the order
                                              you film them → shoot mode
     Screens.push('story-home')               pick a video, or start one

   A vlog's day has a story (daystory.js): the bar under its name picks it.

   Data: a sequence keeps title, purpose (the description), day, at, place and
   shots; a shot keeps cover:true when it is its scene's picture; the shots
   inside one are shot.seq.slots, as on the task pages. */
(function(global){
  const esc = s => U.esc(s);
  const rid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const letter = i => i < 26 ? String.fromCharCode(97 + i) : letter(Math.floor(i / 26) - 1) + letter(i % 26);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const len = s => s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${Math.round(s)}s`;
  const fmtT = at => { const m = /^(\d{1,2}):(\d{2})/.exec(String(at || '')); if(!m) return ''; const h = +m[1]; return `${(h % 12) || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`; };
  const dash = v => v && v !== '—' ? v : '';
  const wordsOf = s => !!(s.text || s.item);

  /* ------------------------------------------------------------ the shots */
  const kids = s => s.seq && Array.isArray(s.seq.slots) ? s.seq.slots : [];
  const isGroup = s => kids(s).some(wordsOf);
  const leaves = s => isGroup(s) ? kids(s).filter(wordsOf) : [s];
  const doneOf = s => !!s.done || (isGroup(s) && leaves(s).every(x => x.done));
  const tally = shots => { let n = 0, d = 0, secs = 0; shots.forEach(s => leaves(s).forEach(x => { n++; if(x.done || s.done) d++; secs += +x.secs || 0; })); return { n, d, secs }; };
  const picOf = s => s.item || (kids(s).find(x => x.item) || {}).item || '';
  const coverOf = shots => { const c = shots.find(s => s.cover && picOf(s)) || shots.find(picOf); return c ? picOf(c) : ''; };
  const blank = o => ({ id:rid('s'), text:'', desc:'', note:'', role:'', item:'', framing:'', movement:'', done:false, ...(o || {}) });
  const spec = s => [dash(s.framing), dash(s.movement), +s.secs > 0 ? len(+s.secs) : ''].filter(Boolean).join(' · ');
  const fresh = s => { const c = JSON.parse(JSON.stringify(s)); c.id = rid('s'); c.done = false; delete c.doneAt; delete c.cover; kids(c).forEach(x => { x.id = rid('s'); x.done = false; }); return c; };
  /* put a shot inside another. The first time, what the outer shot already had
     to film (its picture, its lines) becomes the first one inside, so nothing
     planned drops out of the shoot. */
  function putInside(outer, list){
    if(!kids(outer).length){
      const base = global.Notebook ? Notebook.stepsPage(outer.text || 'Shots') : { layout:'steps', fields:{} };
      outer.seq = { ...base, id:rid('p'), name:'Sequence · ' + (outer.text || 'Shots'), slots:[] };
      if(outer.item || (outer.lines || []).some(l => String(l.t || '').trim())){
        const c = fresh(outer); delete c.seq; c.done = !!outer.done; outer.seq.slots.push(c);
        delete outer.lines;
      }
    }
    outer.seq.slots.push(...list);
    outer.done = false;
  }

  /* ------------------------------------------------------------ the video
     open(params) → { kind, id, title, kicker, groups:[{ id, title, scenes }],
       load(), save(scene), addScene(group), removeScene, moveScene }.
     A save writes only the scene that changed onto the record as it is now,
     so a tick that came in from the phone meanwhile isn't undone. */
  const dayText = async (day, long) => day == null ? '' : new Date(await Data.dayToDate(day)).toLocaleDateString(undefined, long ? { weekday:'long', month:'long', day:'numeric' } : { weekday:'short', month:'short', day:'numeric' });

  function readShots(list){
    const raw = (Array.isArray(list) ? list : []).filter(x => x != null && (typeof x !== 'string' || x.trim()));
    return ShotList.norm(raw).map(s => { if(s.seq) kids(s).forEach(x => { if(!x.id) x.id = rid('s'); }); return s; });
  }
  /* a shot with nothing in it isn't kept by the shot list, so it is named */
  const cleanShots = list => list.map((s, i) => {
    const m = ShotList.extras({ id:s.id, text:s.text || (s.item ? '' : `Shot ${i + 1}`), note:s.note || '', framing:dash(s.framing), movement:dash(s.movement), role:s.role || '', item:s.item || '', done:doneOf(s) }, s);
    if(!kids(s).length) delete m.seq;
    return m;
  });
  /* ticks made elsewhere since this page read the shots win, unless ticked here */
  function mergeTicks(mine, stored, touched){
    const flat = l => (l || []).flatMap(s => s && typeof s === 'object' ? [s, ...kids(s)] : []);
    const was = new Map(flat(stored).filter(x => x.id).map(x => [x.id, x]));
    flat(mine).forEach(s => { const o = was.get(s.id); if(o && !touched.has(s.id)) s.done = !!o.done; });
  }

  function openVideo(P){
    const touched = new Set();
    const V = { kind:P.clipId ? 'clip' : 'vlog', id:P.clipId || P.vlogId, title:'', kicker:'', groups:[], touched };
    let chain = Promise.resolve();
    const queue = f => (chain = chain.then(f).catch(e => { console.error('storyboard save', e); U.toast('That change didn’t save — ' + (e.message || e)); }));
    V.idle = () => chain;
    V.scenes = () => V.groups.flatMap(g => g.scenes);
    const scene = o => ({ key:'', name:'', desc:'', day:null, at:null, place:'', taskId:null, part:'', hint:'', shots:[], ...o });
    const pull = async (sc, id) => { const t = id ? await Store.get('tasks', id).catch(() => null) : null; if(t) ShotList.takeTicks(sc.shots, t, true); return t; };

    if(V.kind === 'vlog'){
      const beatIn = (v, id) => { for(const a of v.acts || []) for(const b of a.beats || []) if(b.id === id) return { a, b }; return null; };
      V.load = async () => {
        const v = await Store.get('vlogs', V.id);
        if(!v) return false;
        V.title = v.title || 'Vlog'; V.kicker = v.week ? `Vlog, week ${v.week}` : 'Vlog';
        V.groups = []; V.missing = P.actId || (v.format && v.format !== 'weekly') ? [] : DayStory.missing(v);
        const kinds = await DayStory.all();
        for(const a of v.acts || []){
          if(P.actId && a.id !== P.actId) continue;
          const g = { id:a.id, title:a.title || '', day:a.day ?? null, act:a, isDay:DayStory.isDay(a), story:kinds.find(s => s.id === a.story) || null, scenes:[] };
          for(const b of a.beats || []){
            const sc = scene({ key:b.id, name:b.title || '', desc:b.purpose || '', day:b.day ?? null, at:b.at || null, place:b.place || '', taskId:b.taskId || null, part:b.part || '', hint:b.hint || '', shots:readShots(b.shots) });
            await pull(sc, b.taskId);
            g.scenes.push(sc);
          }
          V.groups.push(g);
        }
        if(P.actId && V.groups[0]){ V.kicker = V.title; V.title = V.groups[0].title || V.title; }
        return true;
      };
      V.save = sc => queue(async () => {
        const v = await Store.get('vlogs', V.id), f = v && beatIn(v, sc.key);
        if(!f) return;
        const b = f.b;
        mergeTicks(sc.shots, b.shots, touched);
        b.title = sc.name || 'Scene'; b.purpose = sc.desc; b.day = sc.day; b.at = sc.at;
        if(sc.place) b.place = sc.place; else delete b.place;
        b.shots = cleanShots(sc.shots); b.shotsSig = '';
        await Store.put('vlogs', v);
        if(b.taskId) await ShotList.refreshTask(b.taskId, b.shots, { title:b.title, day:b.day, at:b.at });
        if(global.Data && Data.invalidate) Data.invalidate();
      });
      V.addScene = async (gid, ready) => {
        const v = await Store.get('vlogs', V.id);
        v.acts = v.acts || [];
        let a = v.acts.find(x => x.id === gid) || v.acts[0];
        if(!a){ a = { id:rid('a'), title:'Scenes', day:null, beats:[] }; v.acts.push(a); }
        a.beats = a.beats || [];
        const b = ready || { id:rid('b'), title:'New scene', purpose:'', setup:'talking', script:'', sourceId:null, shots:[], day:a.day ?? null, at:null, done:false, clipId:null };
        a.beats.push(b); await Store.put('vlogs', v); await V.load(); return b.id;
      };
      V.removeScene = async key => {
        const v = await Store.get('vlogs', V.id), f = beatIn(v, key);
        if(!f) return null;
        const at = f.a.beats.indexOf(f.b); f.a.beats.splice(at, 1);
        const task = f.b.taskId ? await Store.get('tasks', f.b.taskId).catch(() => null) : null;
        if(task){ await Store.del('tasks', task.id); Data.invalidate('tasks'); }
        await Store.put('vlogs', v); await V.load();
        return async () => { const w = await Store.get('vlogs', V.id), a = (w.acts || []).find(x => x.id === f.a.id); if(!a) return;
          a.beats.splice(at, 0, f.b); if(task){ await Store.put('tasks', task); Data.invalidate('tasks'); } await Store.put('vlogs', w); await V.load(); };
      };
      /* to another place, or another day's group */
      V.moveScene = async (key, gid, before) => {
        const v = await Store.get('vlogs', V.id), f = beatIn(v, key), to = (v.acts || []).find(x => x.id === gid);
        if(!f || !to) return;
        f.a.beats.splice(f.a.beats.indexOf(f.b), 1);
        to.beats = to.beats || [];
        const i = before ? to.beats.findIndex(x => x.id === before) : -1;
        to.beats.splice(i < 0 ? to.beats.length : i, 0, f.b);
        if(to !== f.a && to.day != null){ f.b.day = to.day;
          if(f.b.taskId){ const t = await Store.get('tasks', f.b.taskId).catch(() => null); if(t){ t.day = to.day; await Store.put('tasks', t); Data.invalidate('tasks'); } } }
        await Store.put('vlogs', v); await V.load();
      };
      V.shoot = async (sc, no, extra) => { const t = sc.taskId ? await Store.get('tasks', sc.taskId).catch(() => null) : null;
        return { ...(t ? { id:t.id } : { host:ShotList.hostBeat(V.id, sc.key) }), no, ...(extra || {}) }; };
      return V;
    }

    /* a clip: its beats are the scenes; the whole clip is filmed on one day */
    const get = () => Store.get('clips', V.id);
    const planOf = c => { c.plan = c.plan || {}; if(!Array.isArray(c.plan.beats)) c.plan.beats = []; if(!Array.isArray(c.plan.beatGuide)) c.plan.beatGuide = []; return c.plan; };
    V.load = async () => {
      const c = await get();
      if(!c) return false;
      const p = planOf(c);
      V.title = c.title || 'Untitled clip'; V.kicker = c.channel ? 'Clip · ' + c.channel : 'Clip';
      const shots = readShots(Array.isArray(c.shotList) ? c.shotList : c.shots);
      const t = await pull({ shots }, c.shootTaskId);
      const names = p.beats.length ? p.beats : [''];
      const scenes = names.map((n, i) => scene({ key:'c' + i, name:n || '', desc:p.beatGuide[i] || '', day:t ? t.day : null, at:t ? t.at || null : null, taskId:t ? t.id : null }));
      let cur = 0;
      shots.forEach(s => { if(s.beat != null && s.beat >= 0 && s.beat < scenes.length) cur = s.beat; scenes[cur].shots.push(s); });
      scenes.forEach(sc => { sc.place = (sc.shots.find(s => s.location) || {}).location || ''; });
      V.groups = [{ id:'clip', title:'', scenes }];
      return true;
    };
    const write = async c => {
      const p = planOf(c), all = V.scenes();
      const flat = all.flatMap(sc => sc.shots);
      mergeTicks(flat, Array.isArray(c.shotList) ? c.shotList : [], touched);
      const plain = all.length === 1 && !all[0].name && !all[0].desc;      /* a clip with no structure keeps none */
      p.beats = plain ? [] : all.map((sc, i) => sc.name || 'Scene ' + (i + 1));
      p.beatGuide = plain ? [] : all.map(sc => sc.desc || '');
      all.forEach((sc, i) => sc.shots.forEach(s => { if(plain) delete s.beat; else s.beat = i; }));
      c.shotList = cleanShots(flat); c.shots = c.shotList.map(s => s.text || 'Shot'); c.shotsSig = '';
      await Data.saveClip(c);
      if(c.shootTaskId) await ShotList.refreshTask(c.shootTaskId, c.shotList, { name:c.title, beatNames:p.beats });
    };
    const rekey = () => V.scenes().forEach((sc, i) => { sc.key = 'c' + i; });
    V.save = () => queue(async () => { const c = await get(); if(c) await write(c); });
    V.addScene = async () => { const g = V.groups[0]; if(g.scenes.length === 1 && !g.scenes[0].name) g.scenes[0].name = 'Scene 1';
      const f = g.scenes[0]; g.scenes.push(scene({ name:'New scene', day:f.day, at:f.at, taskId:f.taskId })); rekey(); await V.save(); return 'c' + (g.scenes.length - 1); };
    V.removeScene = async key => { const g = V.groups[0], i = g.scenes.findIndex(x => x.key === key), was = g.scenes[i];
      if(i < 0) return null;
      if(g.scenes.length === 1) g.scenes = [scene({ day:was.day, at:was.at, taskId:was.taskId })]; else g.scenes.splice(i, 1);
      const only = g.scenes.length === 1 && !g.scenes[0].name && !g.scenes[0].shots.length;
      rekey(); await V.save();
      return async () => { if(only) g.scenes = [was]; else g.scenes.splice(i, 0, was); rekey(); await V.save(); }; };
    V.moveScene = async (key, gid, before) => { const g = V.groups[0], i = g.scenes.findIndex(x => x.key === key), to = before ? g.scenes.find(x => x.key === before) : null;
      const [sc] = g.scenes.splice(i, 1); g.scenes.splice(to ? g.scenes.indexOf(to) : g.scenes.length, 0, sc); rekey(); await V.save(); };
    V.setDay = async () => {
      const c = await get();
      const t = await ShotList.daySheet({ taskId:c.shootTaskId, title:c.title || 'Clip', shots:c.shotList || c.shots || [], note:(c.plan || {}).hook || '', beatNames:planOf(c).beats, extra:{ clipId:c.id, channel:c.channel || null } });
      if(t === undefined) return false;
      const c2 = await get(); c2.shootTaskId = t ? t.id : null; await Data.saveClip(c2); await V.load(); return true;
    };
    /* the clip is one run of shots: a scene starts at its first one */
    V.shoot = async (sc, no, extra) => {
      const base = V.scenes().slice(0, V.scenes().indexOf(sc)).reduce((n, x) => n + x.shots.length, 0);
      const t = sc.taskId ? await Store.get('tasks', sc.taskId).catch(() => null) : null;
      const e = { ...(extra || {}) };
      if(e.at == null){ const k = sc.shots.findIndex(s => !doneOf(s)); e.at = k < 0 ? 0 : k; }
      e.at += base;
      return { ...(t ? { id:t.id } : { host:ShotList.hostClip(V.id) }), ...e };
    };
    return V;
  }

  /* ------------------------------------------------------------ the page */
  const ROLES = () => (global.ShotTemplates && ShotTemplates.ROLES) || ['Action', 'Insert', 'B-roll', 'Talking', 'Reaction', 'Transition'];
  const SIZES = () => ((global.ShotTemplates && ShotTemplates.SIZES) || ['Wide', 'Medium', 'Close-up']).filter(x => x !== '—');
  const MOVES = () => ((global.ShotTemplates && ShotTemplates.MOVES) || ['Static', 'Handheld', 'Pan']).filter(x => x !== '—');
  const THENS = () => ((global.ShotTemplates && ShotTemplates.TRANSITIONS) || ['Cut', 'Dissolve']).filter(x => x !== 'End');
  const KINDS = { vo:'VO', cam:'CAM', txt:'TXT' }, KIND_TIP = { vo:'Voiceover', cam:'Said to camera', txt:'Words on screen' }, KIND_NEXT = { vo:'cam', cam:'txt', txt:'vo' };
  const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const pic = (uid, cls) => uid ? `<span class="sbp-pic ${cls || ''}" data-slpic="${esc(uid)}"></span>` : `<span class="sbp-pic none ${cls || ''}"></span>`;
  const opts = (list, v, none) => [`<option value="">${none}</option>`].concat((v && !list.includes(v) ? [v] : []).concat(list).map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`)).join('');
  const wide = () => global.innerWidth >= 900;

  async function mount(el, params){
    css();
    el.classList.add('sbp-screen');
    const V = openVideo(params);
    if(!await V.load()){ el.innerHTML = Screens.bar({ title:'Storyboard' }) + '<div class="view"><div class="empty"><b>Gone</b>That video isn’t here any more.</div></div>'; return; }
    /* where you are: at = [] the covers · [scene] · [scene, shot] inside a group */
    /* the shell mounts a screen afresh when something above it changed data, so
       where you were is kept with its params */
    const st0 = params._st || {};
    let at = st0.at || (params.scene ? [params.scene] : []), view = st0.view || 'covers', open = st0.open || null, saveT = null, dirty = new Set();
    const labels = new Map();                                   /* day → "Fri, Jan 1" */
    async function dates(){ for(const d of new Set(V.scenes().map(s => s.day).concat(V.groups.map(g => g.day)))) if(d != null && !labels.has(d)) labels.set(d, await dayText(d)); }
    const when = sc => sc.day == null ? 'Pick a day' : labels.get(sc.day) + (sc.at ? ' · ' + fmtT(sc.at) : '');
    const sceneNo = sc => V.scenes().indexOf(sc) + 1;
    const nameOf = sc => sc.name || (V.kind === 'clip' && V.scenes().length === 1 ? 'All shots' : 'Scene ' + sceneNo(sc));
    const cur = () => {
      const sc = V.scenes().find(x => x.key === at[0]);
      if(!sc) return {};
      const g = at[1] ? sc.shots.find(s => s.id === at[1]) : null;
      return { sc, group:g || null, list:g ? kids(g) : sc.shots };
    };
    /* a shot anywhere, by id: its scene, the list it is in, the group around it */
    function find(id){
      for(const sc of V.scenes()) for(const s of sc.shots){
        if(s.id === id) return { sc, s, list:sc.shots, group:null };
        const k = kids(s).find(x => x.id === id);
        if(k) return { sc, s:k, list:kids(s), group:s };
      }
      return null;
    }
    const noOf = f => { const base = `${sceneNo(f.sc)}.${f.sc.shots.indexOf(f.group || f.s) + 1}`; return f.group ? base + letter(kids(f.group).indexOf(f.s)) : base; };
    async function flush(){ clearTimeout(saveT); const d = [...dirty]; dirty.clear(); if(V.kind === 'clip'){ if(d.length) V.save(); } else d.forEach(sc => V.save(sc)); await V.idle(); if(d.length) changed = true; }
    /* the screen underneath reads the video again once, as you leave */
    let changed = false;
    async function leave(){ await flush(); if(changed){ changed = false; if(params.onChange) params.onChange(); } }
    const save = (sc, ms) => { dirty.add(sc); clearTimeout(saveT); saveT = setTimeout(flush, ms == null ? 500 : ms); };
    const reload = async () => { await V.load(); if(at[0] && !cur().sc) at = []; if(at[1] && !cur().group) at = at.slice(0, 1); if(open && !find(open)) open = null; await dates(); draw(); };

    /* ---- drawing ---- */
    function head(){
      const { sc, group } = cur(), all = V.scenes(), t = tally(all.flatMap(s => s.shots));
      const title = group ? group.text || 'Shot' : sc ? nameOf(sc) : V.title;
      const crumb = view === 'list' || !sc ? `${esc(V.kicker)} · ${plural(all.length, 'scene')}, ${plural(t.n, 'shot')}${t.secs ? ' · ' + len(t.secs) : ''}${t.d ? ` · ${t.d} filmed` : ''}`
        : `<button data-up="0">${esc(V.title)}</button> › ${group ? `<button data-up="1">${sceneNo(sc)} ${esc(nameOf(sc))}</button> › ${noOf({ sc, s:group })}` : 'Scene ' + sceneNo(sc)}`;
      return `<header class="sbp-head">
        <button class="sbp-back" data-back aria-label="Back">${U.ICON.chevL}</button>
        <div class="sbp-ttl"><p>${crumb}</p><h1>${esc(view === 'list' ? V.title : title)}</h1></div>
        <div class="sbp-acts"><div class="sbp-seg" role="tablist"><button role="tab" data-view="covers" aria-selected="${view === 'covers'}">Covers</button><button role="tab" data-view="list" aria-selected="${view === 'list'}">List</button></div>
          ${global.print && !(global.MediaLib && MediaLib.phone && MediaLib.phone()) ? '<button class="sbp-btn sbp-wideonly" data-print>Print</button>' : ''}
          ${all.some(s => s.shots.some(picOf)) ? `<span class="sbp-wideonly">${ShotList.motionBtn()}</span>` : ''}
          ${global.MediaLib && MediaLib.phone && MediaLib.phone() ? '' : '<button class="sbp-btn sbp-wideonly" data-send>Send to phone</button>'}
          <button class="sbp-btn go" data-shoot>${view === 'list' || !sc ? 'Shoot day' : group ? 'Shoot this group' : 'Shoot this scene'}</button></div>
      </header>`;
    }
    function coverCard(sc){
      const t = tally(sc.shots), n = sceneNo(sc);
      return `<section class="sbp-cover" data-scene="${esc(sc.key)}">
        <button class="sbp-cpic" data-goscene="${esc(sc.key)}" draggable="${wide()}" aria-label="Open scene ${n}, ${esc(nameOf(sc))}">${pic(coverOf(sc.shots))}<span class="sbp-badge">${plural(t.n, 'shot')}</span></button>
        <div class="sbp-bar"><i style="width:${t.n ? Math.round(100 * t.d / t.n) : 0}%"></i></div>
        <div class="sbp-cbody"><div class="sbp-name"><b>${n}</b><input class="sbp-in" data-sf="name" data-k="${esc(sc.key)}" value="${esc(sc.name)}" placeholder="${esc(nameOf(sc))}" aria-label="Name of scene ${n}"><button class="sbp-dots" data-scmenu="${esc(sc.key)}" aria-label="More for scene ${n}">⋯</button></div>
          <textarea class="sbp-in sbp-desc" rows="1" data-sf="desc" data-k="${esc(sc.key)}" placeholder="${esc(sc.hint || 'What happens in this scene')}" aria-label="Description of scene ${n}">${esc(sc.desc)}</textarea>
          <div class="sbp-meta"><button class="sbp-chip${sc.day == null ? ' unset' : ''}" data-when="${esc(sc.key)}">${esc(when(sc))}</button>${sc.part && sc.part !== sc.name ? `<span class="sbp-part" title="${esc(sc.hint)}">${esc(sc.part)}</span>` : ''}<span>${t.d} of ${t.n} filmed${t.secs ? ' · ' + len(t.secs) : ''}</span></div></div></section>`;
    }
    function covers(){
      const many = V.groups.filter(g => g.scenes.length).length > 1 || (V.groups.length > 1);
      return V.groups.map(g => `${many ? `<h2 class="sbp-day">${esc(g.title || 'Scenes')}${g.day != null && g.isDay ? ` <small>${esc(String(labels.get(g.day)).replace(/^\w+, /, ''))}</small>` : ''}</h2>` : ''}${g.isDay ? DayStory.bar(g.act, g.story) : ''}<div class="sbp-covers">${g.scenes.map(coverCard).join('')}
        <div class="sbp-adds"><button class="sbp-add sbp-addsc${many ? ' slim' : ''}" data-addscene="${esc(g.id)}">+ Scene</button>${V.kind === 'vlog' ? `<button class="sbp-add sbp-addsc${many ? ' slim' : ''}" data-addtpl="${esc(g.id)}">+ From a template</button>` : ''}</div></div>`).join('')
        + (V.groups.length ? '' : `<div class="sbp-covers"><button class="sbp-add sbp-addsc" data-addscene="">+ Scene</button></div>`)
        + ((V.missing || []).length ? `<button class="sbp-btn sbp-7" data-adddays>${V.missing.length === 7 ? '+ Add the 7 days' : `+ Add ${V.missing.length === 1 ? esc(V.missing[0]) : 'the other ' + V.missing.length + ' days'}`}</button>` : '');
    }
    function shotCard(f){
      const { s } = f, g = isGroup(s), no = noOf(f), n = kids(s).filter(wordsOf).length;
      return `<article class="sbp-shot${g ? ' grp' : ''}${s.id === open ? ' on' : ''}" data-shot="${esc(s.id)}">
        <button class="sbp-frame" data-goshot="${esc(s.id)}" draggable="${wide()}" aria-label="Open ${no}${s.text ? ', ' + esc(s.text) : ''}">${pic(picOf(s))}
          ${picOf(s) ? '' : '<span class="sbp-hint">+ Picture</span>'}${g ? `<span class="sbp-badge">${plural(n, 'shot')} inside</span>` : ''}${doneOf(s) ? `<span class="sbp-tick">${TICK}</span>` : ''}</button>
        <div class="sbp-name"><b>${no}</b><input class="sbp-in" data-f="text" data-id="${esc(s.id)}" value="${esc(s.text)}" placeholder="Name this shot" aria-label="Name of ${no}"></div>
        <textarea class="sbp-in sbp-desc" rows="1" data-f="desc" data-id="${esc(s.id)}" placeholder="Describe it" aria-label="Description of ${no}">${esc(s.desc || '')}</textarea>
        <div class="sbp-meta"><span class="sbp-spec">${g ? 'Group' + (tally([s]).secs ? ' · ' + len(tally([s]).secs) : '') : esc(spec(s))}</span><button class="sbp-chip" data-edit="${esc(s.id)}">Edit</button></div></article>`;
    }
    function sceneView(){
      const { sc, group, list } = cur(), t = tally(group ? [group] : sc.shots);
      const no = group ? noOf({ sc, s:group }) : sceneNo(sc);
      return `<section class="sbp-scene">${pic(group ? picOf(group) : coverOf(sc.shots), 'sbp-scpic')}
        <div class="sbp-scb"><div class="sbp-name big"><b>${no}</b>${group ? `<input class="sbp-in" data-f="text" data-id="${esc(group.id)}" value="${esc(group.text)}" placeholder="Name this group" aria-label="Name of ${no}">`
            : `<input class="sbp-in" data-sf="name" data-k="${esc(sc.key)}" value="${esc(sc.name)}" placeholder="${esc(nameOf(sc))}" aria-label="Name of scene ${no}">`}</div>
          ${group ? `<textarea class="sbp-in sbp-desc" rows="1" data-f="desc" data-id="${esc(group.id)}" placeholder="What this group of shots shows" aria-label="Description of ${no}">${esc(group.desc || '')}</textarea>`
            : `<textarea class="sbp-in sbp-desc" rows="1" data-sf="desc" data-k="${esc(sc.key)}" placeholder="What happens in this scene" aria-label="Description of scene ${no}">${esc(sc.desc)}</textarea>`}
          <div class="sbp-meta"><button class="sbp-chip${sc.day == null ? ' unset' : ''}" data-when="${esc(sc.key)}">${esc(when(sc))}</button>
            <button class="sbp-chip${sc.place ? '' : ' unset'}" data-place="${esc(sc.key)}">${esc(sc.place || 'Add a place')}</button><span>${t.d} of ${t.n} filmed</span></div></div></section>
        <div class="sbp-shots">${list.map(s => shotCard({ sc, s, group })).join('')}
          <div class="sbp-addcol"><button class="sbp-add" data-addshot>+ Shot</button><button class="sbp-chip" data-addframes>Several from the Library</button></div></div>`;
    }
    function listView(){
      const row = (o) => `<div class="sbp-row l${o.l}" ${o.id ? `data-row="${esc(o.id)}"` : `data-rowsc="${esc(o.k)}"`}>
        <button class="sbp-rpic" ${o.id ? `data-edit="${esc(o.id)}"` : `data-goscene="${esc(o.k)}"`} aria-label="Open ${o.no}">${pic(o.pic)}</button><b>${o.no}</b>
        <input class="sbp-in nm" ${o.at}="${o.l ? 'text' : 'name'}" ${o.ref} value="${esc(o.name)}" placeholder="${esc(o.ph)}" aria-label="Name of ${o.no}">
        <input class="sbp-in ds" ${o.at}="desc" ${o.ref} value="${esc(o.desc)}" placeholder="Describe it" aria-label="Description of ${o.no}">
        <span class="sbp-rspec">${esc(o.spec)}</span></div>`;
      return `<p class="sbp-tip">Enter adds the next shot. Tab puts a shot inside the one above it, Shift+Tab takes it back out.</p><div class="sbp-list">${V.scenes().map(sc => {
        const n = sceneNo(sc);
        return row({ l:0, k:sc.key, no:n, at:'data-sf', ref:`data-k="${esc(sc.key)}"`, name:sc.name, ph:nameOf(sc), desc:sc.desc, pic:coverOf(sc.shots), spec:sc.day == null ? '' : when(sc) })
          + sc.shots.map(s => row({ l:1, id:s.id, no:noOf({ sc, s }), at:'data-f', ref:`data-id="${esc(s.id)}"`, name:s.text, ph:'Name this shot', desc:s.desc || '', pic:picOf(s), spec:isGroup(s) ? 'Group' : spec(s) })
            + kids(s).map(x => row({ l:2, id:x.id, no:noOf({ sc, s:x, group:s }), at:'data-f', ref:`data-id="${esc(x.id)}"`, name:x.text || '', ph:'Name this shot', desc:x.desc || '', pic:x.item || '', spec:spec(x) })).join('')).join('')
          + `<button class="sbp-chip sbp-rowadd" data-rowadd="${esc(sc.key)}">+ Shot in ${n}</button>`; }).join('')}</div>`;
    }
    function panel(){
      const f = open && find(open);
      if(!f) return '';
      const { s, sc, group, list } = f, g = isGroup(s), i = list.indexOf(s), no = noOf(f);
      const top = group || s, isCover = sc.shots.find(x => x.cover) === top || (!sc.shots.some(x => x.cover) && sc.shots.find(picOf) === top);
      const lines = Array.isArray(s.lines) ? s.lines : [];
      const tr = s.tr && (s.tr.n || (s.tr.id && 'Transition')) || 'Cut';
      return `<aside class="sbp-panel" aria-label="Shot ${no}">
        <div class="sbp-ph"><h2>${g ? 'Group' : 'Shot'} ${no}</h2><button class="sbp-x" data-close aria-label="Close">×</button></div>
        <div class="sbp-ppic">${pic(picOf(s))}${picOf(s) ? '' : '<span class="sbp-hint">No picture yet</span>'}</div>
        <div class="sbp-src"><button data-src="library">Library</button><button data-src="swipe">Swipe File</button><button data-src="photo">Photo</button><button data-src="sketch">Sketch</button></div>
        ${s.item ? `<div class="sbp-two">${group ? `<button class="sbp-btn${group.item === s.item ? ' picked' : ''}" data-gcover>${group.item === s.item ? 'Group’s picture' : 'Use for the group'}</button>` : `<button class="sbp-btn${isCover ? ' picked' : ''}" data-mkcover>${isCover ? 'This is the scene cover' : 'Make it the scene cover'}</button>`}
          <button class="sbp-btn" data-nopic>Take it off</button></div>` : picOf(s) && !group ? `<button class="sbp-btn${isCover ? ' picked' : ''}" data-mkcover>${isCover ? 'This is the scene cover' : 'Make it the scene cover'}</button>` : ''}
        <label>Name<input class="sbp-f" data-f="text" data-id="${esc(s.id)}" value="${esc(s.text || '')}"></label>
        <label>Description<textarea class="sbp-f" rows="2" data-f="desc" data-id="${esc(s.id)}">${esc(s.desc || '')}</textarea></label>
        ${g ? '' : `<div class="sbp-lines"><span>What I say</span>${lines.map((l, j) => `<div class="sbp-line"><button data-lk="${j}" title="${KIND_TIP[l.k] || KIND_TIP.vo} — tap to change">${KINDS[l.k] || 'VO'}</button><textarea class="sbp-f" rows="1" data-ln="${j}" aria-label="Line ${j + 1}">${esc(l.t || '')}</textarea><button data-lrm="${j}" aria-label="Remove this line">×</button></div>`).join('')}
          <button class="sbp-chip" data-ladd>+ Line</button></div>
        <div class="sbp-three"><label>Shot type<select class="sbp-f" data-sel="framing">${opts(SIZES(), dash(s.framing), 'Not set')}</select></label>
          <label>Move<select class="sbp-f" data-sel="movement">${opts(MOVES(), dash(s.movement), 'Not set')}</select></label>
          <label>Seconds<input class="sbp-f" type="number" min="0" step="1" inputmode="numeric" data-sel="secs" value="${+s.secs || ''}"></label></div>
        <div class="sbp-two"><label>Role<select class="sbp-f" data-sel="role">${opts(ROLES(), s.role || '', 'Not set')}</select></label>
          ${group ? '' : `<label>Then<select class="sbp-f" data-sel="tr">${(THENS().includes(tr) ? THENS() : [tr].concat(THENS())).map(x => `<option ${x === tr ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`}</div>
        <label>Notes<textarea class="sbp-f" rows="2" data-f="note" data-id="${esc(s.id)}" placeholder="Lens, audio, anything to remember">${esc(s.note || '')}</textarea></label>
        ${global.RefClip ? (s.vref && s.vref.url ? `<div class="sbp-two"><button class="sbp-btn" data-vplay>▶ ${esc(RefClip.site(s.vref.url))} reference</button><button class="sbp-btn" data-vedit>Change it</button></div>` : '<button class="sbp-btn left" data-vedit>+ Reference video</button>') : ''}`}
        ${group ? '' : `<button class="sbp-btn left" data-inside>${g ? 'Open the shots inside' : '+ Shots inside this shot'}</button>`}
        ${g ? '' : `<label class="sbp-check"><input type="checkbox" data-done ${s.done ? 'checked' : ''}> Filmed</label>`}
        <div class="sbp-foot"><button class="sbp-chip" data-mv="-1" ${i <= 0 ? 'disabled' : ''}>← Earlier</button><button class="sbp-chip" data-mv="1" ${i >= list.length - 1 ? 'disabled' : ''}>Later →</button>
          <button class="sbp-chip" data-moveto>Move to…</button><button class="sbp-chip" data-dup>Duplicate</button><button class="sbp-chip bad" data-del>Delete</button></div>
      </aside>`;
    }
    const grow = ta => { ta.style.height = 'auto'; if(ta.scrollHeight) ta.style.height = ta.scrollHeight + 2 + 'px'; };
    function draw(){
      if(!el.isConnected) return;
      params._st = { at, view, open };
      const m = el.querySelector('.sbp-main'), y = m ? m.scrollTop : 0, k = m ? m.dataset.k : '', pn = el.querySelector('.sbp-panel'), py = pn && pn.dataset.id === open ? pn.scrollTop : 0;
      const key = view + '|' + at.join('|');
      el.innerHTML = `<div class="sbp${open ? ' open' : ''}">${head()}<div class="sbp-body"><main class="sbp-main" data-k="${esc(key)}">${view === 'list' ? listView() : cur().sc ? sceneView() : covers()}</main>${panel()}</div></div>`;
      const m2 = el.querySelector('.sbp-main'), p2 = el.querySelector('.sbp-panel');
      el.querySelectorAll('textarea').forEach(grow);
      if(k === key) m2.scrollTop = y;
      if(p2){ p2.dataset.id = open; p2.scrollTop = py; }
      ShotList.fillPics(el);
    }
    const go = a => { at = a; view = 'covers'; open = null; draw(); };
    /* Back, Esc and the phone's back button: the panel, then a level up */
    const up = () => { if(open){ open = null; draw(); return true; } if(view === 'list'){ view = 'covers'; draw(); return true; } if(at.length){ go(at.slice(0, -1)); return true; } leave(); return false; };
    el._stepBack = up;

    /* ---- pictures ---- */
    async function setPic(id, src){
      const f = find(id);
      if(!f) return;
      const label = `Picture for ${noOf(f)}${f.s.text ? ' ' + f.s.text : ''}`;
      const r = await (typeof src === 'object' ? src : src === 'swipe' ? StoryFrames.swipe(label) : src === 'photo' ? StoryFrames.photo() : src === 'sketch' ? StoryFrames.sketch(label, f.s.item) : StoryFrames.library(label));
      const g = r && find(id);
      if(!g) return;
      if(r.uid) g.s.item = r.uid;
      if(r.url && !(g.s.vref && g.s.vref.url) && !isGroup(g.s)) g.s.vref = { url:r.url, start:0, end:0 };
      if(r.title && !g.s.text) g.s.text = r.title.slice(0, 60);
      if(src === 'swipe') U.toast(r.uid ? 'Added, with the video as the shot’s reference' : 'Its picture can’t be copied, so the video is the shot’s reference');
      save(g.sc, 0); draw();
    }

    /* ---- sheets ---- */
    async function whenSheet(sc){
      if(V.setDay){ await flush(); if(await V.setDay()){ changed = true; await dates(); draw(); } return; }
      const field = await U.dayField('sbp-day', sc.day ?? await Data.currentDay());
      App.sheet(`<h2 style="margin:0 0 12px">When do you film ${esc(nameOf(sc))}?</h2>${field}
        <div class="field"><label for="sbp-at">Time</label><input id="sbp-at" type="time" value="${esc(sc.at || '')}" style="color-scheme:dark"></div>
        <div class="sheetcta"><button class="btn-primary" data-ok>Save</button>${sc.day != null ? '<button class="btn-ghost" data-off>No day</button>' : ''}<button class="btn-ghost" data-no>Cancel</button></div>`, sh => {
        U.wireDayField(sh, 'sbp-day');
        sh.addEventListener('click', async e => {
          if(e.target.closest('[data-no]')) return App.closeSheet();
          const off = e.target.closest('[data-off]');
          if(!off && !e.target.closest('[data-ok]')) return;
          const day = off ? null : await U.readDayField(sh, 'sbp-day');
          if(!off && day == null) return U.toast('Pick a day');
          if(off && sc.taskId) return U.toast('This one is on your task list. Take it off there first.');
          sc.day = day; sc.at = off ? null : sh.querySelector('#sbp-at').value || null;
          App.closeSheet(); await dates(); save(sc, 0); draw();
        });
      });
    }
    async function placeSheet(sc){
      const list = global.Shots ? await Shots.locations().catch(() => []) : [];
      App.sheet(`<h2 style="margin:0 0 12px">Where do you film it?</h2><div class="field"><label for="sbp-pl">Place</label><input id="sbp-pl" type="text" value="${esc(sc.place)}" placeholder="Kitchen" list="sbp-pls"><datalist id="sbp-pls">${list.map(x => `<option value="${esc(x)}">`).join('')}</datalist></div>
        ${list.length ? `<div class="sbp-pls">${list.slice(0, 12).map(x => `<button class="sbp-chip" data-p="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
        <div class="sheetcta"><button class="btn-primary" data-ok>Save</button><button class="btn-ghost" data-no>Cancel</button></div>`, sh => {
        sh.addEventListener('click', async e => {
          if(e.target.closest('[data-no]')) return App.closeSheet();
          const p = e.target.closest('[data-p]');
          if(!p && !e.target.closest('[data-ok]')) return;
          const v = p ? p.dataset.p : sh.querySelector('#sbp-pl').value.trim(), was = sc.place;
          sc.place = v; sc.shots.forEach(s => { if(!s.location || s.location === was){ if(v) s.location = v; else delete s.location; } });
          if(v && global.Shots) await Shots.addLocation(v).catch(() => {});
          App.closeSheet(); save(sc, 0); draw();
        });
      });
    }
    function sceneMenu(sc){
      const g = V.groups.find(x => x.scenes.includes(sc)), i = g.scenes.indexOf(sc);
      const others = V.groups.filter(x => x !== g);
      App.sheet(`<h2 style="margin:0 0 12px">${sceneNo(sc)} ${esc(nameOf(sc))}</h2><div class="group compact" style="margin:0 0 12px;max-height:50vh;overflow-y:auto">
        ${i > 0 ? '<button class="row" data-m="up"><span class="lbl">Move it earlier</span></button>' : ''}${i < g.scenes.length - 1 ? '<button class="row" data-m="down"><span class="lbl">Move it later</span></button>' : ''}
        ${others.map(x => `<button class="row" data-g="${esc(x.id)}"><span class="lbl">Move it to ${esc(x.title)}</span></button>`).join('')}
        <button class="row" data-m="place"><span class="lbl">Set the place</span></button>
        <button class="row" data-m="del"><span class="lbl" style="color:var(--red)">Delete this scene<small>Its ${plural(sc.shots.length, 'shot')} go with it</small></span></button></div>
        <div class="sheetcta"><button class="btn-ghost" data-no>Cancel</button></div>`, sh => sh.addEventListener('click', async e => {
        if(e.target.closest('[data-no]')) return App.closeSheet();
        const m = e.target.closest('[data-m]'), to = e.target.closest('[data-g]');
        if(!m && !to) return;
        App.closeSheet(); await flush();
        if(to){ changed = true; await V.moveScene(sc.key, to.dataset.g, null); await dates(); return draw(); }
        if(m.dataset.m === 'place') return placeSheet(sc);
        if(m.dataset.m === 'up'){ changed = true; await V.moveScene(sc.key, g.id, g.scenes[i - 1].key); await V.idle(); return draw(); }
        if(m.dataset.m === 'down'){ changed = true; await V.moveScene(sc.key, g.id, g.scenes[i + 2] ? g.scenes[i + 2].key : null); await V.idle(); return draw(); }
        const undo = await V.removeScene(sc.key); await V.idle();
        changed = true; draw();
        if(undo) U.toastUndo(`“${nameOf(sc)}” deleted`, async () => { await undo(); await V.idle(); draw(); });
      }));
    }
    function moveSheet(f){
      const { s, sc } = f;
      const row = (k, id, no, name, ind) => `<button class="row" data-k="${esc(k)}" data-into="${esc(id)}"><span class="lbl" style="padding-left:${ind}px">${no} ${esc(name)}</span></button>`;
      App.sheet(`<h2 style="margin:0 0 4px">Move ${noOf(f)} to</h2><p class="hintline" style="margin:0 0 12px">${isGroup(s) ? 'The shots inside go with it.' : 'A scene, or inside another shot.'}</p>
        <div class="group compact" style="margin:0 0 12px;max-height:55vh;overflow-y:auto">${V.scenes().map(x => row(x.key, '', sceneNo(x), nameOf(x), 0)
          + (isGroup(s) ? '' : x.shots.filter(y => y !== s).map(y => row(x.key, y.id, noOf({ sc:x, s:y }), y.text || 'Shot', 20)).join(''))).join('')}</div>
        <div class="sheetcta"><button class="btn-ghost" data-no>Cancel</button></div>`, sh => sh.addEventListener('click', e => {
        if(e.target.closest('[data-no]')) return App.closeSheet();
        const b = e.target.closest('[data-into]');
        if(!b) return;
        const to = V.scenes().find(x => x.key === b.dataset.k), inside = b.dataset.into ? to.shots.find(x => x.id === b.dataset.into) : null;
        App.closeSheet(); take(f); delete s.cover;
        if(inside) putInside(inside, [s]); else to.shots.push(s);
        if(!wide()) open = null;
        save(sc); save(to); draw(); U.toast(`Moved to ${inside ? inside.text || 'that shot' : nameOf(to)}`);
      }));
    }
    /* out of its list; a group left empty is a plain shot again */
    function take(f){ f.list.splice(f.list.indexOf(f.s), 1); if(f.group && !kids(f.group).length){ delete f.group.seq; if(at[1] === f.group.id) at = at.slice(0, 1); } }

    /* ---- shooting ---- */
    async function shoot(){
      await flush();
      const { sc, group } = cur(), back = { onChange:reload };
      if(view === 'list' || !sc) return Screens.push('story-day', { vlogId:V.kind === 'vlog' ? V.id : null, clipId:V.kind === 'clip' ? V.id : null, onChange:reload });
      if(!sc.shots.length) return U.toast('Add a shot first');
      const extra = {};
      if(group){ extra.at = sc.shots.indexOf(group); const k = kids(group).findIndex(x => wordsOf(x) && !x.done); if(k >= 0) extra.part = k; }
      const p = await V.shoot(sc, sceneNo(sc), extra);
      Screens.push('shoot-run', { ...p, ...back });
    }

    /* ---- adding ---- */
    function addTo(sc, group, after, o){
      const s = blank(o);
      if(group){ if(after) kids(group).splice(kids(group).indexOf(after) + 1, 0, s); else putInside(group, [s]); }
      else sc.shots.splice(after ? sc.shots.indexOf(after) + 1 : sc.shots.length, 0, s);
      if(sc.place && !group) s.location = sc.place;
      return s;
    }
    const focus = id => { const i = el.querySelector(`.sbp-main [data-f="text"][data-id="${id}"]`); if(i){ i.focus({ preventScroll:true }); i.scrollIntoView({ block:'nearest' }); } };

    el.addEventListener('click', async e => {
      const q = (s, k) => { const n = e.target.closest(`[data-${s}]`); return n && el.contains(n) ? n.dataset[k || s] : undefined; };
      let v;
      if(q('back') !== undefined){ if(!up()) Screens.pop(); return; }
      if((v = q('up')) !== undefined) return go(at.slice(0, +v));
      if((v = q('view')) !== undefined){ view = v; at = []; open = null; return draw(); }
      if(q('shoot') !== undefined) return shoot();
      if(q('send') !== undefined){ await flush(); return App.sendToPhone(e.target.closest('[data-send]')); }
      if(q('print') !== undefined){ await flush(); return printBoard(V, { when, nameOf, sceneNo, noOf }); }
      if((v = q('goscene')) !== undefined) return go([v]);
      if((v = q('when')) !== undefined) return whenSheet(V.scenes().find(x => x.key === v));
      if((v = q('place')) !== undefined) return placeSheet(V.scenes().find(x => x.key === v));
      if((v = q('scmenu')) !== undefined) return sceneMenu(V.scenes().find(x => x.key === v));
      if((v = q('addscene')) !== undefined){ await flush(); const k = await V.addScene(v); await V.idle(); changed = true; await dates(); draw();
        const i = el.querySelector(`[data-sf="name"][data-k="${k}"]`); if(i){ i.focus(); i.select(); } return; }
      if((v = q('addtpl')) !== undefined){
        await flush(); const g = V.groups.find(x => x.id === v), put = async b => { await V.addScene(v, b); await V.idle(); changed = true; await dates(); draw(); };
        return DayStory.templates({ title:g.title || V.title, day:g.day, onAdd:put, onBlank:() => put() });
      }
      if((v = q('daystory')) !== undefined){
        await flush(); await V.load(); const g = V.groups.find(x => x.id === v);
        return DayStory.pick({ title:`${g.title}’s story`, current:g.act.story, act:g.act, onPick:async id => {
          await flush(); const undo = await DayStory.apply(V.id, v, id); if(!undo) return;
          changed = true; await reload();
          U.toastUndo(`${g.title}: ${(V.groups.find(x => x.id === v).story || {}).name}`, async () => { await undo(); await reload(); });
        } });
      }
      if(q('adddays') !== undefined){ await flush(); const n = await DayStory.addDays(V.id); changed = true; await reload(); return U.toast(`${plural(n, 'day')} added`); }
      if((v = q('goshot')) !== undefined){ const f = find(v); if(!f) return; if(isGroup(f.s)) return go([f.sc.key, f.s.id]); open = v; draw(); if(!picOf(f.s) && !e.detail) return; return; }
      if((v = q('edit')) !== undefined){ open = open === v ? null : v; return draw(); }
      if(q('addshot') !== undefined){ const { sc, group } = cur(); const s = addTo(sc, group); save(sc); draw(); return focus(s.id); }
      if((v = q('rowadd')) !== undefined){ const sc = V.scenes().find(x => x.key === v), s = addTo(sc, null); save(sc); draw(); return focus(s.id); }
      if(q('addframes') !== undefined){
        const { sc, group } = cur(), r = await StoryFrames.library('Pick the shots to add', true);
        if(!r) return;
        r.forEach(x => addTo(sc, group, null, { item:x.uid, text:x.text, role:x.role, ...(x.secs ? { secs:Math.round(x.secs) } : {}) }));
        save(sc, 0); draw(); return U.toast(`${plural(r.length, 'shot')} added`);
      }
      const f = open && e.target.closest('.sbp-panel') ? find(open) : null;
      if(!f) return;
      const { s, sc, group, list } = f, done = ms => { save(sc, ms); draw(); };
      if(q('close') !== undefined){ open = null; return draw(); }
      if((v = q('src')) !== undefined) return setPic(s.id, v);
      if(q('nopic') !== undefined){ s.item = ''; return done(); }
      if(q('mkcover') !== undefined){ sc.shots.forEach(x => { delete x.cover; }); s.cover = true; done(0); return U.toast(`Cover for ${nameOf(sc)}`); }
      if(q('gcover') !== undefined){ group.item = s.item; done(0); return U.toast(`Picture for ${group.text || 'the group'}`); }
      if(q('ladd') !== undefined){ s.lines = (s.lines || []).concat({ k:'vo', t:'' }); done(); const x = [...el.querySelectorAll('[data-ln]')].pop(); if(x) x.focus(); return; }
      if((v = q('lk')) !== undefined){ s.lines[+v].k = KIND_NEXT[s.lines[+v].k] || 'cam'; return done(); }
      if((v = q('lrm')) !== undefined){ s.lines.splice(+v, 1); return done(); }
      if(q('vplay') !== undefined) return RefClip.play(s.vref, s.text || '');
      if(q('vedit') !== undefined){
        const r = await RefClip.edit(s.vref, s.text || 'Shot');
        const g = r && find(s.id);
        if(!g) return;
        if(r === 'clear') delete g.s.vref; else { const { grabNow, ...x } = r; g.s.vref = x; }
        save(g.sc, 0); return draw();
      }
      if(q('inside') !== undefined){
        if(!isGroup(s)){ putInside(s, [blank()]); save(sc); }
        const last = kids(s)[kids(s).length - 1].id;
        go([sc.key, s.id]); return focus(last);
      }
      if((v = q('mv')) !== undefined){ const i = list.indexOf(s), j = i + +v; [list[i], list[j]] = [list[j], list[i]]; return done(); }
      if(q('moveto') !== undefined) return moveSheet(f);
      if(q('dup') !== undefined){ const c = fresh(s); list.splice(list.indexOf(s) + 1, 0, c); open = c.id; return done(); }
      if(q('del') !== undefined){
        const i = list.indexOf(s), no = noOf(f), seq = group && group.seq, a0 = at;
        take(f); open = null; done(0);
        return U.toastUndo(`${no}${s.text ? ' ' + s.text : ''} deleted`, () => { if(group && !group.seq) group.seq = seq; (group ? kids(group) : sc.shots).splice(i, 0, s); at = a0; save(sc, 0); draw(); });
      }
    });

    el.addEventListener('input', e => {
      const n = e.target;
      if(n.tagName === 'TEXTAREA') grow(n);
      if(n.dataset.sf){ const sc = V.scenes().find(x => x.key === n.dataset.k); if(sc){ sc[n.dataset.sf] = n.value; save(sc, 700); } return; }
      if(n.dataset.f){ const f = find(n.dataset.id); if(!f) return; f.s[n.dataset.f] = n.value; save(f.sc, 700);
        el.querySelectorAll(`[data-f="${n.dataset.f}"][data-id="${n.dataset.id}"]`).forEach(x => { if(x !== n){ x.value = n.value; if(x.tagName === 'TEXTAREA') grow(x); } }); return; }
      const f = open && find(open);
      if(f && n.dataset.ln !== undefined){ f.s.lines[+n.dataset.ln].t = n.value; save(f.sc, 700); }
    });
    el.addEventListener('change', e => {
      const n = e.target, f = open && find(open);
      if(!f) return;
      if(n.dataset.sel){
        if(n.dataset.sel === 'secs') f.s.secs = Math.max(0, +n.value || 0);
        else if(n.dataset.sel === 'tr'){ if(n.value === 'Cut') delete f.s.tr; else f.s.tr = { id:'', n:n.value }; }
        else f.s[n.dataset.sel] = n.value;
        save(f.sc); draw();
      }
      if(n.dataset.done !== undefined){ f.s.done = n.checked; V.touched.add(f.s.id); if(f.group){ f.group.done = leaves(f.group).every(x => x.done); V.touched.add(f.group.id); }
        tickTask(f.sc, f.s, f.group); save(f.sc, 0); draw(); }
    });
    /* an untick has to reach the task too: loading takes either one's tick */
    async function tickTask(sc, s, group){
      if(!sc.taskId || s.done) return;
      const t = await Store.get('tasks', sc.taskId).catch(() => null);
      if(!t) return;
      const top = group || s, x = (t.subs || []).find(y => y.sid === top.id);
      if(!x) return;
      x.done = false; if(group && x.seq) (x.seq.slots || []).forEach(y => { if(y.id === s.id) y.done = false; });
      await Store.put('tasks', t);
    }

    /* the list's keys */
    el.addEventListener('keydown', e => {
      const n = e.target;
      if(e.key === 'Enter' && n.tagName === 'INPUT' && n.dataset.f === 'text' && n.closest('.sbp-main')){
        e.preventDefault(); const f = find(n.dataset.id); if(!f) return;
        const s = addTo(f.sc, f.group, f.s); save(f.sc); draw(); return focus(s.id);
      }
      if(e.key === 'Enter' && n.dataset.sf === 'name' && view === 'list'){ e.preventDefault(); const sc = V.scenes().find(x => x.key === n.dataset.k), s = blank(); sc.shots.unshift(s); save(sc); draw(); return focus(s.id); }
      if(view !== 'list' || !n.dataset.f || !n.closest('.sbp-row')) return;
      if(e.key === 'Tab' && n.dataset.f === 'text'){
        const f = find(n.dataset.id);
        if(!e.shiftKey && !f.group && !isGroup(f.s)){
          const i = f.list.indexOf(f.s);
          if(i <= 0) return;
          e.preventDefault(); f.list.splice(i, 1); putInside(f.sc.shots[i - 1], [f.s]);
          save(f.sc); draw(); focus(f.s.id);
        } else if(e.shiftKey && f.group){
          e.preventDefault(); const g = f.group; take(f); f.sc.shots.splice(f.sc.shots.indexOf(g) + 1, 0, f.s);
          save(f.sc); draw(); focus(f.s.id);
        }
      }
      if(e.key === 'Backspace' && n.dataset.f === 'text' && !n.value){
        const f = find(n.dataset.id);
        if(!f || f.s.item || f.s.desc || isGroup(f.s) || (f.s.lines || []).length) return;
        e.preventDefault(); const rows = [...el.querySelectorAll('.sbp-row [data-f="text"]')], p = rows[rows.indexOf(n) - 1];
        take(f); save(f.sc); draw(); if(p) focus(p.dataset.id);
      }
      if((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n.tagName === 'INPUT'){
        const cls = n.classList.contains('ds') ? '.ds' : '.nm', rows = [...el.querySelectorAll('.sbp-row ' + cls)], p = rows[rows.indexOf(n) + (e.key === 'ArrowDown' ? 1 : -1)];
        if(p){ e.preventDefault(); p.focus(); }
      }
    });

    /* drag a picture: shots and scenes into a new order; drop a file on a shot */
    let drag = null;
    const clearDrop = () => el.querySelectorAll('.drop').forEach(x => x.classList.remove('drop'));
    el.addEventListener('dragstart', e => { const s = e.target.closest('[data-goshot],[data-goscene]'); if(!s) return;
      drag = s.dataset.goshot ? { shot:s.dataset.goshot } : { scene:s.dataset.goscene }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); });
    el.addEventListener('dragover', e => {
      const file = e.dataTransfer && [...e.dataTransfer.types].includes('Files');
      const t = e.target.closest(drag && drag.scene ? '.sbp-cover' : '.sbp-shot');
      if(!t || (!drag && !file)) return;
      e.preventDefault(); clearDrop(); t.classList.add('drop');
    });
    el.addEventListener('dragend', () => { drag = null; clearDrop(); });
    el.addEventListener('drop', async e => {
      const t = e.target.closest('.sbp-shot,.sbp-cover'), d = drag; drag = null; clearDrop();
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if(file && !d){ e.preventDefault(); if(t && t.dataset.shot) setPic(t.dataset.shot, StoryFrames.fromFile(file)); return; }
      if(!t || !d) return;
      e.preventDefault();
      if(d.shot && t.dataset.shot && t.dataset.shot !== d.shot){
        const f = find(d.shot), to = find(t.dataset.shot);
        if(f.list !== to.list) return;
        const a = f.list.indexOf(f.s), b = f.list.indexOf(to.s);
        f.list.splice(a, 1); f.list.splice(b, 0, f.s);           /* takes the place of the one it lands on */
        save(f.sc); draw();
      }
      if(d.scene && t.dataset.scene && t.dataset.scene !== d.scene){
        await flush();
        const g = V.groups.find(x => x.scenes.some(s => s.key === t.dataset.scene)), from = V.groups.find(x => x.scenes.some(s => s.key === d.scene));
        const b = g.scenes.findIndex(s => s.key === t.dataset.scene), a = g === from ? g.scenes.findIndex(s => s.key === d.scene) : -1;
        const before = a >= 0 && a < b ? (g.scenes[b + 1] || {}).key : t.dataset.scene;
        changed = true; await V.moveScene(d.scene, g.id, before || null); await V.idle(); await dates(); draw();
      }
    });
    /* paste a picture onto the open shot */
    const paste = e => { if(!el.isConnected) return document.removeEventListener('paste', paste);
      const f = open && [...((e.clipboardData && e.clipboardData.files) || [])][0]; if(f){ e.preventDefault(); setPic(open, StoryFrames.fromFile(f)); } };
    document.addEventListener('paste', paste);
    /* closing in the middle of typing still saves */
    const hide = () => { if(document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', hide);
    const mo = new MutationObserver(() => { if(!el.isConnected){ mo.disconnect(); leave(); document.removeEventListener('paste', paste); document.removeEventListener('visibilitychange', hide); } });
    mo.observe(document.getElementById('screens') || document.body, { childList:true });

    if(at[0] && !cur().sc) at = [];
    if(at[1] && !cur().group) at = at.slice(0, 1);
    if(open && !find(open)) open = null;
    await dates();
    draw();
  }

  /* ------------------------------------------------------------ on paper */
  async function printBoard(V, h){
    const lib = await MediaLib.load().catch(() => null);
    const still = async uid => {
      const it = lib && uid ? MediaLib.find(lib, uid) : null, u = it ? await MediaLib.url(it).catch(() => null) : null;
      if(!u) return '';
      return await new Promise(r => {
        const c = document.createElement('canvas'), end = (n, w, hh) => { try { const k = Math.min(1, 640 / w); c.width = w * k; c.height = hh * k; c.getContext('2d').drawImage(n, 0, 0, c.width, c.height); r(c.toDataURL('image/jpeg', .85)); } catch(e){ r(''); } };
        const n = document.createElement(it.kind === 'video' ? 'video' : 'img');
        setTimeout(() => r(''), 5000); n.onerror = () => r('');
        if(it.kind === 'video'){ n.muted = true; n.preload = 'auto'; n.onloadeddata = () => end(n, n.videoWidth, n.videoHeight); } else n.onload = () => end(n, n.naturalWidth, n.naturalHeight);
        n.src = u;
      });
    };
    U.toast('Getting the page ready to print');
    let body = '';
    for(const sc of V.scenes()){
      let cells = '';
      for(const s of sc.shots) for(const [x, group] of isGroup(s) ? kids(s).filter(wordsOf).map(k => [k, s]) : [[s, null]]){
        const p = await still(x.item);
        cells += `<div class="c"><div class="p">${p ? `<img src="${p}">` : ''}</div><b>${h.noOf({ sc, s:x, group })} ${esc(x.text || '')}</b>${group ? `<i>${esc(group.text || '')}</i>` : ''}${x.desc ? `<p>${esc(x.desc)}</p>` : ''}${(x.lines || []).filter(l => l.t).map(l => `<p>“${esc(l.t)}”</p>`).join('')}<small>${esc(spec(x))}</small></div>`;
      }
      body += `<section><h2>${h.sceneNo(sc)} ${esc(h.nameOf(sc))} <span>${esc([sc.day == null ? '' : h.when(sc), sc.place].filter(Boolean).join(' · '))}</span></h2>${sc.desc ? `<p>${esc(sc.desc)}</p>` : ''}<div class="g">${cells}</div></section>`;
    }
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; document.body.appendChild(f);
    f.contentDocument.write(`<!doctype html><title>${esc(V.title)}</title><style>@page{margin:12mm}body{font:11pt/1.35 "DM Sans",Arial,sans-serif;color:#111;margin:0}h1{font-size:20pt;margin:0 0 6mm}h2{font-size:14pt;margin:0 0 1mm;break-after:avoid}h2 span{font-size:10.5pt;font-weight:400}section{margin:0 0 8mm}p{margin:1mm 0}
      .g{display:grid;grid-template-columns:repeat(3,1fr);gap:5mm;margin-top:3mm}.c{break-inside:avoid}.p{aspect-ratio:16/9;border:1px solid #888;margin:0 0 1.5mm;overflow:hidden}.p img{width:100%;height:100%;object-fit:cover}b,i,small{display:block}i{font-size:10pt}small{font-size:10pt;color:#333}</style><h1>${esc(V.title)}</h1>${body}`);
    f.contentDocument.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch(e){ U.toast('Printing isn’t available here'); } setTimeout(() => f.remove(), 60000); }, 300);
  }

  /* ------------------------------------------------------------ the shoot day
     every scene filmed that day, from every vlog and clip, by time */
  async function scenesOn(day){
    const out = [];
    const { values:vlogs } = await Store.all('vlogs');
    for(const v of vlogs){
      if(!(v.acts || []).some(a => (a.beats || []).some(b => b.day === day))) continue;
      const V = openVideo({ vlogId:v.id }); if(!await V.load()) continue;
      V.scenes().forEach((sc, i) => { if(sc.day === day && sc.shots.some(wordsOf)) out.push({ V, sc, no:i + 1, name:sc.name || 'Scene', video:V.title }); });
    }
    const tasks = (await Data.tasks()).filter(t => t.day === day && t.clipId && !t.beatId && t.kind === 'shoot');
    for(const t of tasks){
      const V = openVideo({ clipId:t.clipId }); if(!await V.load()) continue;
      const sc = { shots:V.scenes().flatMap(x => x.shots), at:t.at || null, place:(V.scenes()[0] || {}).place || '', taskId:t.id };
      if(sc.shots.some(wordsOf)) out.push({ V, sc, clip:true, no:null, name:V.title, video:V.kicker });
    }
    out.forEach((x, i) => { x.i = i; x.t = tally(x.sc.shots); });
    return out.sort((a, b) => String(a.sc.at || '99:99').localeCompare(String(b.sc.at || '99:99')) || a.i - b.i);
  }
  /* shoot mode through them, starting at one */
  async function shootFrom(list, k, onChange){
    const queue = [];
    for(const x of list){ const t = x.sc.taskId ? await Store.get('tasks', x.sc.taskId).catch(() => null) : null;
      queue.push({ ...(t ? { id:t.id } : {}), ...(x.clip ? {} : { vlogId:x.V.id, beatId:x.sc.key, no:x.no }), title:x.name }); }
    const q = queue[k];
    Screens.push('shoot-run', { ...(q.id ? { id:q.id } : { host:ShotList.hostBeat(q.vlogId, q.beatId) }), no:q.no, queue, qi:k, onChange });
  }
  async function mountDay(el, params){
    css();
    el.classList.add('sbp-screen');                            /* full page, like the storyboard it opens over */
    let day = params.day, list = [];
    const today = await Data.todayDay();
    if(day == null){
      /* this video's day: today, else the next one, else its last */
      const days = [];
      if(params.vlogId || params.clipId){ const V = openVideo(params.vlogId ? { vlogId:params.vlogId } : { clipId:params.clipId }); if(await V.load()) V.scenes().forEach(s => { if(s.day != null && (V.kind === 'clip' || s.shots.length)) days.push(s.day); }); }
      days.sort((a, b) => a - b);
      day = days.includes(today) ? today : days.find(d => d > today) ?? days[days.length - 1] ?? today;
    }
    async function draw(){
      params.day = day;
      list = await scenesOn(day);
      const k = list.findIndex(x => x.t.d < x.t.n), n = list.reduce((a, x) => a + x.t.n, 0), d = list.reduce((a, x) => a + x.t.d, 0);
      const title = global.innerWidth < 600 ? new Date(await Data.dayToDate(day)).toLocaleDateString(undefined, { weekday:'long', month:'short', day:'numeric' }) : await dayText(day, true);
      el.innerHTML = Screens.bar({ kicker:'Shoot day', title:esc(title), actions:`<button class="btn-sm" data-d="-1" aria-label="The day before">‹</button><button class="btn-sm" data-d="1" aria-label="The day after">›</button>` }) + `
        <div class="view sd">${list.length ? `<p class="sd-sum">${plural(list.length, 'scene')} · ${d} of ${plural(n, 'shot')} filmed</p>${list.map((x, i) => `<button class="sd-row${i === k ? ' on' : ''}" data-from="${i}">
            ${pic(coverOf(x.sc.shots))}<span class="sd-b"><em>${x.sc.at ? fmtT(x.sc.at) : 'Any time'}</em><b>${esc(x.name)}</b><small>${esc([x.sc.place, x.video].filter(Boolean).join(' · '))}</small><small>${x.t.d} of ${x.t.n} filmed</small></span>
            <i class="sd-bar"><i style="width:${Math.round(100 * x.t.d / x.t.n)}%"></i></i></button>`).join('')}
            <p class="note" style="text-align:left">Scenes run in the order you film them, not the order they play in the video. Tap one to start there.</p>`
          : '<div class="empty"><b>Nothing to film this day</b>Give a scene a day on its storyboard and it shows up here.</div>'}</div>
        ${list.length ? `<div class="sd-foot"><button class="btn-primary" data-from="${k < 0 ? 0 : k}">${k < 0 ? 'All filmed. Look through them again' : (d ? 'Keep shooting: ' : 'Start with ') + esc(list[k].name)}</button></div>` : ''}`;
      ShotList.fillPics(el);
    }
    el.addEventListener('click', e => {
      const m = e.target.closest('[data-d]'), f = e.target.closest('[data-from]');
      if(m){ day += +m.dataset.d; return draw(); }
      if(f) return shootFrom(list, +f.dataset.from, () => { draw(); if(params.onChange) params.onChange(); });
    });
    await draw();
  }
  /* Today: one line that opens the shoot day, when there is something to film */
  async function decorateToday(box, day){
    if(!box) return;
    const list = await scenesOn(day);
    if(!box.isConnected || !list.length) return;
    css();
    const n = list.reduce((a, x) => a + x.t.n, 0), d = list.reduce((a, x) => a + x.t.d, 0);
    box.innerHTML = `<button class="sd-strip"><span><b>Shoot day</b><small>${plural(list.length, 'scene')} · ${d} of ${plural(n, 'shot')} filmed</small></span><span class="sd-go">${d >= n ? 'All filmed' : d ? 'Keep going' : 'Start'}</span></button>`;
    box.firstElementChild.addEventListener('click', () => Screens.push('story-day', { day, onChange: () => App.refreshTab && App.refreshTab() }));
  }

  /* ------------------------------------------------------------ pick a video */
  async function mountHome(el){
    css(); DayStory.css();
    let q = '';
    const done = c => c.stage === 'published' || c.state === 'published';
    const vlogs = ((await Store.all('vlogs')).values || []).map(v => { const b = (v.acts || []).flatMap(a => a.beats || []); return { k:'vlogId', id:v.id, title:v.title || 'Vlog', sub:v.week ? `Vlog, week ${v.week}` : 'Vlog', wk:v.week || 9999, n:b.length, line:b.some(x => x.fn) ? { scenes:b.map(x => ({ fn:x.fn })) } : null, shots:b.flatMap(x => readShots(x.shots)), old:!!(v.posted || v.postedAt) }; });
    const clips = ((await Store.all('clips')).values || []).filter(c => !done(c)).map(c => ({ k:'clipId', id:c.id, title:c.title || 'Untitled clip', sub:['Clip', c.channel].filter(Boolean).join(' · '), at:c.createdAt || 0, n:((c.plan || {}).beats || []).length || 1, shots:readShots(Array.isArray(c.shotList) ? c.shotList : c.shots) }));
    const wk = await Data.currentWeek().catch(() => 1);
    vlogs.sort((a, b) => (a.wk < wk) - (b.wk < wk) || a.wk - b.wk); clips.sort((a, b) => b.at - a.at);
    const card = x => `<button class="sh-card" data-k="${x.k}" data-id="${esc(x.id)}">${coverOf(x.shots) || !x.line ? pic(coverOf(x.shots)) : `<span class="sbp-pic none sh-arc">${DayStory.curve(x.line, '86%', '70%')}</span>`}<b>${esc(x.title)}</b><small>${esc(x.sub)} · ${plural(x.n, 'scene')}, ${plural(tally(x.shots).n, 'shot')}</small></button>`;
    const body = () => { const f = l => l.filter(x => !q || (x.title + ' ' + x.sub).toLowerCase().includes(q)); const a = f(vlogs), b = f(clips).slice(0, 120);
      return (a.length ? `<h2 class="sbp-day">Vlogs</h2><div class="sh-grid">${a.map(card).join('')}</div>` : '') + (b.length ? `<h2 class="sbp-day">Clips and series episodes</h2><div class="sh-grid">${b.map(card).join('')}</div>` : '') || `<div class="empty"><b>${q ? 'Nothing by that name' : 'No videos yet'}</b>${q ? 'Try another word.' : 'Start one with New vlog or New clip.'}</div>`; };
    el.innerHTML = Screens.bar({ title:'Storyboard' })
      + '<div class="view"><div class="sh-news"><button class="sh-new go" data-newvlog><b>+ New vlog</b><small>A week, 7 days</small></button><button class="sh-new" data-new><b>+ New clip</b><small>One short video</small></button></div><div class="sh-top"><input class="sh-q" type="search" placeholder="Find a video" aria-label="Find a video"><button class="btn-sm" data-day>Shoot day</button></div><div class="sh-body"></div></div>';
    const box = el.querySelector('.sh-body');
    const draw = () => { box.innerHTML = body(); ShotList.fillPics(box); };
    draw();
    el.querySelector('.sh-q').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); draw(); });
    const again = () => Screens.topId() === 'story-home' && Screens.refreshTop();
    el.addEventListener('click', async e => {
      const c = e.target.closest('[data-k]');
      if(c) return Screens.push('story-page', { [c.dataset.k]:c.dataset.id, onChange:() => {} });
      if(e.target.closest('[data-day]')) return Screens.push('story-day', {});
      if(e.target.closest('[data-newvlog]')) return Screens.push('story-new', { onChange:again });
      if(e.target.closest('[data-new]')) App.sheet(`<h2 style="margin:0 0 12px">New clip</h2><div class="field"><label for="sh-t">What is it called?</label><input id="sh-t" type="text" placeholder="Morning coffee"></div>
        <div class="sheetcta"><button class="btn-primary" data-ok>Start its storyboard</button><button class="btn-ghost" data-no>Cancel</button></div>`, sh => {
        const i = sh.querySelector('#sh-t'); setTimeout(() => i.focus(), 60);
        const make = async () => { const t = i.value.trim(); if(!t) return U.toast('Give it a name'); const c2 = await Data.saveClip({ title:t, state:'raw', stage:'idea', createdAt:Date.now() }); App.closeSheet(); again(); Screens.push('story-page', { clipId:c2.id }); };
        i.addEventListener('keydown', ev => { if(ev.key === 'Enter') make(); });
        sh.addEventListener('click', ev => { if(ev.target.closest('[data-no]')) return App.closeSheet(); if(ev.target.closest('[data-ok]')) make(); });
      });
    });
  }

  const RH = 'font-family:var(--display),sans-serif;font-weight:900';
  const CSS = `
  .screen.sbp-screen{position:fixed;inset:0}
  .sbp{height:100%;display:flex;flex-direction:column;background:var(--bg);color:var(--cream);font-size:14px}
  .sbp button{font:inherit;cursor:pointer}
  .sbp button:focus-visible,.sd-row:focus-visible,.sh-card:focus-visible{outline:2px solid var(--orange);outline-offset:2px}
  .sbp-head{flex:0 0 auto;display:flex;align-items:center;flex-wrap:wrap;gap:10px 12px;padding:calc(var(--sat) + 12px) calc(18px + var(--sar)) 12px calc(18px + var(--sal));border-bottom:1px solid var(--line)}
  .sbp-back{width:44px;height:44px;flex:0 0 44px;display:flex;align-items:center;justify-content:center;border:1px solid var(--line);border-radius:var(--r);background:var(--surface-1);color:var(--cream)}
  .sbp-back svg{width:18px;height:18px}
  .sbp-ttl{flex:1 1 220px;min-width:0}
  .sbp-ttl p{margin:0;font-size:13px;color:#B5AF9F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sbp-ttl p button{padding:0;border:0;background:none;color:#B5AF9F;text-decoration:underline;text-underline-offset:3px}
  .sbp-ttl h1{margin:0;${RH};font-size:24px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sbp-acts{display:flex;align-items:center;gap:8px}
  .sbp-seg{display:flex;border:1px solid var(--line);border-radius:var(--r);overflow:hidden}
  .sbp-seg button{height:42px;padding:0 15px;border:0;background:var(--surface-1);color:var(--cream);font-weight:700}
  .sbp-seg [aria-selected="true"]{background:var(--cream);color:#151515}
  .sbp .sl-motion{height:44px;font-size:14px;background:var(--surface-1)}
  .sbp-btn{min-height:44px;padding:0 15px;border:1px solid #454036;border-radius:var(--r);background:var(--surface-1);color:var(--cream)}
  .sbp-btn.go{background:var(--orange);border-color:var(--orange);color:#151515;font-weight:700;white-space:nowrap}
  .sbp-btn.picked{background:var(--cream);border-color:var(--cream);color:#151515;font-weight:700}
  .sbp-btn.left{text-align:left}
  .sbp-chip{min-height:34px;padding:4px 11px;border:1px solid #454036;border-radius:var(--r);background:var(--surface-2);color:var(--cream);font-size:13.5px}
  .sbp-chip.unset{border-style:dashed;background:transparent;color:#B5AF9F}
  .sbp-chip.bad{color:#F08A80}.sbp-chip:disabled{opacity:.35}
  .sbp-body{flex:1;min-height:0;display:flex}
  .sbp-main{flex:1;min-width:0;overflow-y:auto;padding:18px calc(18px + var(--sar)) calc(var(--sab) + 32px) calc(18px + var(--sal));color-scheme:dark}
  .sbp-day{margin:26px 0 12px;${RH};font-size:19px}.sbp-main > .sbp-day:first-child,.sh-body > .sbp-day:first-child{margin-top:0}
  .sbp-covers{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:22px 20px}
  .sbp-cover{min-width:0;background:var(--surface-1);border:1px solid var(--line);border-radius:var(--r);box-shadow:5px 5px 0 var(--shadow)}
  .sbp-cpic,.sbp-frame{display:block;position:relative;width:100%;padding:0;border:0;border-radius:var(--r) var(--r) 0 0;overflow:hidden;background:#2A2620;aspect-ratio:16/9}
  .sbp-pic{display:block;width:100%;aspect-ratio:16/9;overflow:hidden;background:#2A2620}
  .sbp-pic img,.sbp-pic video,.sbp-pic canvas{width:100%;height:100%;object-fit:cover;display:block}
  .sbp-pic > i{display:none}
  .sbp-badge{position:absolute;left:8px;bottom:8px;padding:4px 9px;border-radius:var(--r);background:#151515;color:var(--cream);font-size:13px;font-weight:700}
  .sbp-tick{position:absolute;right:8px;top:8px;width:24px;height:24px;border-radius:var(--r);background:var(--green);color:#151515;display:flex;align-items:center;justify-content:center}.sbp-tick svg{width:15px}
  .sbp-hint{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#B5AF9F;font-size:14px;pointer-events:none}
  .sbp-bar{height:5px;background:#3A352C}.sbp-bar i{display:block;height:5px;background:var(--green)}
  .sbp-cbody{padding:11px 14px 14px}
  .sbp-name{display:flex;align-items:center;gap:7px}
  .sbp-name b{${RH};color:var(--orange);font-size:15px;flex:0 0 auto}
  .sbp-cover .sbp-name b,.sbp-cover .sbp-name .sbp-in{${RH};font-size:20px}
  .sbp-name.big b,.sbp-name.big .sbp-in{${RH};font-size:25px}
  .sbp-in{display:block;flex:1;width:100%;min-width:0;box-sizing:border-box;padding:4px 6px;border:1px solid transparent;border-radius:var(--r);background:transparent;color:var(--cream);font:inherit;line-height:1.35}
  .sbp-in::placeholder{color:#8B8576}
  .sbp-in:hover{border-color:#5A5446}.sbp-in:focus{border-color:var(--orange);background:var(--surface-1);outline:0}
  .sbp-shot .sbp-name .sbp-in{font-weight:700;font-size:15px}
  .sbp-desc{resize:none;overflow:hidden;margin:1px 0 0 -6px;width:calc(100% + 6px);color:#CFC7B3}
  .sbp-meta{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;margin-top:7px;font-size:13px;color:#B5AF9F}
  .sbp-dots{flex:0 0 40px;width:40px;height:40px;margin-right:-8px;border:0;background:none;color:var(--cream);font-size:20px;line-height:1}
  .sbp-add{min-height:180px;border:2px dashed #4A453A;border-radius:var(--r);background:transparent;color:#B5AF9F;font-size:16px}
  .sbp-add:hover{border-color:var(--orange);color:var(--cream)}
  .sbp-addsc.slim{min-height:84px}
  .sbp-adds{display:flex;gap:8px}.sbp-adds .sbp-add{flex:1 1 0;min-width:0;padding:0 8px}.sbp-7{margin:24px 0 0}
  .sbp-day small{margin-left:4px;font-family:var(--body,inherit);font-weight:400;font-size:14px;color:#B5AF9F}
  .sbp-part{padding:3px 8px;border-radius:var(--r);background:#3A2A1A;color:#FDB37E}
  .sbp-scene{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:flex-start;padding-bottom:16px;margin-bottom:16px;border-bottom:1px solid var(--line)}
  .sbp-scpic{flex:0 0 216px;width:216px;border-radius:var(--r)}
  .sbp-scb{flex:1 1 300px;min-width:0}.sbp-scb .sbp-desc{font-size:15px}
  .sbp-shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(222px,1fr));gap:22px 18px}
  .sbp-shot{min-width:0;position:relative;padding-top:9px}
  .sbp-shot.grp:before,.sbp-shot.grp:after{content:"";position:absolute;left:8px;right:8px;top:4px;height:2px;background:#8F8571}
  .sbp-shot.grp:after{left:16px;right:16px;top:0}
  .sbp-frame{border:2px solid #3A352C;border-radius:var(--r);margin-bottom:6px}
  .sbp-shot.on .sbp-frame,.sbp-frame:hover{border-color:var(--orange)}
  .sbp-shot .sbp-meta{margin-top:3px;flex-wrap:nowrap}.sbp-spec{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sbp-addcol{display:flex;flex-direction:column;gap:8px;padding-top:9px}.sbp-addcol .sbp-add{min-height:0;aspect-ratio:16/9}
  .drop{outline:3px solid var(--orange);outline-offset:3px}
  .sbp-tip{margin:0 0 12px;color:#B5AF9F}
  .sbp-row{display:flex;align-items:center;gap:12px;min-height:48px;padding:3px 8px;border-bottom:1px solid #27241F}
  .sbp-row.l0{background:var(--surface-1);padding:8px}.sbp-row.l2{padding-left:44px}
  .sbp-rpic{flex:0 0 62px;padding:0;border:0;border-radius:3px;overflow:hidden;background:#2A2620}
  .sbp-row > b{flex:0 0 46px;color:var(--orange);font-size:14px}
  .sbp-row .sbp-in{min-height:36px}.sbp-row .nm{flex:4 1 0;font-weight:700;font-size:15px}.sbp-row.l0 .nm{font-size:17px}.sbp-row.l2 .nm{font-weight:400}.sbp-row .ds{flex:5 1 0;color:#CFC7B3}
  .sbp-rspec{flex:0 0 170px;font-size:13px;color:#B5AF9F}
  .sbp-rowadd{margin:8px 0 20px 8px}
  .sbp-panel{flex:0 0 380px;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;overflow-y:auto;padding:12px 18px calc(var(--sab) + 24px);background:var(--surface-1);border-left:1px solid var(--line);color-scheme:dark}
  .sbp-panel > *{flex:0 0 auto}
  .sbp-ph{display:flex;align-items:center}.sbp-ph h2{flex:1;margin:0;${RH};font-size:19px}
  .sbp-x{width:44px;height:44px;border:0;background:none;color:var(--cream);font-size:26px;line-height:1}
  .sbp-ppic{position:relative;border-radius:var(--r);overflow:hidden}.sbp-ppic img,.sbp-ppic video,.sbp-ppic canvas{object-fit:contain}
  .sbp-src{display:grid;grid-template-columns:repeat(4,auto);gap:6px}
  .sbp-src button{min-height:44px;padding:0 6px;border:1px solid #454036;border-radius:var(--r);background:var(--surface-2);color:var(--cream)}
  .sbp-src button:hover{border-color:var(--orange)}
  .sbp-two,.sbp-three{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.sbp-three{grid-template-columns:repeat(3,minmax(0,1fr))}
  .sbp-panel label,.sbp-lines > span{font-size:13px;color:#B5AF9F}
  .sbp-f{display:block;width:100%;min-height:42px;box-sizing:border-box;margin-top:5px;padding:8px 10px;border:1px solid #454036;border-radius:var(--r);background:var(--bg);color:var(--cream);font:inherit;font-size:15px;line-height:1.4;resize:none}
  .sbp-f:focus{border-color:var(--orange);outline:0}
  .sbp-lines{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
  .sbp-line{display:flex;gap:6px;width:100%}.sbp-line .sbp-f{margin:0;flex:1}
  .sbp-line button{flex:0 0 46px;border:1px solid #454036;border-radius:var(--r);background:var(--surface-2);color:var(--cream);font-size:12.5px;font-weight:700}.sbp-line button:last-child{flex-basis:36px;border:0;background:none;font-size:19px;font-weight:400}
  .sbp-panel .sbp-check{display:flex;align-items:center;gap:10px;min-height:40px;font-size:15px;color:var(--cream)}.sbp-check input{width:22px;height:22px;accent-color:var(--green)}
  .sbp-foot{display:flex;flex-wrap:wrap;gap:6px;padding-top:12px;border-top:1px solid var(--line)}
  .sbp-pls{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 14px}
  @media (max-width:899px){
    .sbp-wideonly{display:none}
    .sbp-head{padding-left:calc(14px + var(--sal));padding-right:calc(14px + var(--sar))}
    .sbp-ttl{flex-basis:calc(100% - 60px)}.sbp-acts{width:100%}.sbp-seg{flex:1}.sbp-seg button{flex:1}.sbp-btn.go{flex:1}
    .sbp-main{padding-left:calc(14px + var(--sal));padding-right:calc(14px + var(--sar))}
    .sbp-panel{position:absolute;inset:0;z-index:3;border:0;padding-top:calc(var(--sat) + 10px)}
    .sbp-in,.sbp-desc{font-size:16px}
  }
  @media (max-width:600px){
    .sbp-covers{grid-template-columns:1fr;gap:14px}
    .sbp-cover{display:grid;grid-template-columns:128px 1fr}.sbp-cover .sbp-cpic{grid-row:1;border-radius:var(--r) 0 0 0;height:100%;aspect-ratio:auto;min-height:96px}.sbp-cover .sbp-pic{height:100%;aspect-ratio:auto}
    .sbp-cover .sbp-cbody{grid-column:2;grid-row:1;padding:8px 8px 8px 10px;min-width:0}.sbp-cover .sbp-bar{grid-column:1/-1;grid-row:2}
    .sbp-cover .sbp-name b,.sbp-cover .sbp-name .sbp-in{font-size:18px}.sbp-badge{left:6px;bottom:6px;padding:3px 7px}
    .sbp-add{min-height:64px}
    .sbp-scpic{flex-basis:112px;width:112px}.sbp-scb{flex-basis:180px}
    .sbp-shots{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 12px}
    .sbp-shot .sbp-name .sbp-in{font-size:15px}
    .sbp-row{flex-wrap:wrap;gap:2px 8px;padding:7px 4px}.sbp-row.l2{padding-left:26px}.sbp-row .nm{flex:1 1 0}.sbp-row .ds{flex:1 0 100%;order:5}.sbp-rspec{display:none}.sbp-row > b{flex-basis:auto;min-width:32px}.sbp-tip{display:none}
  }
  .sd{display:flex;flex-direction:column;gap:14px;max-width:760px;width:100%;margin:0 auto}.sd-sum{margin:0;color:#B5AF9F;font-size:15px}
  .sd-row{position:relative;display:flex;gap:14px;flex:0 0 auto;padding:12px 12px 17px;border:2px solid var(--line);border-radius:var(--r);background:var(--surface-1);color:var(--cream);font:inherit;text-align:left;cursor:pointer;overflow:hidden}
  .sd-row.on{border-color:var(--orange)}.sd-row .sbp-pic{flex:0 0 132px;width:132px;align-self:flex-start;border-radius:var(--r)}
  .sd-b{display:flex;flex-direction:column;gap:1px;min-width:0}.sd-b em{font-style:normal;font-weight:700;font-size:14px;color:var(--orange)}.sd-b b{${RH};font-size:19px;line-height:1.2}.sd-b small{font-size:14px;color:#B5AF9F}
  .sd-bar{position:absolute;left:0;right:0;bottom:0;height:5px;background:#3A352C}.sd-bar i{display:block;height:5px;background:var(--green)}
  .sd-foot{flex:0 0 auto;padding:12px 16px calc(var(--sab) + 16px);border-top:1px solid var(--line);background:var(--bg)}.sd-foot button{display:block;width:100%;max-width:760px;margin:0 auto}
  .sd-strip{display:flex;align-items:center;gap:12px;width:100%;margin:0 0 14px;padding:11px 14px;border:1px solid var(--streak-border);border-radius:var(--r);background:var(--surface-1);color:var(--cream);font:inherit;text-align:left;cursor:pointer}
  .sd-strip > span:first-child{flex:1;min-width:0}.sd-strip b{display:block;${RH};font-size:16px}.sd-strip small{font-size:13.5px;color:#B5AF9F}.sd-go{padding:8px 14px;border-radius:var(--r);background:var(--orange);color:#151515;font-weight:700}
  .sh-news{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;max-width:560px;margin:0 0 16px}.sh-new{min-height:76px;padding:11px 14px;border:1px solid #454036;border-radius:var(--r);background:var(--surface-1);color:var(--cream);font:inherit;text-align:left;cursor:pointer}.sh-new b{display:block;${RH};font-size:19px}.sh-new small{font-size:14px;color:#CFC7B3}.sh-new.go{background:var(--orange);border-color:var(--orange);color:#151515}.sh-new.go small{color:#151515}
  .sh-arc{display:flex;align-items:center;justify-content:center}
  .sh-top{display:flex;gap:10px;margin:0 0 18px}.sh-top .btn-sm{height:44px;flex:0 0 auto}.sh-q{flex:0 1 440px;min-width:0;height:44px;box-sizing:border-box;padding:0 13px;border:1px solid var(--line);border-radius:var(--r);background:var(--surface-1);color:var(--cream);font:inherit;font-size:16px}.sh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:18px 14px}
  .sh-card{padding:0 0 10px;border:1px solid var(--line);border-radius:var(--r);background:var(--surface-1);color:var(--cream);font:inherit;text-align:left;cursor:pointer;overflow:hidden}.sh-card:hover{border-color:var(--orange)}
  .sh-card b{display:block;margin:9px 11px 2px;font-size:15px;line-height:1.3}.sh-card small{display:block;margin:0 11px;font-size:13px;color:#B5AF9F}
  @media (max-width:600px){ .sh-grid{grid-template-columns:repeat(2,minmax(0,1fr))} }`;
  function css(){ if(document.getElementById('sbp-css')) return; const st = document.createElement('style'); st.id = 'sbp-css'; st.textContent = CSS; document.head.appendChild(st); }

  Screens.register('story-page', mount);
  Screens.register('story-day', mountDay);
  Screens.register('story-home', mountHome);
  global.StoryPage = { openVideo, scenesOn, decorateToday, tally, isGroup, open:p => Screens.push('story-page', p) };
})(window);
