/* Vlog Builder — a whole video planned before it exists.
   Outline > acts > beats > shots, with dates and real clips attached. */
(function(){
  const { ICON } = U;
  const esc = t => U.esc(t);

  const FORMATS = {
    daily:  { n:'Daily',     d:'Day in the life',     len:'8'  },
    build:  { n:'Build log', d:'Project over time',   len:'8'  },
    howto:  { n:'How-to',    d:'Teach one thing',     len:'15' },
    weekly: { n:'Weekly',    d:'A week in one video', len:'15' },
    short:  { n:'Short',     d:'Vertical, under 60s', len:'3'  }
  };
  const LENGTHS = ['3','8','15','20'];
  const LEN_LABEL = { '3':'3 min', '8':'8 min', '15':'15 min', '20':'20 min+' };

  /* Starting shapes. A weekly vlog is acts by day; the rest are acts by story. */
  const PRESETS = {
    weekly: { n:'Week, day by day', d:'One act per day', acts:
      /* Sunday first: a vlog week starts where yours does, not where a calendar
         library happens to. */
      ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
        /* A day is a container, so it starts with three empty sequences to rename
           rather than one named after the day — "Monday" is not something you
           can shoot, and most days end up with at least three things in them. */
        .map(d => ({ title:d, beats:[1,2,3].map(n => ({
          title:`Sequence ${n}`, purpose:'', setup:'talking', shots:[] })) })) },
    threeact: { n:'Three acts', d:'Setup, work, payoff', acts:[
      { title:'Act 1 — Setup', beats:[
        { title:'Cold open — the best 3 seconds', purpose:'Earn the next ten seconds' },
        { title:'Set up what this is', purpose:'Tell them what they are here for' }] },
      { title:'Act 2 — The work', beats:[
        { title:'The work itself', purpose:'Show the effort, not just the result' },
        { title:'The turn — what went wrong', purpose:'Give it stakes' }] },
      { title:'Act 3 — Payoff', beats:[
        { title:'The result', purpose:'Pay off the promise' },
        { title:'Outro and next hook', purpose:'Keep them for the next one' }] }
    ]},
    chrono: { n:'Chronological', d:'Start to finish', acts:[
      { title:'The day', beats:[
        { title:'Establishing shot', purpose:'Set place and time' },
        { title:'Morning / setup', purpose:'Show the starting point' },
        { title:'The main block of work', purpose:'The substance' },
        { title:'Wrap — what got done', purpose:'Close the loop' }] }
    ]},
    blank: { n:'Blank', d:'Build it yourself', acts:[{ title:'Act 1', beats:[] }] }
  };

  const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2,5);
  const all = async () => {
    const { values } = await Store.all('vlogs');
    return values.sort((a,b) => b.createdAt - a.createdAt);
  };
  function fmtTime(hhmm){
    if(!hhmm) return '';
    const [h,m] = hhmm.split(':').map(Number);
    const ap = h >= 12 ? 'P' : 'A', hr = h % 12 === 0 ? 12 : h % 12;
    return m ? `${hr}:${String(m).padStart(2,'0')}${ap}` : `${hr}${ap}`;
  }
  /* Older outlines were a flat beat list. Fold them into one act. */
  function migrate(v){
    if(!v.acts){
      v.acts = [{ id:uid('a'), title:'Act 1', day:null, open:true,
                  beats:(v.beats || []).map(b => ({ ...b, shots:b.shots || [], purpose:b.purpose || '' })) }];
      delete v.beats;
    }

    /* An older template named a day's only sequence after the day — "Monday —
       what happened" — which made the day and the sequence look like the same
       thing. Numbered within their day instead, so the name says where it sits
       until you give it a real one. */
    (v.acts || []).forEach(a => {
      (a.beats || []).forEach((b, i) => {
        if(/^.+\s—\s*what happened$/i.test(b.title || '')) b.title = `Sequence ${i + 1}`;
      });
    });

    return v;
  }
  const everyBeat = v => v.acts.flatMap(a => a.beats.map(b => ({ act:a, beat:b })));

  /* Deleting episodes. The research tagged to one goes back to unassigned
     rather than going with it, a month just gets its week slot back, and any
     tasks already sent to your days stay where they are. */
  async function deleteEpisodes(ids){
    const gone = new Set(ids);
    try {
      const { values } = await Store.all('sources');
      for(const r of values.filter(x => gone.has(x.vlogId))) await Store.put('sources', { ...r, vlogId:null });
    } catch(e){}
    for(const id of ids) await Store.del('vlogs', id);
    if(window.Months) Months.invalidate();
  }

  /* Duplicating an episode (21 Nov 2026): the plan comes across — its days,
     sequences, scripts, shots, frames, reference videos and cover — as a new,
     unfilmed episode with no week yet ("No week set"), so it never takes the
     original's week or its month slot. Left behind: what belongs to the
     original's run — done ticks, the tasks it sent to your days, the days it
     was scheduled on, its edit walkthrough, a month's W/L, the clip a
     sequence was linked to and the research tagged to it.
     Every act, sequence and shot gets a new id (and anything inside that
     pointed at them follows), so a task or a lookup by id can't land on the
     copy. A grabbed reference clip is copied too: the original's goes 3 days
     after it is posted, and the copy's shot would lose its clip with it. */
  async function duplicateEpisode(id){
    const src = await Store.get('vlogs', id);
    if(!src) return null;
    const orig = migrate(JSON.parse(JSON.stringify(src)));
    const ids = new Map();
    const fresh = (old, p) => { if(old && !ids.has(old)) ids.set(old, uid(p)); return ids.get(old); };
    (orig.acts || []).forEach(a => { fresh(a.id, 'a'); (a.beats || []).forEach(b => { fresh(b.id, 'b');
      (b.shots || []).forEach(sh => fresh(sh && sh.id, 's')); }); });
    /* every exact use of an old id, wherever it sits in the plan */
    const swap = x => {
      if(typeof x === 'string') return ids.has(x) ? ids.get(x) : x;
      if(Array.isArray(x)) return x.map(swap);
      if(x && typeof x === 'object'){ const o = {}; for(const k of Object.keys(x)) o[k] = swap(x[k]); return o; }
      return x;
    };
    const v = swap(orig);
    v.id = uid('v');
    v.title = (String(src.title || 'Vlog').replace(/\s*\(copy( \d+)?\)$/, '')) + ' (copy)';
    v.week = null; v.monthId = null; v.createdAt = Date.now();
    ['editSteps', 'result', 'isVerdict', 'posted', 'postedAt', 'updatedAt'].forEach(k => delete v[k]);
    for(const a of v.acts || []){
      a.day = null;
      for(const b of a.beats || []){
        b.done = false; b.day = null; b.at = null; b.clipId = null;
        delete b.taskId; delete b.doneAt;
        for(const sh of b.shots || []){
          if(!sh || typeof sh !== 'object') continue;
          delete sh.done; delete sh.doneAt;
          const r = sh.vref, m = r && /^rc:(.+):(clip|gif)$/.exec(r.clip || r.gif || '');
          if(m){
            try {
              const rc = await Store.get('ref-clips', m[1]);
              if(rc){
                const nid = uid('rc');
                await Store.put('ref-clips', { ...rc, id:nid });
                sh.vref = { ...r, ...(r.clip ? { clip:`rc:${nid}:clip` } : {}), ...(r.gif ? { gif:`rc:${nid}:gif` } : {}) };
              }
            } catch(e){}
          }
        }
      }
    }
    await Store.put('vlogs', v);
    /* its cover picture, if it has one */
    try {
      if(window.Cover){ const art = await Store.get('art', Cover.key('vlog', src.id)); if(art) await Store.put('art', art, Cover.key('vlog', v.id)); }
    } catch(e){}
    if(window.Months) Months.invalidate();
    if(window.MediaLib && MediaLib.invalidate) MediaLib.invalidate();
    return v;
  }

  /* ---------- list: episodes, by month ---------- */
  async function mountList(el, params){
    /* Hosted inside the Content tab there is already a heading and a nav above
       it, and a back button would go nowhere. */
    const embedded = !!(params && params.embedded);
    async function render(){
      const rows = (await all()).map(migrate);
      const thisWeek = await Data.currentWeek();
      if(window.Cover) await Cover.ready();
      let unassigned = 0;
      try { unassigned = window.Research ? (await Research.unassigned()).length : 0; } catch(e){}

      /* An episode tagged to a challenge month sits under that month (a week
         belongs to the month its Saturday is in, so week 1 is October); one
         that isn't falls back to the calendar month its week starts in. Keys
         are dates, so the groups sort in time order. */
      let chMonths = {};
      try { if(window.Months) chMonths = Object.fromEntries((await Months.all()).map(m => [m.id, m])); } catch(e){}
      const groups = {};
      for(const v of rows){
        const wk = v.week || null;
        const cm = v.monthId && chMonths[v.monthId];
        let key, label;
        if(cm && cm.startDate){
          key = cm.startDate;
          label = `${cm.name || 'Month'} ${new Date(Months.ts(cm.endDate || cm.startDate)).getFullYear()}`;
        } else if(wk){
          const m = await Data.monthOfWeek(wk);
          key = m.key + '-01'; label = m.label;
        } else { key = 'none'; label = 'No week set'; }
        (groups[key] = groups[key] || { label, items:[] }).items.push({ v, wk });
      }
      /* earliest first: month 1 at the top, "No week set" last */
      const keys = Object.keys(groups).sort();

      const head = Screens.bar({ kicker:'Creator studio', title:'Vlog',
        actions:`${window.ViewAs ? ViewAs.picker('vlog') : ''}<button class="btn-sm" data-a="challenges">Challenges</button>
                 <button class="btn-sm accent" data-a="new">+ New</button>` });

      el.innerHTML = (embedded ? '' : head) + `
      <div class="view">
        ${embedded ? `<div class="pagehead"><h1 class="page-title">Vlog</h1>
          <span class="headacts" style="display:flex;gap:8px;align-items:center">
            ${window.ViewAs ? ViewAs.picker('vlog') : ''}
            <button class="headbtn" data-a="challenges">CHALLENGES</button>
            <button class="headbtn" data-a="new">NEW</button>
          </span></div>` : ''}
        ${window.Research ? `<div class="epmonth" style="margin:0 0 16px">
          <button class="epm-open" data-a="research">
            <span class="k">Research</span>
            <b>${unassigned ? `${unassigned} unassigned` : 'Quotes, studies, experiments'}</b>
          </button>
          <button class="btn-sm accent" data-a="rs-quick">+ Log</button>
        </div>` : ''}
        ${rows.length ? keys.map(k => `
          <div class="sec"><h2>${groups[k].label}</h2><div class="rule"></div>
            <span class="alt">${groups[k].items.length}</span></div>
          <div class="list ${window.ViewAs ? ViewAs.cls('vlog') : ''}" data-lay-host="vlog">
            ${groups[k].items.sort((a,b) => ((a.wk ?? 1e9) - (b.wk ?? 1e9)) || ((a.v.createdAt || 0) - (b.v.createdAt || 0))).map(({ v, wk }) => {
              const beats = everyBeat(v);
              const done = beats.filter(x => x.beat.done).length;
              const shots = beats.reduce((n,x) => n + (x.beat.shots || []).length, 0);
              const pct = beats.length ? Math.round((done / beats.length) * 100) : 0;
              const state = !beats.length ? 'draft' : done === beats.length ? 'done' : 'live';
              const label = !beats.length ? 'Empty' : done === beats.length ? 'Wrapped' : 'In progress';
              /* the same card a series uses, so the three sections read alike */
              return `<article class="mediacard vswipe" data-id="${v.id}">
                <span class="swipe-label l">Duplicate</span><span class="swipe-label r">Delete</span>
                <div class="card" data-open="${v.id}">
                <div class="art" style="background-image:${window.Cover ? Cover.bg('vlog', v.id, U.generatedArt(v.id, v.title)) : U.generatedArt(v.id, v.title)}">${window.Cover ? Cover.btn('vlog', v.id) : ''}</div>
                <span class="state ${state}">${label}</span>
                <div class="body"><h3>${wk ? `Ep ${wk} · ` : ''}${v.title}</h3>
                  <div class="meta">
                    <span>${wk ? `Week ${wk}${wk === thisWeek ? ' · this week' : ''}` : 'Unscheduled'}</span>
                    <span class="sep">|</span><span class="st">${done} / ${beats.length} sequences</span>
                    <span class="sep">|</span><span class="st">${shots} shot${shots===1?'':'s'}</span>
                    ${(() => { const st = window.EditSteps && EditSteps.stage(v); return st && st.started ? `<span class="sep">|</span><span class="st">${st.done ? '✓ Edit done' : 'Edit: ' + esc(st.name)}</span>` : ''; })()}
                  </div>
                </div>
                <div class="progress"><i style="width:${pct}%"></i></div>
              </div></article>`;
            }).join('')}
          </div>`).join('')
        : `<div class="empty"><b>No vlogs yet</b>One vlog per week, Sunday to Saturday. Plan its days, sequences and shots here, then shoot against it.</div>`}
        <p class="note">${rows.length ? 'Swipe a vlog right to duplicate it, left to delete it. ' : ''}Vlogs are numbered by week and run continuously. Scheduled sequences appear on Today.</p>
      </div>`;
    }
    /* The Content tab re-mounts a section every time you switch to it, so an
       unguarded listener stacks: three visits, three pushes from one tap. */
    /* hold an episode to pick several, then delete them together */
    if(window.Select) Select.enable(el, {
      itemSelector: '.mediacard',
      noun: 'vlog',
      idOf: n => { const c = n.querySelector('[data-open]'); return c ? c.dataset.open : null; },
      warning: 'Their sequences go with them. You can bring them back from Settings → Recently deleted for 30 days. Research on them goes back to unassigned; tasks already on your days stay.',
      extra: [{ label:'Duplicate', run: async (ids, done) => {
        let n = 0;
        for(const id of ids) if(await duplicateEpisode(id)) n++;
        U.toast(n === 1 ? 'Duplicated — the copy is under “No week set”' : `${n} vlogs duplicated — the copies are under “No week set”`);
        done();
      } }],
      onDelete: deleteEpisodes,
      onDone: render
    });

    /* v4 (21 Nov 2026): swipe a vlog like a task — right duplicates it, left
       deletes it. A delete shows the Undo bar (trash.js) and sits in Recently
       deleted for 30 days, so it doesn't stop to ask. */
    if(window.SwipeCards && !el.dataset.swipeEpisodes){
      el.dataset.swipeEpisodes = '1';
      const picking = () => !!(el.classList.contains('selecting') || el.querySelector('.selecting'));
      SwipeCards.wire(el, {
        selector: '.mediacard.vswipe',
        onRight: async id => {
          if(picking()) return render();
          const copy = await duplicateEpisode(id);
          U.toast(copy ? 'Duplicated — the copy is under “No week set”' : 'Could not duplicate it');
          render();
        },
        onLeft: async id => {
          if(picking()) return render();
          await deleteEpisodes([id]);
          render();
        }
      });
      /* Undo on the bar brings it back: show it again */
      const onBack = e => { if(!el.isConnected) return window.removeEventListener('cs-restored', onBack);
        if(!e.detail || !e.detail.stores || e.detail.stores.includes('vlogs')) render(); };
      window.addEventListener('cs-restored', onBack);
    }

    if(!el.dataset.wiredEpisodes){
      el.dataset.wiredEpisodes = '1';
      el.addEventListener('click', e => {
        const a = e.target.closest('[data-a]');
        if(a && a.dataset.a === 'new') return Screens.push('vlog-new', { onDone:render });
        if(a && a.dataset.a === 'challenges') return Screens.push('challenges', {});
        if(a && a.dataset.a === 'research') return Screens.push('research', { onChange:render });
        if(a && a.dataset.a === 'rs-quick') return Research.quickAdd({ onSaved:render });
        const o = e.target.closest('[data-open]');
        if(o) Screens.push('vlog', { id:o.dataset.open, onChange:render });
      });
    }
    render();
    /* a cover set from a card (cover.js) redraws the list while it is open */
    const onCover = () => { if(!el.isConnected) return window.removeEventListener('cs-cover', onCover); render(); };
    window.addEventListener('cs-cover', onCover);
  }

  /* ---------- create ---------- */
  async function mountNew(el, params){
    let format = 'weekly', preset = 'weekly', length = '15', seriesId = null;
    let week = await Data.currentWeek();
    const series = await Data.series();


    function render(){
      const s = series.find(x => x.id === seriesId);

      /* The page used to have a navy gradient and its own set of classes — a
         visual language nothing else in the app spoke. Same controls, the
         standard page format. */
      el.innerHTML = Screens.bar({ kicker:'Vlog', title:'New vlog' }) + `
      <div class="view">
        <div class="pagehead"><h1 class="page-title">New vlog</h1></div>

        <h3 class="pgh" style="margin-top:4px">Format</h3>
        <div class="pgseg" data-group="format">
          ${Object.entries(FORMATS).map(([k,v]) =>
            `<button type="button" data-set="format" data-v="${k}" aria-pressed="${format===k}">
              <b>${v.n}</b><small>${v.d}</small></button>`).join('')}
        </div>

        <h3 class="pgh">How it is broken up</h3>
        <div class="pgseg" data-group="preset">
          ${Object.entries(PRESETS).map(([k,v]) =>
            `<button type="button" data-set="preset" data-v="${k}" aria-pressed="${preset===k}">
              <b>${v.n}</b><small>${v.d}</small></button>`).join('')}
        </div>

        <h3 class="pgh">Target length</h3>
        <select id="ep-len" class="pgbar">
          ${LENGTHS.map(l => `<option value="${l}" ${length===l ? 'selected' : ''}
            >${LEN_LABEL[l]}</option>`).join('')}
        </select>

        <h3 class="pgh">Which week</h3>
        <button class="noterow" data-a="week">
          <span class="dot" style="background:var(--orange)"></span>
          <span class="t"><b>Vlog ${week}</b><small id="wkdates">Week ${week}</small></span>
          ${ICON.chevR}
        </button>

        <h3 class="pgh">Series</h3>
        <button class="noterow" data-a="series">
          <span class="dot" style="background:${s ? 'var(--orange)' : 'var(--dim)'}"></span>
          <span class="t"><b>${s ? s.title : 'Not part of a series'}</b>
            <small>Tap to choose</small></span>
          ${ICON.chevR}
        </button>

        <p class="hintline" style="margin:16px 0 0">
          ${PRESETS[preset].acts.length} day blocks to start — add sequences inside each one.</p>
        ${preset === 'weekly' ? '<button class="btn-ghost" data-a="daystories" style="width:100%;margin:12px 0 0">Pick a story for each day instead</button>' : ''}

        <div class="sheetcta" style="margin-top:18px">
          <button class="btn-primary" data-a="create">Create the vlog</button>
        </div>
      </div>`;
    }

    let spineTimer = null;

    el.addEventListener('input', e => {
      const f = e.target.dataset.spine;
      if(!f) return;
      v[f] = e.target.value;
      clearTimeout(spineTimer);
      spineTimer = setTimeout(() => save(), 400);
    });

    el.addEventListener('change', e => {
      if(e.target.id === 'ep-len'){ length = e.target.value; }
    });

    /* the week template, edited where a week is planned */
    function templateSheet(){
      const lines = (quarter.template || []).map(t =>
        `${t.title} | ${t.setup} | ${t.note || ''}`).join('\n');

      App.sheet(`
        <h2 style="margin:0 0 3px">How a week starts</h2>
        <p class="hintline" style="margin:0 0 14px">One segment per line:
          <b>title | setup | note</b>. Setups: ${Quarters.SETUPS.map(s => s.k).join(', ')}.</p>
        <textarea id="tp-x" class="pgtext" rows="8">${esc(lines)}</textarea>
        <div class="sheetcta">
          <button class="btn-primary" data-save>Save</button>
          <button class="btn-ghost" data-cancel>Cancel</button>
        </div>`, sheet => {
        sheet.addEventListener('click', async e => {
          if(e.target.closest('[data-cancel]')) return App.closeSheet();
          if(!e.target.closest('[data-save]')) return;

          const template = sheet.querySelector('#tp-x').value.split('\n')
            .map(line => line.split('|').map(x => x.trim()))
            .filter(p => p[0])
            .map(p => ({ title:p[0],
                         setup: Quarters.SETUPS.some(s => s.k === p[1]) ? p[1] : 'talking',
                         note: p[2] || '' }));
          await Quarters.save({ ...quarter, template });
          quarter = await Quarters.get(quarter.id);
          App.closeSheet();
          await load(); render();
        });
      });
    }

    el.addEventListener('click', async e => {
      const set = e.target.closest('[data-set]');
      if(set){
        if(set.dataset.set === 'format'){
          format = set.dataset.v; length = FORMATS[format].len;
          if(format === 'weekly') preset = 'weekly';
        } else preset = set.dataset.v;
        return render();
      }

      const a = e.target.closest('[data-a]');
      if(!a) return;

      if(a.dataset.a === 'daystories'){ Screens.pop(); return setTimeout(() => Screens.push('story-new', { onChange:params.onDone }), 280); }
      if(a.dataset.a === 'week'){
        const cur = await Data.currentWeek();
        App.sheet(`<h2>Which week</h2>
          <p style="margin:0 0 16px;color:var(--muted);font-size:14.5px;line-height:1.55">
            One vlog per week, Sunday to Saturday. Its number is the week number.</p>
          <div class="field"><label for="wk">Week</label>
            <input id="wk" type="number" min="1" value="${week}"></div>
          <p id="wkprev" style="margin:0;color:var(--cream);font-size:14.5px"></p>
          <div class="sheetcta"><button class="btn-primary" data-save>Use this week</button>
            <button class="btn-ghost" data-cancel>Cancel</button></div>`, sheetEl => {
          const input = sheetEl.querySelector('#wk');
          const prev = sheetEl.querySelector('#wkprev');
          const refresh = async () => {
            const n = Math.max(1, +input.value || 1);
            const d = await Data.weekDates(n);
            const m = await Data.monthOfWeek(n);
            prev.innerHTML = `<b>Vlog ${n}</b> · ${d.label} · ${m.label}${n === cur ? ' · this week' : ''}`;
          };
          input.addEventListener('input', refresh); refresh();
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            if(!ev.target.closest('[data-save]')) return;
            week = Math.max(1, +input.value || 1);
            App.closeSheet(); render();
          });
        });
        return;
      }
      if(a.dataset.a === 'series'){
        App.sheet(`<h2>Series</h2><div class="group compact" style="margin:0">
          ${series.map(x => `<button class="row" data-s="${x.id}"><span class="lbl">${x.title}</span>${ICON.chevR}</button>`).join('')}
          <button class="row" data-s=""><span class="lbl">Not part of a series</span></button>
        </div><div class="sheetcta"><button class="btn-ghost" data-cancel style="flex:1">Cancel</button></div>`,
        sheetEl => {
          sheetEl.addEventListener('click', ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            const b = ev.target.closest('[data-s]');
            if(!b) return;
            seriesId = b.dataset.s || null; App.closeSheet(); render();
          });
        });
        return;
      }

      if(a.dataset.a === 'create'){
        const s = series.find(x => x.id === seriesId);
        const rec = {
          id: uid('v'),
          title: s ? `${s.title} — ${FORMATS[format].n.toLowerCase()}` : `${FORMATS[format].n} vlog`,
          format, length, seriesId, week,
          acts: preset === 'weekly' && window.WeekDefault && await WeekDefault.get() ? WeekDefault.acts(await WeekDefault.get(), uid) : PRESETS[preset].acts.map((a2,i) => ({
            id: uid('a'), title:a2.title, day:null, open:i === 0,
            /* the setup comes from the shape, so a seeded sequence already knows
               how it is filmed and can be batched before you touch it */
            beats: a2.beats.map(b => ({ id:uid('b'), title:b.title, purpose:b.purpose || '',
                                        setup:b.setup || 'talking', script:'', sourceId:null,
                                        shots:[], day:null, at:null, done:false, clipId:null }))
          })),
          createdAt: Date.now()
        };
        await Store.put('vlogs', rec);
        Screens.pop();
        setTimeout(() => {
          params.onDone && params.onDone();
          Screens.push('vlog', { id:rec.id, onChange:params.onDone });
        }, 280);
      }
    });

    render();
  }

  /* ---------- the outline ---------- */
  async function mountTimeline(el, params){
    let v, today = 1, clips = [], startDate = null, mode = 'plan', weekOffset = 0;
    let quarter = null;      /* the research this week draws on */
    /* v4: the order of the Plan's sections (yours, for every episode — synced)
       and your default week (weekdefault.js) */
    const PLAN_ORDER_KEY = 'vlog-plan-order';
    const PLAN_BLOCKS = ['quarter', 'challenge', 'stands', 'week', 'research', 'schedule', 'guide', 'film'];
    let planOrder = null, planDefault = null;
    let focusDay = null;     /* which day Shoot is showing */
    let weekSources = [];    /* and its own — this week's specifics */
    let monthGoal = null;    /* the rung between the quarter and this week */
    let milestones = [], weekMeta = {};
    let monthRec = null, monthFit = null, monthSuggest = null;   /* the challenge month */
    let epDates = null;       /* film Sunday–Saturday and the Thursday release, from the week */
    let beatsOpen = false;    /* the script beats stay as you left them between redraws */
    const dayLabel = n => {
      if(!startDate) return `Day ${n}`;
      const d = new Date(startDate);
      d.setDate(d.getDate() + (n - 1));
      return d.toLocaleDateString(undefined, { weekday:'short', month:'short', day:'numeric' });
    };
    const save = async () => { await Store.put('vlogs', v); params.onChange && params.onChange(); };

    /* what this line is citing, drawn from the quarter's reading */
    let qSources = [];
    function srcOptions(){
      if(!qSources.length) return '';
      return `<select id="bsrc" class="pgbar" style="margin:9px 0 0">
        <option value="">Not citing anything</option>
        ${qSources.map(x => `<option value="${x.id}" ${b.sourceId === x.id ? 'selected' : ''}
          >${(x.work || x.passage || '').slice(0, 50)}${x.author ? ' — ' + x.author : ''}</option>`).join('')}
      </select>`;
    }

    async function load(){
      v = migrate(await Store.get('vlogs', params.id));
      try { const o = await Store.get('settings', PLAN_ORDER_KEY); planOrder = Array.isArray(o) ? o : null; } catch(e){ planOrder = null; }
      planDefault = window.WeekDefault ? await WeekDefault.get() : null;
      today = await Data.currentDay();
      await dateWeekdays();
      clips = await Data.clips();
      startDate = (await Data.program()).start;
      milestones = v.week ? await Challenges.milestonesFor(v.week) : [];
      if(v.week){
        const d = await Data.weekDates(v.week);
        const m = await Data.monthOfWeek(v.week);
        /* the quarter that month belongs to — what all twelve weeks draw on */
        try { quarter = await Quarters.forMonth(m.key); } catch(e){ quarter = null; }
        try {
          const rec = await Store.get('settings', 'month-theme:' + m.key);
          monthGoal = (rec && rec.goal) ? { label:m.label, goal:rec.goal } : null;
        } catch(e){ monthGoal = null; }
        weekMeta = { label:d.label, month:m.label, current:v.week === (await Data.currentWeek()) };
      } else weekMeta = {};

      /* the challenge month it is tagged to — or, if none, the one whose weeks
         contain it, offered as a suggestion */
      monthRec = null; monthFit = null; monthSuggest = null; epDates = null;
      if(window.Months){
        try { epDates = await Months.datesOf(v); } catch(e){ epDates = null; }
        try {
          monthRec = v.monthId ? await Months.get(v.monthId) : null;
          if(monthRec) monthFit = await Months.fitFor(v, monthRec);
          else if(Months.hasWeek(v)){
            const d = await Months.datesOf(v);
            monthSuggest = d ? await Months.forDate(d.filmStart) : null;
          }
        } catch(e){ monthRec = null; }
      }

      /* and this week's own reading, which is the part that changes weekly */
      try { weekSources = await Quarters.sourcesForVlog(v.id); } catch(e){ weekSources = []; }
      try {
        const cites = await Quarters.citable(v.id, quarter ? quarter.id : null);
        citeIndex = [...cites.mine, ...cites.pool];
      } catch(e){ citeIndex = []; }
    }

    /* The Month field: which challenge month this episode belongs to. */
    function monthLineHTML(){
      if(!window.Months) return '';
      const esc2 = t => String(t == null ? '' : t).replace(/&/g,'&amp;').replace(/</g,'&lt;');
      if(monthRec) return `<div class="epmonth">
          <button class="epm-open" data-a="month-open">
            <span class="k">Month</span>
            <b>${esc2(monthRec.name) || 'Untitled month'}${v.isVerdict ? ' · verdict' : ''}</b>
            ${monthFit && !monthFit.inRange ? `<small class="warn">${window.Months.hasWeek(v)
                ? "This week is outside the month's weeks" : 'No week set — assign one to place it'}</small>`
              : monthRec.challenge ? `<small>${esc2(monthRec.challenge)}</small>` : ''}
          </button>
          <button class="btn-sm" data-a="month-tag">Change</button>
        </div>`;
      return `<div class="epmonth empty">
          <span class="epm-open"><span class="k">Month</span><b>Not in a challenge month</b>
            ${monthSuggest ? `<small>This week falls in ${esc2(monthSuggest.name)}</small>` : ''}</span>
          ${monthSuggest ? `<button class="btn-sm accent" data-a="month-suggest">Tag ${esc2(monthSuggest.name)}</button>` : ''}
          <button class="btn-sm" data-a="month-tag">${monthSuggest ? 'Other' : 'Tag a month'}</button>
        </div>`;
    }

    /* The episode's own plan for the challenge: what skill, what the week's
       challenge is and where the pass line sits, when it films and releases,
       the edit-order segments, the script beats, and how the week went. The
       month's verdict details show on its verdict episode. */
    function episodePanelHTML(){
      if(!window.Months) return '';
      const x = Months.withExtras(v);
      const e2 = t => String(t == null ? '' : t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
      const full = { weekday:'short', month:'short', day:'numeric' };
      const segs = x.segments;
      const done = segs.filter(g => g.status === 'done').length;
      const shot = segs.filter(g => g.status === 'shot').length;
      const SEG = { todo:'To do', shot:'Shot', done:'Done' };
      const beatsFilled = ['intro','history','wisdom','science','backToMe'].filter(k => (x.scriptBeats[k] || '').trim()).length;
      const BEATS = [['intro','Intro'],['history','History'],['wisdom','Wisdom'],['science','Science'],['backToMe','Back to me']];
      return `
      <div class="ep5">
        ${monthLineHTML()}

        <div class="ep5-grid">
          <label>Skill<input data-ep5="skill" value="${e2(x.skill)}" placeholder="Discipline" autocomplete="off"></label>
          <label>Weekly challenge<input data-ep5="weeklyChallenge" value="${e2(x.weeklyChallenge)}"
            placeholder="Wake at 5am every day" autocomplete="off"></label>
          <label>Pass line<input data-ep5="passLine" value="${e2(x.passLine)}"
            placeholder="6 of 7 days" autocomplete="off"></label>
        </div>

        <div class="ep5-dates">
          ${epDates ? `
            <div><small>Films</small><b>${Months.label(epDates.filmStart, full)} – ${Months.label(epDates.filmEnd, full)}</b></div>
            <div><small>Releases${x.releaseDate ? ' · set by hand' : ''}</small>
              <b><input type="date" data-ep5date value="${epDates.releaseDate}"></b>
              ${x.releaseDate ? `<button class="ep5-link" data-ep5reset>Back to Thursday</button>` : ''}</div>`
          : `<div style="grid-column:1/-1"><small>Dates</small><b style="color:var(--dim)">Assign a week to get film and release dates</b></div>`}
        </div>

        <!-- v4: habit days and the stat card left here — the habit dot grid (Today → Year in dots) counts them now -->

        <div class="ep5-h"><span>Result</span><i></i></div>
        <div class="mo-seg" role="group" aria-label="Vlog result" style="margin:0">
          <button data-ep5res="W" class="W" aria-pressed="${x.result === 'W'}">WON</button>
          <button data-ep5res="" aria-pressed="${!x.result}">PENDING</button>
          <button data-ep5res="L" class="L" aria-pressed="${x.result === 'L'}">LOST</button>
        </div>

        ${x.isVerdict && monthRec ? `<div class="ep5-verdict">
          <span class="k">Verdict · ${e2(monthRec.name)}</span>
          <b>${e2(monthRec.challenge) || 'No challenge set on the month'}</b>
          <span class="mo-res${monthRec.result ? ' ' + monthRec.result : ''}" style="align-self:flex-start">${
            monthRec.result === 'W' ? 'Won' : monthRec.result === 'L' ? 'Lost' : 'Pending'}</span>
          <small><b>Reward:</b> ${e2(monthRec.reward) || '—'}</small>
          <small><b>Penalty options:</b> ${(monthRec.penaltyOptions || []).length
            ? (monthRec.penaltyOptions || []).map(e2).join(' · ') : '—'}</small>
          <button class="ep5-link" data-a="month-open">Open ${e2(monthRec.name)} →</button>
        </div>` : ''}

        <!-- v4: the fixed edit-order segments left: the sequences under What to film are the plan now (v.segments is kept) -->

        <details class="ep5-beats"${beatsOpen ? ' open' : ''}>
          <summary>Script beats<em>${beatsFilled}/5 written</em></summary>
          ${BEATS.map(([k, lb]) => `<label>${lb}
            <textarea data-ep5beat="${k}" rows="3">${e2(x.scriptBeats[k])}</textarea></label>`).join('')}
        </details>
      </div>`;
    }

    /* Tag this episode to a month, or clear it. The change goes into the open
       record and through its own save, so nothing else on the page is lost. */
    async function setMonth(m){
      if(!m){
        v.monthId = null; v.isVerdict = false;
        await save(); await load(); return render();
      }
      const fit = await Months.fitFor(v, m);
      if(fit.holder){
        return U.toast(`Week ${fit.slot.index} of ${m.name} already has "${fit.holder.title}"`);
      }
      if(!fit.inRange && !confirm(Months.hasWeek(v)
          ? `Project week ${v.week} is outside ${m.name}'s weeks. Tag it anyway?`
          : `This vlog has no week set, so it won't sit in one of ${m.name}'s weeks yet. Tag it anyway?`)) return;
      v.monthId = m.id;
      v.isVerdict = !!fit.last;
      if(!Array.isArray(v.segments) || !v.segments.length) v.segments = Months.defaultSegments();
      await save(); await load(); render();
      U.toast(`Tagged to ${m.name}`);
    }
    async function pickMonth(){
      const list = await Months.all();
      App.sheet(`<h2>Month</h2>
        ${list.length ? `<div class="group compact" style="margin:0">
          ${list.map(m => `<button class="row" data-m="${m.id}"><span class="lbl">${
            String(m.name || 'Untitled month').replace(/</g,'&lt;')}<small style="display:block;color:var(--muted);font-size:12px">${
            Months.label(m.startDate)} – ${Months.label(m.endDate)}</small></span>${
            v.monthId === m.id ? '<span style="color:var(--orange)">✓</span>' : ICON.chevR}</button>`).join('')}
          ${v.monthId ? `<button class="row" data-m=""><span class="lbl">Not in a month</span></button>` : ''}
        </div>` : `<div class="empty"><b>No months yet</b>Make one under Calendar → Months.</div>`}
        <div class="sheetcta"><button class="btn-ghost" data-cancel style="flex:1">Cancel</button></div>`,
      sheetEl => {
        sheetEl.addEventListener('click', async ev => {
          if(ev.target.closest('[data-cancel]')) return App.closeSheet();
          const b = ev.target.closest('[data-m]');
          if(!b) return;
          App.closeSheet();
          await setMonth(b.dataset.m ? list.find(x => x.id === b.dataset.m) : null);
        });
      });
    }

    function beatHTML(act, b, i){
      const clip = clips.find(c => c.id === b.clipId);
      const shotsDone = (b.shots || []).filter(s => s.done).length;
      return `
      <!-- The whole card opens the beat. The chevron used to be the only way in,
           which made a beat read as a label rather than something you work on. -->
      <article class="beat open${b.done ? ' done' : ''}" data-beat="${b.id}" data-act="${act.id}">
        <span class="bgo" aria-hidden="true">${ICON.chevR}</span>
        <div class="bh"><span class="num">${i+1}</span><h3>${b.title}${
          b.fn && Story.fn(b.fn)
            ? `<span class="fntag" style="--fc:${Story.fn(b.fn).c}">${Story.fn(b.fn).n}</span>`
            : ''}</h3></div>
        ${b.purpose ? `<p class="purpose">${b.purpose}</p>` : ''}
        ${(b.shots || []).length ? `
          <!-- A sequence with eight shots used to push every other sequence off
               the screen. Folded away by default, open once you are shooting it. -->
          <details class="seqshots"${shotsDone && shotsDone < b.shots.length ? ' open' : ''}>
            <summary>
              <span class="sq-n">${shotsDone}/${b.shots.length} shots</span>
              <span class="sq-go">${ICON.chevR}</span>
            </summary>
            <div class="sq-list">
              ${b.shots.map(s => `<div class="shotline${s.done ? ' done' : ''}" data-shot="${b.id}:${s.id}">
                <span class="bx">${ICON.check}</span>
                ${ShotList.thumbHTML(s)}
                <span class="tx">${s.text}</span>
                ${s.framing ? `<span class="tag">${s.framing}</span>` : ''}
                ${s.movement ? `<span class="tag">${s.movement}</span>` : ''}
              </div>`).join('')}
            </div>
          </details>` : ''}
        <div class="bm">
          <button class="timechip${b.day != null ? '' : ' none'}" data-sched="${b.id}">
            ${ICON.clock}${b.day != null ? `${dayLabel(b.day)}${b.at ? ' · ' + fmtTime(b.at) : ''}` : 'schedule'}</button>
          ${(b.shots || []).length ? `<span class="tg count">${shotsDone}/${b.shots.length} shots</span>` : ''}
          ${b.taskId ? `<span class="tg" style="color:var(--orange);border-color:rgba(251,105,0,.4)">on your day</span>` : ''}
          ${(() => {
            /* where its clip has got to — the beat and the clip are one thing,
               so the beat should say what the clip says */
            if(!b.clipId) return '';
            const c = clips.find(x => x.id === b.clipId);
            if(!c) return '';
            const st = Lifecycle.stage(c.stage || 'idea');
            return `<span class="tg" style="color:${st.c};border-color:${st.c}66">${st.label}</span>`;
          })()}
          ${clip ? `<span class="cliplink">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 10.5L21.5 7.5v9l-6-3z"/></svg>
            ${clip.state}</span>` : ''}
          <span class="bbtns">
            <button class="mini" data-move="up:${act.id}:${b.id}" ${i===0?'disabled':''} aria-label="Move up">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></button>
            <button class="mini" data-move="down:${act.id}:${b.id}" ${i===act.beats.length-1?'disabled':''} aria-label="Move down">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
            <button class="mini tick" data-done="${b.id}" aria-label="Mark done">${ICON.check}</button>
          </span>
        </div>
      </article>`;
    }

    /* v4: every view here shows shot frames — fill them once it's drawn */
    function render(){
      const r = render0();
      Promise.resolve(r).then(() => { if(window.ShotList) ShotList.fillPics(el); });
      return r;
    }
    function render0(){
      if(!v){ Screens.pop(); return; }
      if(mode === 'plan'){ const r = renderPlan(); planArrange(); if(window.GuideLight) GuideLight.fill(el, GuideLight.list(v)); mountSchedule(); return r; }
      if(mode === 'week') return renderWeek();
      if(mode === 'outline' && window.EditLine) return renderEdit();
      const prevView = el.querySelector('.view');
      const keepTop = prevView ? prevView.scrollTop : 0;
      setTimeout(() => {
        const nv = el.querySelector('.view');
        if(nv && keepTop) nv.scrollTop = keepTop;
      }, 0);
      const beats = everyBeat(v);
      const done = beats.filter(x => x.beat.done).length;
      const shots = beats.reduce((n,x) => n + (x.beat.shots || []).length, 0);
      const shotsDone = beats.reduce((n,x) => n + (x.beat.shots || []).filter(s => s.done).length, 0);

      el.innerHTML = Screens.bar({ kicker:v.week ? `Vlog ${v.week}` : 'Vlog builder', title:v.title,
        actions:`<button class="btn-sm" data-plan-claude='${esc(JSON.stringify({ kind:'vlog', extend:{ kind:'vlog', id:v.id }, week:v.week, title:v.title || '',
            idea:[v.title, v.weeklyChallenge ? 'This week\'s challenge: ' + v.weeklyChallenge : '', v.skill ? 'Skill: ' + v.skill : ''].filter(Boolean).join('\n') }))}'
            title="Plan this episode's days, sequences and shots with Claude">✦ Plan</button>
        <button class="btn-sm" data-a="storyboard" title="The whole episode on one page: a cover per scene, and the shots inside">Storyboard</button>
        <span class="modetog">
          <button data-a="mode-plan" aria-pressed="${mode==='plan'}">Plan</button>
          <button data-a="mode-week" aria-pressed="false" title="Shoot mode through today's sequences, one after another">▶ Shoot today</button>
          <button data-a="mode-outline" aria-pressed="${mode==='outline'}">Edit</button>
        </span>` }) + `
      <div class="view">
        ${v.week ? `<div class="epband">
          <span class="epno"><small>Ep</small><b>${v.week}</b></span>
          <span class="t"><b>${weekMeta.label || ''}</b>
            <small>Week ${v.week}${weekMeta.month ? ' · ' + weekMeta.month : ''}${
              weekMeta.current ? ' · this week' : ''}</small></span>
          <button class="btn-sm" data-a="setweek">Change</button>
        </div>` : `<div class="metaline"><button class="btn-sm" data-a="setweek">Assign a week</button></div>`}

        ${episodePanelHTML()}

        ${cutListHTML()}

        ${standsHTML()}

        ${(() => {
          /* the spine: does this week have a story, or just footage */
          const st = Story.check(v);
          const arc = Story.arc(v);
          return `
          <div class="sp-card">
            <div class="sp-head"><b>${st.score}%</b><span>Story<br>ready</span></div>
            <div class="sp-bar"><i style="width:${st.score}%"></i></div>

            ${arc.length ? `
              <div class="shapechart">
                ${arc.map(p => `<span class="b" title="${p.title}"
                  style="height:${Math.round(p.level * 100)}%;--ac:${
                    p.fn && Story.fn(p.fn) ? Story.fn(p.fn).c : '#3A352E'}"></span>`).join('')}
              </div>
              <div class="shapechart-l"><span>Open</span><span>The shape of the week</span><span>Close</span></div>`
            : ''}

            <div class="sp-line">
              <label for="sp-premise">Through-line</label>
              <textarea id="sp-premise" data-spine="premise"
                placeholder="One sentence. What is this week actually about — not what happened, what it means.">${v.premise || ''}</textarea>
            </div>
            <div class="sp-line">
              <label for="sp-audience">Who it is for</label>
              <textarea id="sp-audience" data-spine="audience"
                placeholder="Who is watching this, and what are they hoping to get out of it?">${v.audience || ''}</textarea>
            </div>
            <div class="sp-line">
              <label for="sp-question">The question</label>
              <textarea id="sp-question" data-spine="question"
                placeholder="What does the viewer want answered by the end?">${v.question || ''}</textarea>
            </div>

            ${st.gaps.length ? st.gaps.slice(0, 5).map(g =>
              `<div class="sp-gap w${g.w}"><i></i>${g.t}</div>`).join('')
            : `<p style="margin:6px 0 0;font-size:14px;color:var(--green)">It has a spine. Go shoot it.</p>`}

            <button class="btn-ghost" data-a="shape" style="width:100%;margin-top:12px">
              ${(v.acts || []).length > 1 ? 'Restructure the week' : 'Give it a shape'}</button>
            <button class="btn-primary" data-a="tasks" style="width:100%;margin-top:10px">
              Add to my tasks</button>
          </div>`;
        })()}

        ${milestones.length ? `<div class="block" style="padding:14px">
          <h4 style="margin:0 0 10px">This week's milestones</h4>
          ${milestones.map(m => `<div class="ms${m.done ? ' done' : ''}" data-ms="${m.challenge.id}:${m.id}">
            <span class="bx">${ICON.check}</span>
            <span class="tx">${m.title}<br><span style="font-size:12px;color:var(--dim)">${m.challenge.title}</span></span>
          </div>`).join('')}
          <p style="margin:11px 0 0;font-size:13px;color:var(--dim);line-height:1.5">
            What this vlog is about. Build the acts around these.</p>
        </div>` : ''}

        <div class="block" style="padding:14px">
          <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap">
            <span class="tg">${FORMATS[v.format] ? FORMATS[v.format].n : v.format}</span>
            <span class="tg count">${LEN_LABEL[v.length] || v.length}</span>
            <span class="tg count">${done}/${beats.length} beats</span>
            <span class="tg count">${shotsDone}/${shots} shots</span>
          </div>
          <div class="track" style="margin-top:12px">
            <i class="ok" style="width:${beats.length ? Math.round(done / beats.length * 100) : 0}%"></i></div>
        </div>

        ${v.acts.map((act, ai) => `
          <section class="act${act.open ? ' open' : ''}" data-actid="${act.id}">
            <button class="act-h" data-toggle="${act.id}">
              <svg class="cv" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
              <span class="t"><b>${act.title}</b>
                <small>${act.beats.length} beat${act.beats.length===1?'':'s'}${act.day != null ? ` · ${dayLabel(act.day)}` : ''}</small></span>
              <span class="tg count">${act.beats.filter(b => b.done).length}/${act.beats.length}</span>
            </button>
            ${act.open ? `
              <div class="act-body">
                <div class="tl">${act.beats.map((b,i) => beatHTML(act, b, i)).join('')}</div>
                <button class="addbeat" data-addbeat="${act.id}">+ Add a beat</button>
              </div>
              <div class="act-tools">
                <button data-actday="${act.id}">${act.day != null ? dayLabel(act.day) : 'Set date'}</button>
                <button data-actname="${act.id}">Rename</button>
                <button data-actmove="up:${act.id}" ${ai===0?'disabled':''}>↑</button>
                <button data-actmove="down:${act.id}" ${ai===v.acts.length-1?'disabled':''}>↓</button>
                <button data-actdel="${act.id}" style="color:var(--red)">Delete</button>
              </div>` : ''}
          </section>`).join('')}

        <button class="addbeat" data-a="addact">+ Add an act</button>
        <p class="note">Setting a day on an act schedules every beat in it. Beats with a day appear on Today.</p>
        <button class="btn-ghost" data-a="delete" style="width:100%;margin-top:14px;color:var(--red);border-color:rgba(226,86,74,.4)">Delete vlog</button>
      </div>`;
    }

    /* ---- week view: the story laid out across seven days ---- */
    /* v4: a block named for a weekday ("Sunday") is that day of the episode's
       week, and its sequences are filmed on it — set once, so the Shoot strip
       and Today see them. Shoot's "Which day?" used to move a sequence between
       blocks that had no date, and nothing visible happened. */
    async function dateWeekdays(){
      if(!v || v.week == null || v.week === '') return;
      const NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      let from = null, changed = false;
      try { from = new Date(await Data.weekStartOf(+v.week)); } catch(e){ return; }
      for(const a of v.acts || []){
        const k = NAMES.indexOf(String(a.title || '').trim().toLowerCase());
        if(k < 0) continue;
        if(a.day == null){ const d = new Date(from); d.setDate(d.getDate() + k); a.day = await Data.dateToDay(d.getTime()); changed = true; }
        (a.beats || []).forEach(b => { if(b.day == null){ b.day = a.day; changed = true; } });
      }
      if(changed){ await Store.put('vlogs', v); if(window.Data && Data.invalidate) Data.invalidate(); }
    }

    function weekDays(){
      /* anchor on the first scheduled beat's week, or the current one */
      const days = everyBeat(v).map(x => x.beat.day).filter(Boolean);
      const anchorDay = days.length ? Math.min(...days) : today;
      const anchor = new Date(startDate);
      anchor.setDate(anchor.getDate() + (anchorDay - 1) + weekOffset * 7);
      anchor.setHours(0,0,0,0);
      /* Sunday first — a vlog week runs Sunday to Saturday, and the strip has to
         agree with the day blocks in Plan or the two read as different weeks. */
      const sunday = new Date(anchor);
      sunday.setDate(anchor.getDate() - anchor.getDay());
      return Array.from({ length:7 }, (_,i) => {
        const d = new Date(sunday);
        d.setDate(sunday.getDate() + i);
        const n = Math.round((d - new Date(startDate).setHours(0,0,0,0)) / 86400000) + 1;
        return { date:d, day:n };
      });
    }

    function beatCard(act, b){
      /* Dragging works but is miserable with a dozen sequences on a phone, so the
         card is also a button: tap it, pick the day. */
      return `<div class="wbeat${b.done ? ' done' : ''}" data-item="beat:${b.id}" data-vlog="${v.id}">
        <span class="grip" aria-label="Drag">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 9h14M5 15h14"/></svg></span>
        <span class="act">${act.title.slice(0,10)}</span>
        <span class="nm">${b.title}${b.at ? `<span>${fmtTime(b.at)}</span>` : ''}</span>
        <button class="wmove" data-moveto="${b.id}" aria-label="Move to another day">
          ${ICON.chevR}</button>
      </div>`;
    }

    /* ---- Plan: the first pass ----

       Monday-you answers three questions and lists what to film. No acts, no
       story shape — you cannot know the turn before you have lived the week,
       and being asked to invent one is what made this overwhelming. */
    /* The same shape as the quarter's, saved against this week instead. A week
       about calorie tracking and a week about form cite different things, and
       keeping both in the quarter means digging for this week's every time. */
    function sourceSheet(rec){
      const r = { kind:'article', author:'', work:'', year:'', url:'', passage:'',
                  tags:[], ...(rec || {}) };
      const isNew = !r.id;

      App.sheet(`
        <h2 style="margin:0 0 3px">${isNew ? 'A source for this week' : 'Source'}</h2>
        <p class="hintline" style="margin:0 0 14px">Belongs to this vlog. The quarter's
          reading stays where it is.</p>

        <h3 class="pgh" style="margin-top:0">What kind?</h3>
        <select id="ws-k" class="pgbar">
          ${Quarters.KINDS.map(k => `<option value="${k.k}" ${r.kind === k.k ? 'selected' : ''}
            >${k.label}</option>`).join('')}
        </select>

        <h3 class="pgh">Title of the work</h3>
        <input id="ws-w" class="pgname" type="text" value="${(r.work || '').replace(/"/g,'&quot;')}"
          placeholder="Why calorie counting fails" autocomplete="off">

        <div style="display:flex;gap:10px">
          <span style="flex:2"><h3 class="pgh">Author</h3>
            <input id="ws-a" class="pgbar" type="text" value="${(r.author || '').replace(/"/g,'&quot;')}"></span>
          <span style="flex:1"><h3 class="pgh">Year</h3>
            <input id="ws-y" class="pgbar" type="text" value="${(r.year || '').replace(/"/g,'&quot;')}"></span>
        </div>

        <h3 class="pgh">The passage</h3>
        <textarea id="ws-p" class="pgtext" rows="4"
          placeholder="The bit you would actually quote — you will be saying it on camera."
          >${r.passage || ''}</textarea>

        <h3 class="pgh">Link</h3>
        <input id="ws-u" class="pgbar" type="url" value="${(r.url || '').replace(/"/g,'&quot;')}"
          placeholder="https://">

        <div class="sheetcta">
          <button class="btn-primary" data-save>Save</button>
          <button class="btn-ghost" data-cancel>Cancel</button>
        </div>
        ${isNew ? '' : `<button class="btn-ghost" data-del
          style="width:100%;margin:12px 0 0;color:var(--red);border-color:rgba(226,86,74,.45)">
          Remove this source</button>`}`, sheet => {

        sheet.addEventListener('click', async e => {
          if(e.target.closest('[data-cancel]')) return App.closeSheet();

          if(e.target.closest('[data-del]')){
            await Quarters.removeSource(r.id);
            App.closeSheet();
            await load(); render();
            return U.toast('Removed');
          }
          if(!e.target.closest('[data-save]')) return;

          await Quarters.saveSource({
            ...r,
            vlogId: v.id,
            quarterId: quarter ? quarter.id : null,
            kind: sheet.querySelector('#ws-k').value,
            work: sheet.querySelector('#ws-w').value.trim(),
            author: sheet.querySelector('#ws-a').value.trim(),
            year: sheet.querySelector('#ws-y').value.trim(),
            passage: sheet.querySelector('#ws-p').value.trim(),
            url: sheet.querySelector('#ws-u').value.trim()
          });
          App.closeSheet();
          await load(); render();
        });
      });
    }

    /* Pick the day from a list rather than dragging. */
    function moveSheet(found){
      const { act:from, beat:b } = found;

      App.sheet(`
        <h2 style="margin:0 0 3px">${b.title}</h2>
        <p class="hintline" style="margin:0 0 14px">Which day are you filming this?</p>
        <div class="group compact" style="margin:0 0 14px;max-height:48vh;overflow-y:auto">
          ${v.acts.map(a => `
            <button class="row" data-to="${a.id}">
              <span class="lbl">${a.title}
                <small>${(a.beats || []).length} sequence${
                  (a.beats || []).length === 1 ? '' : 's'}${
                  a.id === from.id ? ' · where it is now' : ''}</small></span>
              ${a.id === from.id ? '<span class="tg">here</span>' : ICON.chevR}
            </button>`).join('')}
        </div>
        <div class="sheetcta">
          <button class="btn-ghost" data-cancel>Cancel</button>
        </div>`, sheet => {
        sheet.addEventListener('click', async e => {
          if(e.target.closest('[data-cancel]')) return App.closeSheet();
          const to = e.target.closest('[data-to]');
          if(!to) return;

          const target = v.acts.find(a => a.id === to.dataset.to);
          if(!target) return App.closeSheet();
          /* the block it's already in: give it the block's date (that's why it was asked) */
          if(target.id === from.id){
            if(target.day != null && b.day !== target.day){ b.day = target.day; await save(); App.closeSheet(); U.toast(`On ${dayLabel(target.day)}`); return render(); }
            if(target.day == null){ App.closeSheet(); return U.toast(`${target.title} has no date yet — set it on the Plan tab (or give the episode a week)`); }
            return App.closeSheet();
          }

          from.beats = from.beats.filter(x => x.id !== b.id);
          b.day = target.day ?? b.day ?? null;      /* the block's date, if it has one */
          target.beats.push(b);

          await save();
          App.closeSheet();
          U.toast(target.day != null ? `Moved to ${target.title} · ${dayLabel(target.day)}` : `Moved to ${target.title} — it has no date yet`);
          render();
        });
      });
    }

    /* The cut list: everything you shot, in order, with the line you said and
       what it cites. This is what Edit is for — you are at the computer with the
       footage open, and this is the sheet beside the timeline. */
    /* this week's reading and the quarter's, by id — what a sequence cites */
    let citeIndex = [];
    const qSourceById = id => citeIndex.find(x => x.id === id) || null;

    function cutListHTML(){
      const all = everyBeat(v);
      const shot = all.filter(x => x.beat.done || (x.beat.shots || []).some(s2 => s2.done));
      if(!all.length) return '';

      const byDay = {};
      shot.forEach(x => {
        const k = x.beat.day || 0;
        (byDay[k] = byDay[k] || []).push(x);
      });
      const order = Object.keys(byDay).map(Number).sort((a, b) => a - b);

      return `
        <details class="cutlist"${shot.length ? ' open' : ''}>
          <summary>
            <b>What you have</b>
            <span>${shot.length} of ${all.length} captured</span>
            ${ICON.chevR}
          </summary>
          <div class="cl-body">
            ${shot.length ? order.map(d => `
              <p class="cl-day">${d ? dayLabel(d) : 'No day'}</p>
              ${byDay[d].map(x => {
                const b = x.beat;
                const src = b.sourceId ? qSourceById(b.sourceId) : null;
                const got = (b.shots || []).filter(s2 => s2.done);
                return `
                  <div class="cl-seq">
                    <b>${b.title}</b>
                    ${b.script ? `<p class="cl-line">${b.script}</p>` : ''}
                    ${src ? `<p class="cl-cite">${Quarters.cite(src).replace(/\*/g, '')}${
                      src.url ? ` · ${src.url}` : ''}</p>` : ''}
                    ${got.length ? `<p class="cl-shots">${
                      got.map(s2 => s2.text).join(' · ')}</p>` : ''}
                  </div>`;
              }).join('')}`).join('')
            : `<p class="hintline" style="margin:0">Nothing captured yet. This fills up as you
                tick shots off in Shoot.</p>`}
          </div>
        </details>`;
    }

    /* Where the week stands — drawn in Plan and in Edit, because the question
       "have these reached my task list?" is the same one in both. */
    function standsHTML(){
      /* Where the week stands. Planning a vlog is three passes and nothing
             said so, which is why a beat with a date but no task felt broken:
             write the beats, hang them on days, then send them to your days. */
          const all = everyBeat(v);
          const dated = all.filter(x => x.beat.day);
          const sent = dated.filter(x => x.beat.taskId);

          const step = (n, title, done, note, cta) => `
            <div class="wf-step${done ? ' done' : ''}">
              <span class="wf-n">${done ? '&#10003;' : n}</span>
              <span class="wf-t"><b>${title}</b><small>${note}</small></span>
              ${cta || ''}
            </div>`;

          return `
          <div class="wf">
            <p class="wf-h">Where this week stands</p>
            ${step(1, 'Shape the week', all.length > 0,
              all.length ? `${all.length} beat${all.length === 1 ? '' : 's'} written`
                         : 'No beats yet — write the moves first, dates come later',
              all.length ? '' : '<button class="btn-sm accent" data-a="shape">Use a shape</button>')}

            ${step(2, 'Give each one a day', all.length > 0 && dated.length === all.length,
              !all.length ? 'Nothing to schedule yet'
                : dated.length === all.length ? 'Every beat has a date'
                : `${dated.length} of ${all.length} dated — tap a beat to set its day`,
              '')}

            ${step(3, 'Add them to my tasks', dated.length > 0 && sent.length === dated.length,
              !dated.length ? 'Nothing dated yet'
                : sent.length === dated.length ? 'All of them are on your days'
                : `${sent.length} of ${dated.length} sent — until you do this, nothing shows on Today`,
              dated.length && sent.length < dated.length
                ? '<button class="btn-sm accent" data-a="tasks">Add to my tasks</button>' : '')}
          </div>`;
    }

    /* v4: Shoot today — shoot mode through a day's sequences, one after
       another (the old Shoot tab repeated the day screen). Today's, or ask
       which day when today has none in this episode. In plan order, a set
       time first; a sequence on your task list is shot on its task. */
    async function shootToday(){
      const all = everyBeat(v).filter(x => x.beat.day != null && (x.beat.shots || []).some(s2 => s2 && (s2.text || s2.item || s2.clip)));
      const days = [...new Set(all.map(x => x.beat.day))].sort((a, b) => a - b);
      if(!days.length) return U.toast('No sequence has a day and shots yet — plan them on the Plan tab');
      const run = async day => {
        const seqs = all.filter(x => x.beat.day === day);
        const left = seqs.filter(x => (x.beat.shots || []).some(s2 => s2 && !s2.done));
        const list = (left.length ? left : seqs).map((x, k) => ({ x, k })).sort((a, b) => String(a.x.beat.at || '99:99').localeCompare(String(b.x.beat.at || '99:99')) || a.k - b.k).map(y => y.x);
        const queue = [];
        for(const x of list){
          const tk = x.beat.taskId ? await Store.get('tasks', x.beat.taskId).catch(() => null) : null;
          queue.push({ ...(tk ? { id:tk.id } : {}), vlogId:v.id, beatId:x.beat.id, title:x.beat.title || 'Sequence' });
        }
        const q0 = queue[0];
        Screens.push('shoot-run', { ...(q0.id ? { id:q0.id } : { host:ShotList.hostBeat(v.id, q0.beatId) }), queue, qi:0, onChange: async () => { await load(); render(); } });
      };
      if(days.includes(today)) return run(today);
      App.sheet(`<h2 style="margin:0 0 4px">Nothing to film today in this episode</h2>
        <p class="hintline" style="margin:0 0 12px">Shoot which day?</p>
        <div class="group compact" style="margin:0 0 12px">${days.map(d => { const n = all.filter(x => x.beat.day === d).length;
          return `<button class="row" data-shootday="${d}"><span class="lbl">${dayLabel(d)}<small>${n} sequence${n === 1 ? '' : 's'}</small></span>${ICON.chevR}</button>`; }).join('')}</div>
        <div class="sheetcta"><button class="btn-ghost" data-no>Cancel</button></div>`, sh => {
        sh.addEventListener('click', e => {
          if(e.target.closest('[data-no]')) return App.closeSheet();
          const b = e.target.closest('[data-shootday]');
          if(b){ App.closeSheet(); run(+b.dataset.shootday); }
        });
      });
    }

    /* v4: Edit — the whole episode in one line (editline.js) */
    function renderEdit(){
      el.innerHTML = Screens.bar({ kicker:v.week ? `Vlog ${v.week}` : 'Vlog builder', title:v.title,
        actions:`<button class="btn-sm" data-a="storyboard" title="The whole episode on one page: a cover per scene, and the shots inside">Storyboard</button>
        <span class="modetog">
          <button data-a="mode-plan" aria-pressed="false">Plan</button>
          <button data-a="mode-week" aria-pressed="false" title="Shoot mode through today's sequences, one after another">▶ Shoot today</button>
          <button data-a="mode-outline" aria-pressed="true">Edit</button>
        </span>` }) + `<div class="view">
          ${window.EditSteps ? fold('editsteps', 'Edit walkthrough', EditSteps.stageLine(EditSteps.stage(v)) || 'Import, organize, rough cut … post', '<div id="esHost"></div>') : ''}
          <div id="elHost"></div></div>`;
      /* the walkthrough opens until you've shut it once */
      try { if(localStorage.getItem('cs4-ep-fold-editsteps') == null){ const d = el.querySelector('details[data-epfold="editsteps"]'); if(d) d.open = true; } } catch(e){}
      if(window.EditSteps) EditSteps.mount(el.querySelector('#esHost'), { kind:'vlog',
        get: async () => migrate(await Store.get('vlogs', v.id)),
        put: async rec => { const cur = await Store.get('vlogs', v.id); cur.editSteps = rec.editSteps; await Store.put('vlogs', cur); v.editSteps = rec.editSteps; params.onChange && params.onChange(); },
        onChange: rec => { const sm = el.querySelector('details[data-epfold="editsteps"] > summary .s'); if(sm) sm.textContent = EditSteps.stageLine(EditSteps.stage(rec)); } });
      EditLine.mount(el.querySelector('#elHost'), { vlogId:v.id,
        openBeat: id => Screens.push('vlog-beat', { vlogId:v.id, beatId:id, onChange:async () => { await load(); render(); } }),
        onChange: async () => { v = migrate(await Store.get('vlogs', v.id)); } });
    }

    /* v4: a section of the plan folded to one line until it's wanted
       (open or shut is remembered on this device) */
    function fold(k, title, sub, body, blk){
      let open = false;
      try { open = localStorage.getItem('cs4-ep-fold-' + k) === '1'; } catch(e){}
      return `<details class="epfold" data-epfold="${k}"${open ? ' open' : ''}>
        <summary><span class="t">${title}</span><span class="s">${esc(sub || '')}</span>${blk ? '<span class="epgrip" title="Drag to move this section — your order is kept for every episode" aria-label="Move this section">⠿</span>' : ''}
          <svg class="cv" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></summary>
        <div class="epfold-b">${body}</div></details>`;
    }

    function renderPlan(){
      const segs = everyBeat(v);
      /* Grouped by the day block they sit in, not by setup. A day holds several
         sequences; grouping by setup scattered a day's sequences across the page
         and left no place to add another one to Monday. Batching by setup is
         what Shoot mode is for. */
      const byAct = v.acts.map(a => ({ act:a, items:a.beats.map(b => ({ act:a, beat:b })) }));

      el.innerHTML = Screens.bar({ kicker:v.week ? `Vlog ${v.week}` : 'Vlog builder', title:v.title,
        actions:`<button class="btn-sm" data-a="storyboard" title="The whole episode on one page: a cover per scene, and the shots inside">Storyboard</button>
        <span class="modetog">
          <button data-a="mode-plan" aria-pressed="true">Plan</button>
          <button data-a="mode-week" aria-pressed="false" title="Shoot mode through today's sequences, one after another">▶ Shoot today</button>
          <button data-a="mode-outline" aria-pressed="false">Edit</button>
        </span>` }) + `
      <div class="view">
        <!-- the quarter has no button in the nav, so this is how you reach it.
             It also shows the rung above this week: the challenge these weekly
             experiments are building toward. -->
        <div class="epblk" data-blk="quarter">
        ${quarter ? `<button class="qtline" data-a="openquarter">
          <span class="k">This quarter</span>
          <b>${quarter.name}</b>
          ${quarter.challenge ? `<small><b>Challenge:</b> ${quarter.challenge}</small>` : ''}
          ${monthGoal ? `<small><b>${monthGoal.label}:</b> ${monthGoal.goal}</small>` : ''}
          <span class="epgrip" title="Drag to move this section — your order is kept for every episode" aria-label="Move this section">⠿</span>${ICON.chevR}
        </button>` : `<button class="qtline empty" data-a="openquarter">
          <span class="k">No quarter yet</span>
          <b>Set one up</b>
          <small>The reading twelve weeks of experiments draw on.</small>
          <span class="epgrip" title="Drag to move this section — your order is kept for every episode" aria-label="Move this section">⠿</span>${ICON.chevR}
        </button>`}
        </div>

        <div class="epblk" data-blk="challenge">
        ${fold('challenge', 'The challenge', (() => { if(!window.Months) return ''; const x = Months.withExtras(v);
            return [x.skill, x.weeklyChallenge, x.result === 'W' ? 'Won' : x.result === 'L' ? 'Lost' : ''].filter(Boolean).join(' · ') || 'Skill, challenge, dates, result, script beats'; })(),
          episodePanelHTML(), true)}
        </div>

        <div class="epblk" data-blk="stands">
        ${fold('stands', 'Where this week stands', (() => { const all = everyBeat(v), dated = all.filter(x => x.beat.day);
            return all.length ? `${all.length} beats · ${dated.length} dated` : 'Nothing written yet'; })(), standsHTML(), true)}
        </div>

        <div class="epblk" data-blk="week">
        ${fold('week', 'The week', [v.experiment, v.angle].filter(Boolean).map(t => String(t).slice(0, 60)).join(' · ') || 'Goal, angle, hook question, through-line, who it is for', `

        <div class="sp-line">
          <label for="pl-exp">This week's goal</label>
          <textarea id="pl-exp" data-spine="experiment"
            placeholder="One testable thing with an end, building toward the month's goal. No phone before noon for seven days."
            >${v.experiment || ''}</textarea>
        </div>
        <div class="sp-line">
          <label for="pl-ang">The angle</label>
          <textarea id="pl-ang" data-spine="angle"
            placeholder="Which slice of the quarter's topic this week teaches.">${v.angle || ''}</textarea>
        </div>
        <div class="sp-line">
          <label for="pl-q">The hook question</label>
          <textarea id="pl-q" data-spine="question"
            placeholder="What does the viewer want answered by the end?">${v.question || ''}</textarea>
        </div>
        <!-- The same framing the quarter asks for, at the week. A quarter has one
             topic and one through-line; so does each week inside it, and they are
             not the same sentences. -->
        <div class="sp-line">
          <label for="pl-thru">The through-line</label>
          <textarea id="pl-thru" data-spine="premise"
            placeholder="The one thing a viewer should understand by the end of this week."
            >${v.premise || ''}</textarea>
        </div>
        <div class="sp-line">
          <label for="pl-aud">Who it is for</label>
          <textarea id="pl-aud" data-spine="audience"
            placeholder="Who is watching this one, and what are they hoping to get out of it?"
            >${v.audience || ''}</textarea>
        </div>`, true)}
        </div>

        <div class="epblk" data-blk="research">
        ${fold('research', 'Research', weekSources.length ? `${weekSources.length} source${weekSources.length === 1 ? '' : 's'}` : 'The quotes, studies and examples behind this week', `
        <p class="hintline" style="margin:0 0 12px">The quotes, studies and examples behind
          <em>this</em> week, by the segment they're for. The quarter holds what all twelve draw on.</p>

        ${window.Research ? Research.groupedHTML(weekSources) : ''}

        <div style="display:flex;gap:8px;margin:${weekSources.length ? '8px' : '0'} 0 4px">
          <button class="btn-ghost" data-a="rs-add" style="flex:1">+ Add</button>
          <button class="btn-ghost" data-a="rs-link" style="flex:1">Link existing</button>
        </div>`, true)}
        </div>

        ${window.Schedule ? `<div class="epblk" data-blk="schedule">
        ${fold('schedule', 'Schedule', 'Shoot, edit and post days', `<div id="schHost"></div>`, true)}
        </div>` : ''}

        ${window.GuideLight ? `<div class="epblk" data-blk="guide">
        ${fold('guide', 'Guiding light', GuideLight.sub(v), `<div id="glHost">${GuideLight.html(v)}</div>`, true)}
        </div>` : ''}

        <div class="epblk" data-blk="film">
        <div class="sec"><h2>What to film</h2><div class="rule"></div>
          <span class="alt">${segs.length}</span><span class="epgrip" title="Drag to move this section — your order is kept for every episode" aria-label="Move this section">⠿</span></div>
        <p class="hintline" style="margin:0 0 12px">Tap a sequence to plan its shots, or a day's name for the whole day. Drag a sequence to move it — hold it first on a phone.</p>

        ${byAct.length ? `<!-- v4: the week across, like a calendar: a column per day,
             its sequences down it; the day's name opens the day -->
          <div class="wkcols">${byAct.map(({ act, items }) => {
          const shots = items.reduce((n, x) => n + (x.beat.shots || []).length, 0);
          const got = items.reduce((n, x) => n + (x.beat.shots || []).filter(s2 => s2.done).length, 0);
          return `<section class="wkcol${shots && got === shots ? ' all' : ''}" data-actzone="${act.id}">
              <button class="wkc-h" data-day="${act.id}" title="Open ${esc(act.title)}">
                <b>${esc(act.title)}</b>
                <small>${act.day != null ? dayLabel(act.day) : 'No date'}${shots ? ` · ${got}/${shots}` : ''}</small></button>
              ${items.map(({ beat:b }) => {
                const sh = b.shots || [], dn = sh.filter(x => x.done).length;
                return `<button class="wkc-seq${sh.length && dn === sh.length ? ' all' : ''}" data-beat="${b.id}">
                  <b>${esc(b.title)}</b>
                  <small>${sh.length ? `${dn}/${sh.length} shots` : 'no shots yet'}${(window.Quarters && Quarters.setupOf) ? ' · ' + esc(Quarters.setupOf(b.setup || 'talking').label) : ''}</small></button>`;
              }).join('')}
              <button class="wk-addseq" data-addbeat="${act.id}">＋ Sequence</button>
            </section>`;
        }).join('')}</div>`
          : `<div class="empty"><b>No days yet</b>
              Start from this quarter's template, or add a day block.</div>`}

        <!-- The template used to be edited on the quarter page, which is the
             wrong place for it: a quarter is three months of intent, and this
             is how one week opens. It lives where it is used. -->
        ${quarter ? `<div style="display:flex;gap:8px;margin:14px 0 0">
          ${(quarter.template || []).length
            ? `<button class="btn-primary" data-a="seed" style="flex:1">Start from the template</button>`
            : ''}
          <button class="btn-ghost" data-a="template" style="flex:1">${
            (quarter.template || []).length ? 'Edit the template' : 'Set up a week template'}</button>
        </div>` : ''}
        <div class="wkdef">
          <button class="btn-sm" data-a="weekdefault" title="New weekly vlogs start with this week's days and sequences — names, order, how they're filmed (never the shots)">☆ Make this week my default</button>
          ${planDefault ? `<span class="wkdef-s">New weeks start from your default · ${esc(WeekDefault.summary(planDefault))}</span>
            <button class="stg-link" data-a="weekdefault-clear">Back to Sequence 1 · 2 · 3</button>` : ''}
        </div>
        </div>

        <!-- v4: the whole episode — a copy to start the next one from, or gone -->
        <div class="epfoot" style="display:flex;gap:8px;margin:22px 0 4px">
          <button class="btn-ghost" data-a="duplicate" style="flex:1" title="A new, unfilmed episode with the same days, sequences, scripts and shots">⧉ Duplicate episode</button>
          <button class="btn-ghost" data-a="delete" style="flex:1;color:var(--red);border-color:rgba(226,86,74,.4)">Delete episode</button>
        </div>

        <!-- v4: boards left for their own app again; the episode's board data is kept -->
      </div>`;
    }

    /* v4: the Plan's sections in your order, and dragging: a section by its ⠿,
       a sequence card to another place in its day or to another day */
    function planArrange(){
      const view = el.querySelector('.view');
      if(!view || !window.DragSort) return;
      const blks = [...view.querySelectorAll(':scope > .epblk')];
      if(blks.length && planOrder){
        const anchor = blks[blks.length - 1].nextSibling;
        const rank = k => { const i = planOrder.indexOf(k); if(i >= 0) return i;
          /* a section newer than your saved order: just before the next one it comes before by default */
          const nx = PLAN_BLOCKS.slice(PLAN_BLOCKS.indexOf(k) + 1).find(n => planOrder.includes(n));
          return nx ? planOrder.indexOf(nx) - 0.5 : 100 + PLAN_BLOCKS.indexOf(k); };
        blks.slice().sort((a, b) => rank(a.dataset.blk) - rank(b.dataset.blk)).forEach(b => view.insertBefore(b, anchor));
      }
      DragSort.wire(view, { item:'.epblk', handle:'.epgrip', axis:'y',
        onDrop: async (it, zone, before) => {
          if(before === it) return;
          view.insertBefore(it, before || [...view.querySelectorAll(':scope > .epblk')].pop().nextSibling);
          planOrder = [...view.querySelectorAll(':scope > .epblk')].map(b => b.dataset.blk);
          await Store.put('settings', planOrder, PLAN_ORDER_KEY);
          U.toast('Order kept — every episode shows it this way');
        } });
      const cols = view.querySelector('.wkcols');
      if(cols) DragSort.wire(cols, { item:'.wkc-seq', zone:'.wkcol', axis:'y',
        onDrop: async (it, zone, before) => {
          const found = findBeat(it.dataset.beat);
          const to = v.acts.find(a => a.id === zone.dataset.actzone);
          if(!found || !to) return;
          const { act:from, beat:b } = found;
          from.beats = from.beats.filter(x => x.id !== b.id);
          const i = before ? to.beats.findIndex(x => x.id === before.dataset.beat) : -1;
          if(i < 0) to.beats.push(b); else to.beats.splice(i, 0, b);
          if(to.id !== from.id) b.day = to.day ?? b.day ?? null;
          await save(); render();
          if(to.id !== from.id) U.toast(to.day != null ? `Moved to ${to.title} · ${dayLabel(to.day)}` : `Moved to ${to.title}`);
        } });
    }

    /* ---- Shoot: the page you open at the tripod ----

       It used to be the week: a calendar, a table of every sequence, and the
       batch panel — three views of the same list, which is why it read as a
       duplicate of Plan. Plan is the desk. This is today: what am I filming,
       in what order, what have I got. */
    function renderWeek(){
      const days = weekDays();
      const beats = everyBeat(v);
      const unscheduled = beats.filter(x => !x.beat.day);

      /* the day in focus — today if the week contains it, else the first day
         that still has something to film */
      const withWork = days.filter(d => beats.some(x => x.beat.day === d.day && !x.beat.done));
      if(focusDay == null){
        const t = days.find(d => d.day === today);
        focusDay = (t && beats.some(x => x.beat.day === t.day)) ? t.day
          : (withWork[0] ? withWork[0].day : (days[0] ? days[0].day : null));
      }
      const focus = days.find(d => d.day === focusDay) || days[0];
      const mine = focus ? beats.filter(x => x.beat.day === focus.day) : [];
      const mineLeft = mine.filter(x => !x.beat.done);

      el.innerHTML = Screens.bar({ kicker:v.week ? `Vlog ${v.week}` : 'Vlog builder', title:v.title,
        actions:`<button class="btn-sm" data-a="storyboard" title="The whole episode on one page: a cover per scene, and the shots inside">Storyboard</button>
        <span class="modetog">
          <button data-a="mode-plan" aria-pressed="false">Plan</button>
          <button data-a="mode-week" aria-pressed="false" title="Shoot mode through today's sequences, one after another">▶ Shoot today</button>
          <button data-a="mode-outline" aria-pressed="false">Edit</button>
        </span>` }) + `
      <div class="view">

        <!-- which day you are filming; the rest of the week is one tap away
             without being a second calendar -->
        <div class="dstrip">
          ${days.map(d => {
            const n = beats.filter(x => x.beat.day === d.day);
            const done = n.filter(x => x.beat.done).length;
            return `<button data-focus="${d.day}" aria-pressed="${d.day === focusDay}"
              class="${n.length ? (done === n.length ? 'all' : '') : 'empty'}">
              <b>${d.date.toLocaleDateString(undefined, { weekday:'short' }).slice(0,2)}</b>
              <span>${n.length || '·'}</span>
            </button>`;
          }).join('')}
        </div>

        ${focus ? `
          <div class="sec"><h2>${focus.date.toLocaleDateString(undefined,
            { weekday:'long', month:'short', day:'numeric' })}</h2><div class="rule"></div>
            <span class="alt">${mine.length}</span></div>

          ${mine.length ? `
            ${(() => {
              /* Batched by setup, because that is the order you actually film
                 in: everything on the tripod, then everything outside. */
              const groups = {};
              mineLeft.forEach(x => {
                const k = x.beat.setup || 'talking';
                (groups[k] = groups[k] || []).push(x);
              });
              const order = Object.keys(groups);
              if(!order.length) return `<div class="wf" style="margin:0 0 14px">
                <p style="margin:0;font-size:14px;color:var(--green)">Everything here is captured.</p>
              </div>`;

              return order.map(k => {
                const setup = (window.Quarters && Quarters.setupOf)
                  ? Quarters.setupOf(k) : { label:k, d:'' };
                return `
                  <p class="shootgroup">${setup.label}<span>${groups[k].length}</span></p>
                  ${groups[k].map(x => seqShootCard(x.act, x.beat)).join('')}`;
              }).join('');
            })()}

            ${mine.some(x => x.beat.done) ? `
              <p class="shootgroup done">Captured<span>${mine.filter(x => x.beat.done).length}</span></p>
              ${mine.filter(x => x.beat.done).map(x => seqShootCard(x.act, x.beat)).join('')}` : ''}
          ` : `<div class="empty"><b>Nothing on this day</b>
                Plan it first, or pick another day above.</div>`}
        ` : ''}

        ${unscheduled.length ? `
          <div class="sec" style="margin-top:22px"><h2>No day yet</h2><div class="rule"></div>
            <span class="alt">${unscheduled.length}</span></div>
          <p class="hintline" style="margin:0 0 10px">These will not reach your task list
            until they have one.</p>
          ${unscheduled.map(x => `
            <button class="noterow" data-moveto="${x.beat.id}">
              <span class="dot" style="background:var(--dim)"></span>
              <span class="t"><b>${x.beat.title}</b>
                ${setupTag(x.beat)}
                <small>${x.act.title}</small></span>
              ${ICON.chevR}
            </button>`).join('')}` : ''}
      </div>`;
    }

    /* the kind of thing it is, visible from the list */
    function setupTag(b){
      if(!(window.Quarters && Quarters.setupOf)) return '';
      const st = Quarters.setupOf(b.setup || 'talking');
      return `<span class="setuptag" style="color:${st.c};border-color:${st.c}55;
        background:${st.c}14">${st.label}</span>`;
    }

    /* One sequence, as it reads while you are filming it: what it is, the line
       you say, and the shots to tick as you get them. */
    function seqShootCard(act, b){
      const sh = b.shots || [];
      const done = sh.filter(x => x.done).length;
      const all = sh.length > 0 && done === sh.length;

      return `
        <article class="seqcard${all || b.done ? ' all' : ''}">
          <button class="sc-head" data-beat="${b.id}">
            <span class="dot" style="background:${b.done ? 'var(--green)' : 'var(--orange)'}"></span>
            <span class="t">
              <b>${b.title}</b>
              ${setupTag(b)}
              <small>${[act.title, b.at ? fmtTime(b.at) : '',
                         sh.length ? `${done}/${sh.length} shots` : 'no shots listed'
                        ].filter(Boolean).join(' · ')}</small></span>
            ${ICON.chevR}
          </button>

          ${b.script ? `<p class="sc-line">${b.script}</p>` : ''}

          ${sh.length ? `
            <details class="seqshots"${!all ? ' open' : ''}>
              <summary>
                <span class="sq-n">${done}/${sh.length} shots</span>
                <span class="sq-go">${ICON.chevR}</span>
              </summary>
              <div class="sq-list">
                ${sh.map(x => `<div class="shotline${x.done ? ' done' : ''}"
                  data-shot="${b.id}:${x.id}">
                  <span class="bx">${ICON.check}</span>
                  ${ShotList.thumbHTML(x)}
                  <span class="tx">${x.text}</span>
                  ${x.framing ? `<span class="tag">${x.framing}</span>` : ''}
                </div>`).join('')}
              </div>
            </details>` : ''}

          <div class="sc-foot">
            <button data-moveto="${b.id}">Move to another day</button>
            <button data-done="${b.id}">${b.done ? 'Not captured after all' : 'Mark captured'}</button>
          </div>
        </article>`;
    }

    async function moveBeatToDay(key, vlogId, target){
      const id = key.split(':')[1];
      const f = findBeat(id);
      if(!f) return;
      const d = target.dataset.drop;
      f.beat.day = d === '' ? null : +d;
      if(d === '') f.beat.at = null;
      await save();
      renderWeek();
    }

    const findBeat = id => {
      for(const a of v.acts){ const b = a.beats.find(x => x.id === id); if(b) return { act:a, beat:b }; }
      return null;
    };

    async function scheduleBeat(b){
      const field = await U.dayField('bd', b.day ?? today);
      App.sheet(`
        <h2>Schedule this beat</h2>
        <p style="margin:0 0 16px;color:var(--muted);font-size:14.5px;line-height:1.55">
          Pick the date you'll shoot it. It appears on Today for that date, with its shots as the
          list to capture.</p>
        ${field}
        <div class="field"><label for="ba">Time <span style="text-transform:none;letter-spacing:0;font-weight:400">(optional)</span></label>
          <input id="ba" type="time" value="${b.at || ''}"></div>
        <div class="sheetcta">
          <button class="btn-primary" data-save>Schedule</button>
          <button class="btn-ghost" data-clear>Unschedule</button>
        </div>`, sheetEl => {
        U.wireDayField(sheetEl, 'bd');
        sheetEl.addEventListener('click', async e => {
          if(e.target.closest('[data-clear]')){ b.day = null; b.at = null; await save(); App.closeSheet(); return render(); }
          if(!e.target.closest('[data-save]')) return;
          const n = await U.readDayField(sheetEl, 'bd');
          if(!n) return U.toast('Pick a date');
          b.day = n;
          b.at = sheetEl.querySelector('#ba').value || null;
          await save(); App.closeSheet(); render();
        });
      });
    }

    /* Hold a sequence to pick several and delete them together. The cards carry
       data-beat in every mode, so one setup covers Plan, Shoot and Edit. */
    if(window.Select) Select.enable(el, {
      itemSelector: '.seqcard',
      noun: 'sequence',
      idOf: n => {
        const head = n.querySelector('[data-beat]');
        return head ? head.dataset.beat : null;
      },
      warning: 'Their shots go with them. Any task already on your days is removed too.',
      onDelete: async ids => {
        for(const id of ids){
          const found = findBeat(id);
          if(found && found.beat.taskId){
            try { await Store.del('tasks', found.beat.taskId); } catch(err){}
          }
        }
        v.acts.forEach(a => { a.beats = (a.beats || []).filter(b => !ids.includes(b.id)); });
        await save();
        try { Data.invalidate && Data.invalidate('tasks'); } catch(err){}
      },
      onDone: async () => { await load(); render(); }
    });

    el.addEventListener('input', e => {
      const f = e.target.dataset && e.target.dataset.ep5;
      if(f){ v[f] = e.target.value; save(); return; }
      const bk = e.target.dataset && e.target.dataset.ep5beat;
      if(bk){ v.scriptBeats = { ...(v.scriptBeats || {}), [bk]: e.target.value }; save(); }
    });
    el.addEventListener('change', async e => {
      if(e.target.dataset && e.target.dataset.ep5date !== undefined && e.target.hasAttribute('data-ep5date')){
        const val = e.target.value;
        const auto = epDates ? Months.thursdayAfter(epDates.filmEnd) : null;
        v.releaseDate = val && val !== auto ? val : null;
        await save(); await load(); render();
      }
    });
    /* v4: the plan's folded sections remember open or shut */
    el.addEventListener('toggle', e => {
      const d = e.target;
      if(d && d.matches && d.matches('details[data-epfold]')) try { localStorage.setItem('cs4-ep-fold-' + d.dataset.epfold, d.open ? '1' : '0'); } catch(err){}
    }, true);
    el.addEventListener('click', async e => {
      /* the ⠿ is for dragging: a tap on it neither opens a section nor follows a link */
      if(e.target.closest('.epgrip')){ e.preventDefault(); e.stopPropagation(); return U.toast('Drag ⠿ to move this section — hold it first on a phone'); }
      const wd = e.target.closest('[data-a="weekdefault"], [data-a="weekdefault-clear"]');
      if(wd && window.WeekDefault){
        if(wd.dataset.a === 'weekdefault-clear'){ await WeekDefault.clear(); planDefault = null; U.toast('New weeks start with Sequence 1 · 2 · 3 again'); return render(); }
        if(!confirm(`New weekly vlogs will start with this week's days and sequences — ${WeekDefault.summary(WeekDefault.layoutOf(v))}. Names, order and how they're filmed; never the shots. Keep it as your default?`)) return;
        planDefault = await WeekDefault.saveFrom(v); U.toast('Your default week is kept'); return render();
      }
      const er = e.target.closest('[data-ep5res]');
      if(er){
        v.result = er.dataset.ep5res || null; await save(); render();
        if(window.Celebrate && Celebrate.checkLevel) Celebrate.checkLevel();
        return;
      }
      const hb = e.target.closest('[data-ep5hab]');
      if(hb){
        const k = hb.dataset.ep5hab;
        v.habitDays = { ...(v.habitDays || {}) };
        v.habitDays[k] = Scoreboard.clampDay((v.habitDays[k] || 0) + (+hb.dataset.d));
        await save(); render();
        if(window.Celebrate && Celebrate.checkLevel) Celebrate.checkLevel();
        return;
      }
      if(e.target.closest('[data-ep5stat]')) return Screens.push('statcard', { id:v.id });
      const sg = e.target.closest('[data-ep5seg]');
      if(sg){
        const g = (v.segments || [])[+sg.dataset.ep5seg];
        if(g){ g.status = Months.SEG_NEXT[g.status] || 'shot'; await save(); render(); }
        return;
      }
      if(e.target.closest('[data-ep5segs]')){ v.segments = Months.defaultSegments(); await save(); return render(); }
      if(e.target.closest('[data-ep5reset]')){ v.releaseDate = null; await save(); await load(); return render(); }
      const bs = e.target.closest('.ep5-beats > summary');
      if(bs){ beatsOpen = !bs.parentElement.open; return; }
      const mo = e.target.closest('[data-a^="month-"]');
      if(mo){
        const k = mo.dataset.a;
        if(k === 'month-open' && monthRec) return Screens.push('month', { id:monthRec.id,
          onChange: async () => { await load(); render(); } });
        if(k === 'month-suggest' && monthSuggest) return setMonth(monthSuggest);
        if(k === 'month-tag') return pickMonth();
        return;
      }
      const tg = e.target.closest('[data-toggle]');
      if(tg){
        const a = v.acts.find(x => x.id === tg.dataset.toggle);
        a.open = !a.open; await save(); return render();
      }
      const mv = e.target.closest('[data-move]');
      if(mv){
        const [dir, actId, beatId] = mv.dataset.move.split(':');
        const a = v.acts.find(x => x.id === actId);
        const i = a.beats.findIndex(x => x.id === beatId);
        const j = dir === 'up' ? i-1 : i+1;
        if(j < 0 || j >= a.beats.length) return;
        [a.beats[i], a.beats[j]] = [a.beats[j], a.beats[i]];
        await save(); return render();
      }
      const am = e.target.closest('[data-actmove]');
      if(am){
        const [dir, id] = am.dataset.actmove.split(':');
        const i = v.acts.findIndex(x => x.id === id);
        const j = dir === 'up' ? i-1 : i+1;
        if(j < 0 || j >= v.acts.length) return;
        [v.acts[i], v.acts[j]] = [v.acts[j], v.acts[i]];
        await save(); return render();
      }
      const sh = e.target.closest('[data-shot]');
      if(sh){
        const [beatId, shotId] = sh.dataset.shot.split(':');
        const f = findBeat(beatId);
        const s = f.beat.shots.find(x => x.id === shotId);
        s.done = !s.done;
        if(f.beat.shots.every(x => x.done)) f.beat.done = true;
        await save(); return render();
      }
      const dn = e.target.closest('[data-done]');
      if(dn){ const f = findBeat(dn.dataset.done); f.beat.done = !f.beat.done; await save(); return render(); }
      const sc = e.target.closest('[data-sched]');
      if(sc) return scheduleBeat(findBeat(sc.dataset.sched).beat);

      /* nothing inside the card claimed the tap, so open the beat */
      const card = e.target.closest('[data-beat]');
      if(card){
        return Screens.push('vlog-beat', { vlogId:v.id, beatId:card.dataset.beat,
          onChange:async () => { await load(); render(); } });
      }

      const ab = e.target.closest('[data-addbeat]');
      if(ab){
        const a = v.acts.find(x => x.id === ab.dataset.addbeat);
        const b = { id:uid('b'), title:`Sequence ${(a.beats || []).length + 1}`,
                    purpose:'', shots:[], day:a.day ?? null, at:null, done:false, clipId:null };
        a.beats.push(b); await save();
        return Screens.push('vlog-beat', { vlogId:v.id, beatId:b.id,
          onChange:async () => { await load(); render(); } });
      }

      const ad = e.target.closest('[data-actday]');
      if(ad){
        const a = v.acts.find(x => x.id === ad.dataset.actday);
        const field = await U.dayField('ad', a.day ?? today);
        App.sheet(`<h2>${a.title}</h2>
          <p style="margin:0 0 16px;color:var(--muted);font-size:14.5px;line-height:1.55">
            Setting a date here schedules every beat in this act onto it.</p>
          ${field}
          <div class="sheetcta"><button class="btn-primary" data-save>Set for the act</button>
            <button class="btn-ghost" data-clear>Clear</button></div>`, sheetEl => {
          U.wireDayField(sheetEl, 'ad');
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-clear]')){
              a.day = null; a.beats.forEach(b => b.day = null);
              await save(); App.closeSheet(); return render();
            }
            if(!ev.target.closest('[data-save]')) return;
            const n = await U.readDayField(sheetEl, 'ad');
            if(!n) return U.toast('Pick a date');
            a.day = n; a.beats.forEach(b => b.day = n);
            await save(); App.closeSheet(); render();
          });
        });
        return;
      }
      const an = e.target.closest('[data-actname]');
      if(an){
        const a = v.acts.find(x => x.id === an.dataset.actname);
        App.sheet(`<h2>Rename act</h2>
          <div class="field"><label for="at">Title</label>
            <input id="at" type="text" value="${a.title.replace(/"/g,'&quot;')}"></div>
          <div class="sheetcta"><button class="btn-primary" data-save>Save</button>
            <button class="btn-ghost" data-cancel>Cancel</button></div>`, sheetEl => {
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            if(!ev.target.closest('[data-save]')) return;
            const t = sheetEl.querySelector('#at').value.trim();
            if(!t) return U.toast('Give the act a name');
            a.title = t; await save(); App.closeSheet(); render();
          });
        });
        return;
      }
      const adel = e.target.closest('[data-actdel]');
      if(adel){
        v.acts = v.acts.filter(x => x.id !== adel.dataset.actdel);
        await save(); return render();
      }

      const msRow = e.target.closest('[data-ms]');
      if(msRow){
        const [cid, mid] = msRow.dataset.ms.split(':');
        await Challenges.toggleMilestone(cid, mid);
        await load(); return render();
      }

      const fd = e.target.closest('[data-focus]');
      if(fd){ focusDay = +fd.dataset.focus; return render(); }

      /* Move a sequence to another day. Days are the act blocks, so this moves it
         between them as well as setting its date — leaving it in Monday's block
         with Tuesday's date is how the two views end up disagreeing. */
      const mv2 = e.target.closest('[data-moveto]');
      if(mv2){
        const found = findBeat(mv2.dataset.moveto);
        if(!found) return;
        return moveSheet(found);
      }

      /* Neither a day row nor a source row carries data-a, so both have to be
         handled before the bail-out below — otherwise the tap is discarded and
         the row looks dead. */
      const rsRow = e.target.closest('[data-rs]');
      if(rsRow && window.Research){
        const found = weekSources.find(x => x.id === rsRow.dataset.rs);
        if(found) return Research.edit(found, { onSaved: async () => { await load(); render(); } });
        return;
      }
      const srcRow = e.target.closest('[data-src]');
      if(srcRow){
        const found = weekSources.find(x => x.id === srcRow.dataset.src);
        if(found) return sourceSheet(found);
        return;
      }

      const dayOpen = e.target.closest('[data-day]');
      if(dayOpen){
        return Screens.push('vlog-day', { vlogId:v.id, actId:dayOpen.dataset.day,
          onChange:async () => { await load(); render(); } });
      }

      const a2 = e.target.closest('[data-a]');
      if(!a2) return;

      /* Turning beats into real tasks. A derived card shows on the day but cannot
         be swiped and does not count toward the streak — a task can do both. */
      if(a2.dataset.a === 'tasks'){
        /* the flow lives in VlogTasks now, so a day screen can use it too */
        VlogTasks.sheet(v, {
          scope: a2.dataset.act || null,
          dayLabel, fmtTime,
          onDone: async () => { await load(); render(); }
        });
        return;
      }

      /* choose a shape for the week, keeping whatever is already written */
      if(a2.dataset.a === 'shape'){
        const hasWork = (v.acts || []).some(a => (a.beats || []).length);
        App.sheet(`
          <h2>Give the week a shape</h2>
          <p style="margin:0 0 14px;color:var(--muted);font-size:14.5px;line-height:1.6">
            A spine to cut against. Every beat arrives with a job — you change the words,
            the structure holds.</p>
          ${hasWork ? `<p style="margin:0 0 14px;padding:11px 12px;border-radius:var(--r);
            background:rgba(232,163,61,.1);border:1px solid rgba(232,163,61,.35);font-size:13.5px;
            color:var(--amber);line-height:1.5">
            This replaces the acts you already have. Anything scheduled or shot stays on the calendar.</p>` : ''}
          <div style="margin:0 0 14px">
            ${Story.SHAPES.map(sh => `<button class="row" data-shape="${sh.id}">
              <span class="lbl">${sh.n}<small>${sh.d}</small></span>
              <span style="font-family:var(--display),sans-serif;font-weight:900;color:var(--muted)">${
                sh.acts.reduce((n,a) => n + a.beats.length, 0)}</span>
            </button>`).join('')}
          </div>
          <div class="sheetcta"><button class="btn-ghost" data-cancel>Cancel</button></div>`,
        sheetEl => {
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            const pick = ev.target.closest('[data-shape]');
            if(!pick) return;
            v.acts = Story.applyShape(pick.dataset.shape, uid);
            await save();
            App.closeSheet();
            U.toast('Structure applied');
            await load(); render();
          });
        });
        return;
      }

      if(a2.dataset.a === 'setweek'){
        const cur = await Data.currentWeek();
        App.sheet(`<h2>Which week</h2>
          <div class="field"><label for="vw">Week</label>
            <input id="vw" type="number" min="1" value="${v.week || cur}"></div>
          <p id="vwprev" style="margin:0;color:var(--cream);font-size:14.5px"></p>
          <div class="sheetcta"><button class="btn-primary" data-save>Save</button>
            <button class="btn-ghost" data-cancel>Cancel</button></div>`, sheetEl => {
          const input = sheetEl.querySelector('#vw');
          const prev = sheetEl.querySelector('#vwprev');
          const refresh = async () => {
            const n = Math.max(1, +input.value || 1);
            const d = await Data.weekDates(n);
            const m = await Data.monthOfWeek(n);
            prev.innerHTML = `<b>Vlog ${n}</b> · ${d.label} · ${m.label}`;
          };
          input.addEventListener('input', refresh); refresh();
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            if(!ev.target.closest('[data-save]')) return;
            const nw = Math.max(1, +input.value || 1);
            /* one episode per week of a month: a week another episode of the
               same month already has is refused rather than doubled up */
            if(window.Months && v.monthId && nw !== +v.week){
              const mo2 = await Months.get(v.monthId);
              const holder = mo2 ? await Months.slotHolder(mo2, nw, v.id) : null;
              if(holder) return U.toast(`Week ${nw} of ${mo2.name} already has "${holder.title}"`);
            }
            v.week = nw;
            if(window.Months && v.monthId){
              const mo2 = await Months.get(v.monthId);
              if(mo2) v.isVerdict = !!(await Months.fitFor(v, mo2)).last;
            }
            await save(); await load(); App.closeSheet(); render();
          });
        });
        return;
      }
      /* the quarter's skeleton, dropped in so a week starts with six rows
         rather than a blank page. Only ever adds what is missing. */
      /* one day, one setup, everything of that kind filmed together */
      const bt = e.target.closest('[data-batch]');
      if(bt){
        const k = bt.dataset.batch;
        const items = everyBeat(v).filter(x => !x.beat.done && (x.beat.setup || 'talking') === k);
        if(!items.length) return;
        const setup = (window.Quarters && Quarters.setupOf) ? Quarters.setupOf(k) : { label:k, d:'' };
        const field = await U.dayField('bt', items.find(x => x.beat.day)
          ? items.find(x => x.beat.day).beat.day : today);

        App.sheet(`
          <h2 style="margin:0 0 3px">${setup.label}</h2>
          <p class="hintline" style="margin:0 0 14px">${items.length} sequence${
            items.length === 1 ? '' : 's'} shot the same way. Put them on one day and film them
            back to back.</p>
          <div class="group compact" style="margin:0 0 14px;max-height:34vh;overflow-y:auto">
            ${items.map(x => `<div class="row" style="cursor:default">
              <span class="lbl">${x.beat.title}<small>${
                x.beat.day != null ? dayLabel(x.beat.day) : 'no day yet'}${
                (x.beat.shots || []).length ? ' · ' + x.beat.shots.length + ' shots' : ''}</small></span>
            </div>`).join('')}
          </div>
          ${field}
          <div class="field"><label for="bta">Time <span style="text-transform:none;letter-spacing:0;font-weight:400">(optional)</span></label>
            <input id="bta" type="time"></div>
          <div class="sheetcta">
            <button class="btn-primary" data-save>Put all ${items.length} on this day</button>
            <button class="btn-ghost" data-cancel>Cancel</button>
          </div>`, sheetEl => {
          U.wireDayField(sheetEl, 'bt');
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            if(!ev.target.closest('[data-save]')) return;
            const n = await U.readDayField(sheetEl, 'bt');
            if(!n) return U.toast('Pick a date');
            const at = sheetEl.querySelector('#bta').value || null;
            items.forEach(x => { x.beat.day = n; x.beat.at = at; });
            await save();
            App.closeSheet();
            U.toast(`${items.length} set for ${dayLabel(n)}`);
            render();
          });
        });
        return;
      }

      if(a2.dataset.a === 'unboard'){
        v.boardId = null;
        await save();
        await load(); return render();
      }

      if(a2.dataset.a === 'board-old'){
        if(v.boardId){
          /* the way back is this episode, so the other app can return you */
          const ok = Storyboard.openBoard(v.boardId, Storyboard.backLink('vlog', v.id));
          if(!ok) U.toast('Could not open the storyboard app');
          return;
        }
        App.sheet(`
          <h2 style="margin:0 0 3px">Link a board</h2>
          <p class="hintline" style="margin:0 0 14px">Paste the board's id, or the whole
            link if that is what the storyboard app gives you.</p>
          <input id="sb-id" class="pgname" type="text" placeholder="board id"
            autocomplete="off" autocapitalize="off" spellcheck="false">
          <div class="sheetcta">
            <button class="btn-primary" data-save>Link it</button>
            <button class="btn-ghost" data-cancel>Cancel</button>
          </div>`, sheet => {
          sheet.addEventListener('click', async ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            if(!ev.target.closest('[data-save]')) return;
            const id = Storyboard.idFrom(sheet.querySelector('#sb-id').value);
            if(!id) return U.toast('Paste an id first');
            v.boardId = id;
            await save();
            App.closeSheet();
            await load(); render();
          });
          setTimeout(() => { const f = sheet.querySelector('#sb-id'); if(f) f.focus(); }, 180);
        });
        return;
      }

      if(a2.dataset.a === 'template') return templateSheet();

      if(a2.dataset.a === 'seed'){
        if(!quarter || !(quarter.template || []).length) return;
        const have = new Set(everyBeat(v).map(x => x.beat.title.toLowerCase()));
        const act = v.acts[0] || (v.acts[0] = { id:uid('a'), title:'Unsorted', beats:[] });
        let added = 0;
        (quarter.template || []).forEach(t => {
          if(have.has(t.title.toLowerCase())) return;
          act.beats.push({ id:uid('b'), title:t.title, purpose:t.note || '',
                           setup:t.setup || 'talking', script:'', sourceId:null,
                           shots:[], day:null, at:null, done:false, clipId:null });
          added++;
        });
        await save();
        U.toast(added ? `${added} sequence${added === 1 ? '' : 's'} added` : 'Already there');
        return render();
      }

      /* a sequence belongs to the day you added it from */
      const addTo = e.target.closest('[data-addto]');
      if(addTo){
        const act = v.acts.find(x => x.id === addTo.dataset.addto);
        if(!act) return;
        const b = { id:uid('b'), title:`Sequence ${(act.beats || []).length + 1}`,
                    purpose:'', setup:'talking', script:'', sourceId:null, shots:[],
                    /* takes the day it was added to, so it is already scheduled */
                    day:act.day ?? null, at:null, done:false, clipId:null };
        act.beats.push(b);
        await save();
        return Screens.push('vlog-beat', { vlogId:v.id, beatId:b.id,
          onChange:async () => { await load(); render(); } });
      }

      if(a2.dataset.a === 'addseg'){
        const act = v.acts[0] || (v.acts[0] = { id:uid('a'), title:'Unsorted', beats:[] });
        const b = { id:uid('b'), title:`Sequence ${(act.beats || []).length + 1}`,
                    purpose:'', setup:'talking', script:'', sourceId:null, shots:[],
                    /* takes the day it was added to, so it is already scheduled */
                    day:act.day ?? null, at:null, done:false, clipId:null };
        act.beats.push(b);
        await save();
        return Screens.push('vlog-beat', { vlogId:v.id, beatId:b.id,
          onChange:async () => { await load(); render(); } });
      }

      if(a2.dataset.a === 'addsrc') return sourceSheet(null);
      if(a2.dataset.a === 'rs-add') return Research.quickAdd({ vlogId:v.id,
        onSaved: async saved => {
          /* logged from an episode, it belongs to that episode's quarter too */
          if(saved && quarter && !saved.quarterId) await Quarters.saveSource({ ...saved, quarterId:quarter.id });
          await load(); render();
        } });
      if(a2.dataset.a === 'rs-link') return Research.pickFor(v.id, async () => { await load(); render(); });

      if(a2.dataset.a === 'openquarter')
        return Screens.push('quarter', { id: quarter ? quarter.id : null,
          onChange:async () => { await load(); render(); } });

      if(a2.dataset.a === 'mode-plan'){ mode = 'plan'; return render(); }
      if(a2.dataset.a === 'mode-outline'){ mode = 'outline'; return render(); }
      if(a2.dataset.a === 'mode-week') return shootToday();
      if(a2.dataset.a === 'storyboard') return Screens.push('story-page', { vlogId:v.id, onChange: async () => { await load(); render(); } });
      if(a2.dataset.a === 'wprev'){ weekOffset--; return renderWeek(); }
      if(a2.dataset.a === 'wnext'){ weekOffset++; return renderWeek(); }
      if(a2.dataset.a === 'addact'){
        v.acts.push({ id:uid('a'), title:`Act ${v.acts.length + 1}`, day:null, open:true, beats:[] });
        await save(); return render();
      }
      if(a2.dataset.a === 'rename'){
        App.sheet(`<h2>Rename outline</h2>
          <div class="field"><label for="vt">Title</label>
            <input id="vt" type="text" value="${v.title.replace(/"/g,'&quot;')}"></div>
          <div class="sheetcta"><button class="btn-primary" data-save>Save</button>
            <button class="btn-ghost" data-cancel>Cancel</button></div>`, sheetEl => {
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            if(!ev.target.closest('[data-save]')) return;
            const t = sheetEl.querySelector('#vt').value.trim();
            if(!t) return U.toast('Give it a title');
            v.title = t; await save(); App.closeSheet(); render();
          });
        });
        return;
      }
      if(a2.dataset.a === 'duplicate'){
        const copy = await duplicateEpisode(v.id);
        if(!copy) return U.toast('Could not duplicate it');
        params.onChange && params.onChange();
        U.toast('Duplicated — this is the copy. Give it a week when you’re ready.');
        Screens.pop();
        setTimeout(() => Screens.push('vlog', { id:copy.id, onChange:params.onChange }), 280);
        return;
      }
      if(a2.dataset.a === 'delete'){
        if(!confirm(`Delete "${v.title || 'this vlog'}"? Its sequences go with it; research on it goes back to unassigned. You can bring it back from Settings → Recently deleted for 30 days.`)) return;
        await deleteEpisodes([v.id]);
        params.onChange && params.onChange();
        Screens.pop();
      }
    });

    /* Schedule (schedule.js): shoot, edit and post days; its folded line says how many */
    function scheduleLine(days){
      const n = t => Object.values(days || {}).filter(x => x === t).length;
      const bits = ['film', 'edit', 'post'].filter(n).map(t => `${n(t)} ${Schedule.LABEL[t].toLowerCase()}`);
      return bits.length ? bits.join(' · ') : 'Shoot, edit and post days';
    }
    function mountSchedule(){
      const h = el.querySelector('#schHost');
      if(!h || !window.Schedule) return;
      const sub = el.querySelector('details[data-epfold="schedule"] > summary .s');
      Schedule.mount(h, { kind:'vlog', get: () => v, put: async nv => { v = nv; await save(); },
        onChange: days => { if(sub) sub.textContent = scheduleLine(days); } });
      Schedule.daysOf('vlog', v).then(d => { if(sub) sub.textContent = scheduleLine(d); }).catch(() => {});
    }

    /* Guiding light: its own buttons; only its section redraws */
    if(window.GuideLight) GuideLight.wire(el, { get: () => v,
      save: async nv => { v = nv; await save(); },
      redraw: () => {
        const h = el.querySelector('#glHost');
        if(!h) return render();
        h.innerHTML = GuideLight.html(v);
        const sm = el.querySelector('details[data-epfold="guide"] > summary .s'); if(sm) sm.textContent = GuideLight.sub(v);
        GuideLight.fill(el, GuideLight.list(v));
      } });

    await load();
    render();
    Timeline.wireDrag(el, moveBeatToDay, '[data-drop]');
  }

  /* ---------- one beat: purpose, shots, clip ---------- */
  async function mountBeat(el, params){
    el.addEventListener('toggle', e => {
      const d = e.target;
      if(d && d.matches && d.matches('details[data-epfold]')) try { localStorage.setItem('cs4-ep-fold-' + d.dataset.epfold, d.open ? '1' : '0'); } catch(err){}
    }, true);
    let v, act, b, clips = [], series = [], startDate = null;
    const dayLabel = n => {
      if(!startDate) return `Day ${n}`;
      const d = new Date(startDate);
      d.setDate(d.getDate() + (n - 1));
      return d.toLocaleDateString(undefined, { weekday:'short', month:'short', day:'numeric' });
    };

    async function load(){
      v = migrate(await Store.get('vlogs', params.vlogId));
      for(const a of v.acts){
        const f = a.beats.find(x => x.id === params.beatId);
        if(f){ act = a; b = f; break; }
      }
      clips = await Data.clips();
      series = await Data.series();
      startDate = (await Data.program()).start;
      try {
        const m = v.week ? await Data.monthOfWeek(v.week) : null;
        const q = m ? await Quarters.forMonth(m.key) : null;
        /* this week's own reading leads; the quarter's pool follows */
        const { mine, pool } = await Quarters.citable(v.id, q ? q.id : null);
        qSources = [...mine, ...pool];
      } catch(e){ qSources = []; }
    }
    const save = async () => { await Store.put('vlogs', v); params.onChange && params.onChange(); };

    /* what this line is citing, drawn from the quarter's reading */
    let qSources = [];
    function srcOptions(){
      if(!qSources.length) return '';
      return `<select id="bsrc" class="pgbar" style="margin:9px 0 0">
        <option value="">Not citing anything</option>
        ${qSources.map(x => `<option value="${x.id}" ${b.sourceId === x.id ? 'selected' : ''}
          >${(x.work || x.passage || '').slice(0, 50)}${x.author ? ' — ' + x.author : ''}</option>`).join('')}
      </select>`;
    }

    function render(){
      if(!b){ Screens.pop(); return; }
      const clip = clips.find(c => c.id === b.clipId);

      el.innerHTML = Screens.bar({ kicker:act.title, title:b.title,
        actions:`<button class="btn-sm" data-a="rename">Rename</button>` }) + `
      <div class="view">
        ${(() => {
          const cur = b.fn ? Story.fn(b.fn) : null;
          /* folded either way — the shots come first (its line still says "Not set") */
          return `<details class="nu-fold" style="--nu:${cur ? cur.c : 'var(--muted)'}">
            <summary>
              <span class="ic">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"
                  stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M5 8l7-5 7 5"/></svg>
              </span>
              <span class="tx"><b>What job it does</b>
                <span>${cur ? cur.d : 'Not set — every beat needs one'}</span></span>
              ${cur ? `<span class="fntag" style="--fc:${cur.c};margin:0 8px 0 0">${cur.n}</span>` : ''}
              <svg class="cv" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
                stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
            </summary>
            <div class="nu-body">
              <div class="fnpick">
                ${Story.FUNCTIONS.map(f => `<button type="button" data-fn="${f.id}"
                  style="--fc:${f.c}" aria-pressed="${b.fn === f.id}">
                  <b>${f.n}</b><small>${f.d}</small>
                </button>`).join('')}
              </div>
            </div>
          </details>`;
        })()}

        <!-- v4: the shots first — what you film, each with its frame, the same
             list as a task's (shotlist.js). The rest is the thinking behind it. -->
        <div class="block">
          <div class="sb-head"><h4>Shots</h4></div>
          <div id="beatShots"></div>
          <button class="addbeat" data-a="suggestshots" style="width:100%;margin-top:10px">✦ Suggest shots</button>
        </div>

        <!-- v4: the shots are the page; the rest folds away until it's wanted -->
        ${(() => { let o = false; try { o = localStorage.getItem('cs4-ep-fold-seqmore') === '1'; } catch(e){}
          return `<details class="epfold" data-epfold="seqmore"${o ? ' open' : ''}><summary><span class="t">More about this sequence</span>
            <span class="s">${esc([(window.Quarters && Quarters.setupOf) ? Quarters.setupOf(b.setup || 'talking').label : '', b.script ? 'the line written' : '', b.purpose ? 'why written' : '',
              b.day ? 'scheduled' : 'not scheduled', b.clipId ? 'clip linked' : ''].filter(Boolean).join(' · '))}</span>
            <svg class="cv" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></summary><div class="epfold-b">`; })()}
        <div class="block">
          <h4>How it gets shot</h4>
          <p class="hintline" style="margin:0 0 9px">This is what decides what can be
            filmed back to back.</p>
          <select id="bsetup" class="pgbar">
            ${((window.Quarters && Quarters.SETUPS) || [{ k:'talking', label:'Talking head', d:'' }])
              .map(st => `<option value="${st.k}" ${(b.setup || 'talking') === st.k ? 'selected' : ''}
                >${st.label}${st.d ? ' — ' + st.d : ''}</option>`).join('')}
          </select>
        </div>

        <div class="block">
          <h4>The line</h4>
          <p class="hintline" style="margin:0 0 9px">What you actually say, word for word.
            A quote belongs here, not in the source — the source is the book.</p>
          <textarea id="bscript" rows="4" placeholder="Say it the way you will say it on camera."
            style="width:100%;background:var(--bg);border:1px solid var(--line);border-radius:var(--r);
            color:var(--cream);font-size:15.5px;padding:11px;outline:none;line-height:1.5;resize:vertical"
            >${b.script || ''}</textarea>
          ${srcOptions()}
        </div>

        <div class="block">
          <h4>Why this sequence exists</h4>
          <textarea id="purpose" rows="3" placeholder="What it does for the story — what the viewer knows or feels after it that they did not before."
            style="width:100%;background:var(--bg);border:1px solid var(--line);border-radius:var(--r);
            color:var(--cream);font-size:15.5px;padding:11px;outline:none;line-height:1.5;resize:vertical">${b.purpose || ''}</textarea>
        </div>

        <div class="block">
          <h4>Scheduling</h4>
          <div class="metaline" style="margin:0">
            <button class="btn-sm" data-a="sched">
              ${b.day != null ? `${dayLabel(b.day)}${b.at ? ' · ' + fmtTime(b.at) : ''}` : 'Not scheduled'}</button>
          </div>
        </div>

        <div class="block">
          <h4>Clip</h4>
          ${clip
            ? `<button class="noterow" data-a="openclip" style="margin:0 0 10px">
                 <span class="dot" style="background:var(--orange)"></span>
                 <span class="t"><b>${clip.title}</b>
                   <small>${clip.state}${clip.dur && clip.dur !== '0:00' ? ' · ' + clip.dur : ''}</small></span>
                 ${ICON.chevR}
               </button>
               <div class="metaline" style="margin:0">
                 <button class="btn-sm" data-a="unlink">Unlink</button></div>`
            : `<p style="margin:0 0 12px;color:var(--muted);font-size:14.5px;line-height:1.55">
                 No clip yet. Create one and this sequence gets a real entry in Clips you can move through
                 raw, queued and posted.</p>
               <div class="metaline" style="margin:0">
                 <button class="btn-sm accent" data-a="makeclip">Create clip</button>
                 <button class="btn-sm" data-a="linkclip">Link existing</button></div>`}
        </div>

        <button class="btn-ghost" data-a="delete" style="width:100%;color:var(--red);border-color:rgba(226,86,74,.4)">Delete sequence</button>
        </div></details>
      </div>`;
      /* the shots: the task's own Steps + Shot page (shotlist.js host) */
      const shotsChanged = async () => {
        const fresh = migrate(await Store.get('vlogs', v.id));
        for(const a2 of fresh.acts){ const f = a2.beats.find(x => x.id === b.id); if(f){ v = fresh; act = a2; b = f; break; } }
        params.onChange && params.onChange();
      };
      /* v4: Steps, or the same shots as a Storyboard (shotboard.js) */
      const shotsIn = () => {
        const host = el.querySelector('#beatShots');
        const fresh = host.cloneNode(false); host.replaceWith(fresh);
        if(window.ShotBoard && ShotBoard.view() === 'board') ShotBoard.mount(fresh, ShotList.board('beat:' + v.id + ':' + b.id), { onChange:shotsChanged });
        else ShotList.embed(fresh, ShotList.hostBeat(v.id, b.id), shotsChanged);
      };
      shotsIn();
      const sw = el.querySelector('.sb-head .sb-switch');
      if(sw) sw.addEventListener('click', e => {
        const bt = e.target.closest('[data-sbv]');
        if(!bt || bt.getAttribute('aria-selected') === 'true') return;
        e.stopPropagation();
        ShotBoard.setView(bt.dataset.sbv);
        sw.querySelectorAll('[data-sbv]').forEach(x => x.setAttribute('aria-selected', String(x === bt)));
        shotsIn();
      });
    }

    el.addEventListener('input', e => {
      if(e.target.closest && e.target.closest('.tk-host')) return;
      /* the two long fields save themselves as you type */
      if(e.target.id === 'purpose') b.purpose = e.target.value;
      else if(e.target.id === 'bscript') b.script = e.target.value;
      else return;
      clearTimeout(el._t);
      el._t = setTimeout(save, 500);
    });

    /* the two pickers save at once — there is nothing to debounce */
    el.addEventListener('change', async e => {
      if(e.target.id === 'bsetup'){ b.setup = e.target.value; return save(); }
      if(e.target.id === 'bsrc'){ b.sourceId = e.target.value || null; return save(); }
    });

    el.addEventListener('click', async e => {
      /* the Steps + Shot page block handles its own taps (screens/task.js) */
      if(e.target.closest && e.target.closest('.tk-host')) return;
      /* the job this beat does in the episode */
      const f = e.target.closest('[data-fn]');
      if(f){
        const picked = f.dataset.fn;
        b.fn = b.fn === picked ? null : picked;
        if(b.fn && !(b.purpose || '').trim()){
          const def = Story.fn(b.fn);
          if(def) b.purpose = def.d;
        }
        await save();
        render();
        /* choosing one is the end of the job, so fold it away again */
        const fold = el.querySelector('details.nu-fold');
        if(fold && b.fn) fold.open = false;
        return;
      }

      const a = e.target.closest('[data-a]');
      if(!a) return;

      /* break this action into its shots (Creator Studio 3) */
      if(a.dataset.a === 'suggestshots')
        return ShotAI.forBeat(v.id, b.id, async () => { await load(); render(); params.onChange && params.onChange(); });

      if(a.dataset.a === 'rename'){
        App.sheet(`<h2>Rename beat</h2>
          <div class="field"><label for="bt">Title</label>
            <input id="bt" type="text" value="${b.title.replace(/"/g,'&quot;')}"></div>
          <div class="sheetcta"><button class="btn-primary" data-save>Save</button>
            <button class="btn-ghost" data-cancel>Cancel</button></div>`, sheetEl => {
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            if(!ev.target.closest('[data-save]')) return;
            const t = sheetEl.querySelector('#bt').value.trim();
            if(!t) return U.toast('Give it a title');
            b.title = t; await save(); App.closeSheet(); render();
          });
        });
        return;
      }

      if(a.dataset.a === 'sched'){
        const today = await Data.currentDay();
        const field = await U.dayField('bd', b.day ?? today);
        App.sheet(`<h2>Schedule this beat</h2>
          ${field}
          <div class="field"><label for="ba">Time</label>
            <input id="ba" type="time" value="${b.at || ''}"></div>
          <div class="sheetcta"><button class="btn-primary" data-save>Schedule</button>
            <button class="btn-ghost" data-clear>Unschedule</button></div>`, sheetEl => {
          U.wireDayField(sheetEl, 'bd');
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-clear]')){ b.day = null; b.at = null; await save(); App.closeSheet(); return render(); }
            if(!ev.target.closest('[data-save]')) return;
            const n = await U.readDayField(sheetEl, 'bd');
            if(!n) return U.toast('Pick a date');
            b.day = n;
            b.at = sheetEl.querySelector('#ba').value || null;
            await save(); App.closeSheet(); render();
          });
        });
        return;
      }

      if(a.dataset.a === 'makeclip'){
        /* one thing, not two: the clip starts as everything the beat already is */
        let channel = '';
        try {
          const sr = (await Data.series()).find(x => x.id === v.seriesId);
          channel = (sr && sr.channel) || '';
        } catch(err){ channel = ''; }

        const c = await Data.saveClip({
          title: b.title,
          plat:'youtube',
          stage: b.done ? 'shot' : (b.day != null ? 'planned' : 'idea'),
          seriesId: v.seriesId || null,
          channel,
          shots: (b.shots || []).map(sh => sh.text || sh.name || String(sh)).filter(Boolean),
          hook: b.purpose || '',
          dur:'0:00',
          plan: { script: b.script || '' }
        });
        b.clipId = c.id;
        /* a beat that was sent to the task list before it had a clip still needs
           the two joined, or ticking the task off moves nothing */
        if(b.taskId){
          try {
            const map = await Store.allMap('tasks');
            const t = map[b.taskId];
            if(t && !t.clipId){ t.clipId = c.id; await Store.put('tasks', t); Data.invalidate('tasks'); }
          } catch(err){ console.warn('Could not join the task to the clip', err); }
        }
        await save();
        clips = await Data.clips();
        render();
        return Screens.push('clip', { id:c.id,
          onChange:async () => { clips = await Data.clips(); render(); } });
      }
      if(a.dataset.a === 'linkclip'){
        App.sheet(`<h2>Link a clip</h2>
          <div class="group compact" style="margin:0">
            ${clips.map(c => `<button class="row" data-c="${c.id}">
              <span class="lbl">${c.title}<small>${c.state} · ${c.dur}</small></span>${ICON.chevR}</button>`).join('')
              || '<div class="empty" style="padding:26px 8px"><b>No clips yet</b>Create one instead.</div>'}
          </div>
          <div class="sheetcta"><button class="btn-ghost" data-cancel style="flex:1">Cancel</button></div>`,
        sheetEl => {
          sheetEl.addEventListener('click', async ev => {
            if(ev.target.closest('[data-cancel]')) return App.closeSheet();
            const c = ev.target.closest('[data-c]');
            if(!c) return;
            b.clipId = c.dataset.c; await save(); App.closeSheet(); render();
          });
        });
        return;
      }
      if(a.dataset.a === 'unlink'){ b.clipId = null; await save(); return render(); }
      if(a.dataset.a === 'openclip'){
        /* The old order pushed the clips list and then popped twice, which closed
           the very thing it had just opened. Go to the clip itself, and leave the
           beat on the stack so backing out returns here. */
        if(!b.clipId) return;
        return Screens.push('clip', { id:b.clipId,
          onChange:async () => { clips = await Data.clips(); render(); } });
      }

      if(a.dataset.a === 'delete'){
        act.beats = act.beats.filter(x => x.id !== b.id);
        await save(); Screens.pop();
      }
    });

    await load();
    render();
  }

  Screens.register('vlog-builder', mountList);
  Screens.register('vlog-new', mountNew);
  Screens.register('vlog', mountTimeline);
  Screens.register('vlog-beat', mountBeat);
})();
