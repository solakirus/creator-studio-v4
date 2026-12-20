/* A video's schedule — the days it is shot, edited and posted (Kris, 20 Dec
   2026: "a lot of the videos … need edit time and shoot time and days for
   shooting and days for editing", seen as a production timeline).

   Kept on the video itself, so it syncs with it:
     vlog.schedule / clip.schedule = { days: { "2026-12-20": "film"|"edit"|"post" }, set: true }
   Until it's set by hand it is worked out from what is already planned:
     film  the days of an episode's sequences; a clip's shoot tasks
     edit  edit tasks tied to the video (the pipeline makes these for clips)
     post  an episode's release date; a clip's publish task or scheduledAt

   Days painted by hand become tasks on Today ("Shoot · Week 3"), marked with
   schedKey so they move or go when the day does. A day that already has the
   video's own task of that kind (a sequence sent to tasks, the pipeline's
   edit) gets no second one.

     Schedule.mount(host, { kind:'vlog'|'clip', get, put, title })   the section
     Schedule.daysOf(kind, rec)        → { iso: type }   (stored or worked out)
     Schedule.sync(kind, rec)          tasks in step with the days
     Schedule.production(fromIso, n)   every video for the timeline, the stage
                                       board and deadlines (screen + widgets) */
(function(global){
  const esc = s => U.esc(s);
  const DAY = 86400000;
  const TYPES = ['film', 'edit', 'post'];
  const LABEL = { film:'Shoot', edit:'Edit', post:'Post' };
  const COLOR = { film:'#FB6900', edit:'#85B7EB', post:'#ED93B1' };
  const TASK_KIND = { film:'shoot', edit:'edit', post:'publish' };
  const KIND_TYPE = { shoot:'film', edit:'edit', publish:'post' };

  const pad = n => String(n).padStart(2, '0');
  const iso = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); };
  const todayIso = () => iso(new Date());
  const between = (a, b) => Math.round((fromIso(b) - fromIso(a)) / DAY);
  const sundayOf = s => addDays(s, -fromIso(s).getDay());
  const short = s => { const d = fromIso(s); return d.toLocaleDateString(undefined, { weekday:'short', day:'numeric' }); };

  /* programme day number <-> date, from one anchor */
  let anchor = null;
  async function dayAnchor(){
    if(!anchor || anchor.on !== todayIso()) anchor = { on: todayIso(), n: await Data.currentDay() };
    return anchor;
  }
  async function isoOfDay(n){ const a = await dayAnchor(); return addDays(a.on, n - a.n); }
  async function dayOfIso(s){ const a = await dayAnchor(); return a.n + between(a.on, s); }

  const titleOf = (kind, r) => (r && (r.title || (kind === 'vlog' ? 'Episode' : 'Clip'))) || 'Video';
  const linkOf = (kind, r) => kind === 'vlog' ? `cs4://go/vlog/${encodeURIComponent(r.id)}` : `cs4://go/clip/${encodeURIComponent(r.id)}`;
  const ownTasks = (kind, r, tasks) => tasks.filter(t => kind === 'vlog' ? t.vlogId === r.id : t.clipId === r.id);

  /* ---------- the days ---------- */

  async function worked(kind, r, tasks){
    const days = {};
    const put = (k, ty) => { if(k && !days[k]) days[k] = ty; };
    for(const t of ownTasks(kind, r, tasks || await Data.tasks())){
      const ty = KIND_TYPE[t.kind];
      if(ty && typeof t.day === 'number') put(await isoOfDay(t.day), ty);
    }
    if(kind === 'vlog'){
      const acts = r.acts || (r.beats ? [{ beats:r.beats }] : []);
      for(const a of acts) for(const b of (a.beats || [])) if(typeof b.day === 'number') put(await isoOfDay(b.day), 'film');
      try {
        if(global.Months && Months.datesOf){
          const d = await Months.datesOf(r);
          const rd = d && d.releaseDate;
          if(rd) put(/^\d{4}-\d{2}-\d{2}$/.test(String(rd)) ? String(rd) : iso(rd), 'post');
        }
      } catch(e){}
    } else if(r.scheduledAt){
      put(iso(r.scheduledAt), 'post');
    }
    return days;
  }

  async function daysOf(kind, r, tasks){
    if(r && r.schedule && r.schedule.set && r.schedule.days) return { ...r.schedule.days };
    return worked(kind, r, tasks);
  }

  /* ---------- tasks in step with the days ---------- */

  async function sync(kind, r){
    const days = await daysOf(kind, r);
    const all = await Data.tasks();
    const mine = ownTasks(kind, r, all);
    const tag = `${kind}:${r.id}`;
    const made = mine.filter(t => t.schedKey && t.schedKey.startsWith(tag + '|'));
    const want = new Set(Object.entries(days).map(([d, ty]) => `${tag}|${ty}|${d}`));
    let changed = 0;

    /* ones made for a day that's gone or changed: removed, unless done */
    for(const t of made){
      if(want.has(t.schedKey) || t.view === 'done') continue;
      await Store.del('tasks', t.id);
      changed++;
    }
    /* a painted day without the video's own task of that kind: make one */
    const have = new Set();
    for(const t of mine){
      const ty = KIND_TYPE[t.kind];
      if(!ty || typeof t.day !== 'number') continue;
      if(t.schedKey && !want.has(t.schedKey) && t.view !== 'done') continue;   /* just removed */
      have.add(`${ty}|${await isoOfDay(t.day)}`);
    }
    if(kind === 'vlog'){
      const acts = r.acts || (r.beats ? [{ beats:r.beats }] : []);
      for(const a of acts) for(const b of (a.beats || [])) if(typeof b.day === 'number') have.add(`film|${await isoOfDay(b.day)}`);
    }
    for(const [d, ty] of Object.entries(days)){
      if(have.has(`${ty}|${d}`)) continue;
      if(d < addDays(todayIso(), -1)) continue;         /* not for days already gone */
      const title = titleOf(kind, r);
      await Store.put('tasks', {
        id: U.taskId(), day: await dayOfIso(d),
        title: `${LABEL[ty]} · ${title}`, cad: kind === 'vlog' ? 'Episode' : 'Clip',
        pri: ty === 'post' ? 'high' : 'med', at: null, prog: '', view: 'todo',
        kind: TASK_KIND[ty], subs: [], shots: [],
        ...(kind === 'vlog' ? { vlogId: r.id } : { clipId: r.id }),
        schedKey: `${tag}|${ty}|${d}`
      });
      changed++;
    }
    if(changed){
      Data.invalidate('tasks');
      try { if(global.Widget) Widget.refresh(); } catch(e){}
    }
    return changed;
  }

  /* ---------- the section ---------- */

  function mount(host, o){
    if(!host) return;
    let mode = 'film', start = sundayOf(todayIso()), days = {}, loaded = false;
    async function load(){
      const r = o.get();
      days = await daysOf(o.kind, r);
      /* open on the week its first day is in, if that's later than this one */
      if(!loaded){
        const first = Object.keys(days).sort().find(d => d >= sundayOf(todayIso()));
        if(first) start = sundayOf(first) > addDays(start, 7) ? sundayOf(first) : start;
        loaded = true;
      }
      draw();
    }
    function line(ty){
      const ds = Object.keys(days).filter(d => days[d] === ty).sort();
      return ds.length
        ? `<span class="sch-dot" style="background:${COLOR[ty]}"></span>${LABEL[ty]} · ${ds.length} day${ds.length === 1 ? '' : 's'} · ${ds.slice(0, 6).map(short).join(', ')}${ds.length > 6 ? '…' : ''}`
        : `<span class="sch-dot off"></span><span class="sch-muted">No ${LABEL[ty].toLowerCase()} days yet</span>`;
    }
    function draw(){
      const t = todayIso();
      const cells = [...Array(14).keys()].map(i => {
        const d = addDays(start, i), ty = days[d];
        return `<button class="sch-d${ty ? ' on' : ''}${d === t ? ' td' : ''}" data-sd="${d}" style="${ty ? `background:${COLOR[ty]}` : ''}"
          aria-label="${esc(fromIso(d).toDateString())}${ty ? ' · ' + LABEL[ty] : ''}"><b>${fromIso(d).getDate()}</b><i>${ty ? LABEL[ty] : ''}</i></button>`;
      }).join('');
      host.innerHTML = `<div class="sch">
        <div class="sch-modes" role="group" aria-label="What to paint">${TYPES.map(ty =>
          `<button class="sch-m" data-sm="${ty}" aria-pressed="${ty === mode}" style="${ty === mode ? `background:${COLOR[ty]};color:#1c1a17` : ''}">${LABEL[ty]}</button>`).join('')}</div>
        <div class="sch-nav"><button class="btn-sm" data-snav="-7" aria-label="Earlier">‹</button>
          <span>${fromIso(start).toLocaleDateString(undefined, { month:'short', day:'numeric' })} – ${fromIso(addDays(start, 13)).toLocaleDateString(undefined, { month:'short', day:'numeric' })}</span>
          <button class="btn-sm" data-snav="7" aria-label="Later">›</button></div>
        <div class="sch-dow">${'SMTWTFS'.split('').concat('SMTWTFS'.split('')).slice(0, 7).map(x => `<span>${x}</span>`).join('')}</div>
        <div class="sch-grid">${cells}</div>
        <div class="sch-sum" aria-live="polite" aria-atomic="true">${TYPES.map(line).join('<br>')}</div>
        <p class="hintline" style="margin:8px 0 0">Tap a day to paint it, again to clear. Painted days go on Today as tasks.</p>
      </div>`;
    }
    host.addEventListener('click', async e => {
      const m = e.target.closest('[data-sm]');
      if(m){ mode = m.dataset.sm; return draw(); }
      const n = e.target.closest('[data-snav]');
      if(n){ start = addDays(start, +n.dataset.snav); return draw(); }
      const d = e.target.closest('[data-sd]');
      if(!d) return;
      const k = d.dataset.sd;
      if(days[k] === mode) delete days[k]; else days[k] = mode;
      draw();
      const r = o.get();
      r.schedule = { days: { ...days }, set: true };
      await o.put(r);
      await sync(o.kind, r);
      try { if(global.Widget) Widget.refresh(); } catch(e){}
      if(o.onChange) o.onChange(days);
    });
    load();
    return { reload: load };
  }

  /* ---------- the production picture ---------- */

  const STAGE = { plan:'Plan', shoot:'Shoot', edit:'Edit', post:'Post' };
  function shotsOf(kind, r){
    let got = 0, total = 0;
    if(kind === 'vlog'){
      const acts = r.acts || (r.beats ? [{ beats:r.beats }] : []);
      acts.forEach(a => (a.beats || []).forEach(b => (b.shots || []).forEach(s => { total++; if(s && s.done) got++; })));
    } else {
      const l = Array.isArray(r.shotList) ? r.shotList : [];
      total = l.length; got = l.filter(s => s && s.done).length;
    }
    return { got, total };
  }

  async function production(from, n){
    const t = todayIso();
    from = from || sundayOf(t); n = n || 14;
    const to = addDays(from, n - 1);
    const tasks = await Data.tasks();
    const out = [];
    const consider = async (kind, r) => {
      const days = await daysOf(kind, r, tasks);
      const list = Object.keys(days).sort();
      if(!list.length) return;
      const posts = list.filter(d => days[d] === 'post');
      const lastPost = posts[posts.length - 1] || null;
      const nextPost = posts.find(d => d >= t) || null;
      /* out already: its post day is gone (or it's published) */
      const published = kind === 'clip' && global.Lifecycle && Lifecycle.stageOf(r) === 'published';
      if(published || (lastPost && lastPost < t && !nextPost)) return;
      const sh = shotsOf(kind, r);
      const films = list.filter(d => days[d] === 'film'), edits = list.filter(d => days[d] === 'edit');
      const lc = kind === 'clip' && global.Lifecycle ? Lifecycle.stageOf(r) : null;
      const shotAll = (sh.total && sh.got === sh.total) || lc === 'shot' || lc === 'editing';
      let stage;
      if(shotAll) stage = edits.length && edits[edits.length - 1] < t && nextPost ? 'post' : 'edit';
      else if(sh.got || (films[0] && films[0] <= t)) stage = 'shoot';
      else stage = 'plan';
      out.push({ kind, id: r.id, title: titleOf(kind, r), days, first: list[0], last: list[list.length - 1],
        inView: list.some(d => d >= from && d <= to), nextPost, stage, got: sh.got, total: sh.total, link: linkOf(kind, r) });
    };
    try { for(const v of (await Store.all('vlogs')).values) await consider('vlog', v); } catch(e){}
    try { for(const c of await Data.clips()) await consider('clip', c); } catch(e){}

    const stages = { plan:0, shoot:0, edit:0, post:0 };
    out.forEach(x => stages[x.stage]++);
    const timeline = out.filter(x => x.inView).sort((a, b) => a.first.localeCompare(b.first));
    const due = out.filter(x => x.nextPost).sort((a, b) => a.nextPost.localeCompare(b.nextPost)).map(x => ({
      ...x, inDays: between(t, x.nextPost),
      sub: [STAGE[x.stage], x.total ? `${x.got}/${x.total} shots` : '', 'post ' + fromIso(x.nextPost).toLocaleDateString(undefined, { weekday:'short' })].filter(Boolean).join(' · ')
    }));
    return { from, to, today: t, n, timeline, stages, due, all: out };
  }

  (function css(){
    if(typeof document === 'undefined' || document.getElementById('sch-css')) return;
    const st = document.createElement('style'); st.id = 'sch-css';
    st.textContent = `
    .sch-modes{display:flex;gap:6px;margin:0 0 10px}
    .sch-m{flex:1;border:1px solid var(--line);border-radius:10px;padding:9px 0;font-weight:700;font-size:14px;background:var(--surface-2);color:var(--cream);cursor:pointer}
    .sch-nav{display:flex;align-items:center;justify-content:space-between;margin:0 0 6px;font-size:13px;color:var(--muted)}
    .sch-dow,.sch-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}
    .sch-dow{font-size:11px;color:var(--muted);text-align:center;margin:0 0 3px}
    .sch-d{height:48px;border:none;border-radius:9px;background:var(--surface-2);color:var(--cream);cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:0}
    .sch-d b{font-size:15px}
    .sch-d i{font-style:normal;font-size:10px;height:11px}
    .sch-d.on{color:#1c1a17}
    .sch-d.td{outline:1.5px solid var(--cream);outline-offset:-1.5px}
    .sch-sum{margin-top:12px;font-size:14px;line-height:1.6}
    .sch-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;vertical-align:0}
    .sch-dot.off{background:#4a463f}
    .sch-muted{color:var(--muted)}`;
    document.head.appendChild(st);
  })();

  global.Schedule = { mount, daysOf, sync, production, worked, TYPES, LABEL, COLOR, addDays, sundayOf, todayIso, isoOfDay, dayOfIso };
})(window);
