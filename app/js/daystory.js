/* Day stories (Kris, 27 Dec 2026) — each day of a vlog told as its own story.

   A vlog week is a story, and each day in it is one too. A day story is a kind
   of day (Rising action, Problem and fix, Quiet day…): the scenes it takes, in
   order, each with a line on what happens and the job it does (story.js's fn).
   Picking one fills the day. Your own days can be kept as kinds of day.

   What is yours stays. A sequence you named, described, gave a time or gave
   shots keeps all of it, and takes the part of the new story nearest to where
   it sits in the day. Only empty ones ("Sequence 1", or a part of the last
   story you never touched) are swapped.

     DayStory.all() / get(id)        the kinds of day, yours after the built-in
     DayStory.apply(vlogId, actId, id) → undo()
     DayStory.pick({ title, current, act?, onPick(id) })     the sheet
     DayStory.templates({ title, day, onAdd(beat), onBlank })  a sequence template
     DayStory.makeWeek({ week, about, days:[{ story }|{ layout }] }) → vlog
     DayStory.missing(vlog) / addDays(vlogId)   the weekdays it hasn't got
     DayStory.curve(story, w, h)     how the day rises and falls, as a line

   Data: act.story = the kind of day. A sequence keeps part and hint (the name
   and line the story gave it) next to its own title and purpose, and fn. Yours
   are settings 'day-story:<id>', one key each, so two devices never overwrite
   each other's. */
(function(global){
  const esc = s => U.esc(s);
  const rid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const str = v => String(v == null ? '' : v).trim();
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const KEY = 'day-story:';

  /* pts: the line, on a 100 × 40 card, y down. A scene is [name, what happens, fn, its point] */
  const BUILT_IN = [
    { id:'bme', name:'Beginning, middle, end', pts:[[6, 30], [50, 12], [94, 26]], scenes:[
      ['Beginning', 'Where the day starts and what I want from it', 'setup', 0], ['Middle', 'Doing it', 'rising', 1], ['End', 'How it turned out', 'payoff', 2]] },
    { id:'rising', name:'Rising action', pts:[[6, 34], [34, 26], [62, 16], [82, 5], [95, 20]], scenes:[
      ['Setup', 'Calm. What today is for', 'setup', 0], ['It builds', 'First push, the stakes go up', 'rising', 1], ['Harder', 'Now it could go wrong', 'complication', 2],
      ['The peak', 'The moment the day is about', 'payoff', 3], ['Come down', 'One honest line', 'reflection', 4]] },
    { id:'problem', name:'Problem and fix', pts:[[6, 14], [36, 34], [66, 24], [94, 8]], scenes:[
      ['The plan', 'What should have happened', 'setup', 0], ['It breaks', 'What went wrong', 'complication', 1], ['The fix', 'Working it out', 'turn', 2], ['It works', 'Show it', 'payoff', 3]] },
    { id:'challenge', name:'Challenge', pts:[[6, 28], [32, 18], [54, 33], [94, 6]], scenes:[
      ['The dare', 'Say what I have to do', 'promise', 0], ['First try', 'Go for it', 'rising', 1], ['The low point', 'Where I want to quit', 'complication', 2], ['Result', 'Win or lose', 'payoff', 3]] },
    { id:'before', name:'Before and after', pts:[[6, 33], [50, 33], [94, 7]], scenes:[
      ['Before', 'How it looks now', 'setup', 0], ['The work', 'Fast, hands and details', 'rising', 1], ['After', 'Same angle as before', 'payoff', 2]] },
    { id:'quiet', name:'Quiet day', pts:[[6, 22], [50, 18], [94, 22]], scenes:[
      ['One moment', 'Slow, natural sound', 'breather', 0], ['What it means', 'Talk to camera', 'reflection', 2]] }
  ].map(s => ({ ...s, scenes:s.scenes.map(([title, purpose, fn, at]) => ({ title, purpose, fn, at, setup:'talking' })) }));
  /* a week with a shape of its own: it opens, climbs, rests, and pays off */
  const STORY_WEEK = ['bme', 'rising', 'problem', 'quiet', 'challenge', 'rising', 'before'];

  async function mine(){
    let m = {};
    try { m = await Store.allMap('settings'); } catch(e){ return []; }
    return Object.keys(m).filter(k => k.startsWith(KEY) && m[k] && Array.isArray(m[k].scenes)).map(k => ({ ...m[k], own:true }))
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }
  const all = async () => BUILT_IN.concat(await mine());
  const get = async id => id ? (await all()).find(s => s.id === id) || null : null;
  /* a day you built, kept as a kind of day: its scenes and words, never the shots */
  async function saveFrom(act, name){
    const s = { id:rid('ds_'), name:str(name) || 'My day', createdAt:Date.now(),
      scenes:(act.beats || []).map(b => ({ title:str(b.title) || 'Scene', purpose:str(b.purpose), fn:b.fn || '', setup:b.setup || 'talking' })) };
    await Store.put('settings', s, KEY + s.id);
    return s;
  }
  const remove = id => Store.del('settings', KEY + id);

  /* ------------------------------------------------------------ the line */
  function points(s){
    if(s.pts) return { line:s.pts, dots:s.scenes.map(x => s.pts[x.at]) };
    const L = (global.Story && Story.LEVEL) || {}, n = s.scenes.length;
    const p = s.scenes.map((x, i) => [n < 2 ? 50 : Math.round(6 + 88 * i / (n - 1)), Math.round(36 - 31 * (L[x.fn] !== undefined ? L[x.fn] : .4))]);
    return { line:p, dots:p };
  }
  function curve(s, w, h){
    if(!s || !s.scenes || !s.scenes.length) return `<svg class="dst-line" width="${w}" height="${h}" viewBox="0 0 100 40" aria-hidden="true"><path d="M6 24H94" fill="none" stroke="#5A5446" stroke-width="2.4" stroke-dasharray="4 6" stroke-linecap="round"/></svg>`;
    const p = points(s);
    return `<svg class="dst-line" width="${w}" height="${h}" viewBox="0 0 100 40" aria-hidden="true"><path d="M${p.line.map(x => x.join(' ')).join('L')}" fill="none" stroke="#FB6900" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>${p.dots.map(d => `<circle cx="${d[0]}" cy="${d[1]}" r="3.6" fill="#EDE5D2"/>`).join('')}</svg>`;
  }

  /* ------------------------------------------------------------ filling a day */
  const isDay = a => /day\b/i.test(str(a && a.title)) || !!(a && a.story);
  const newBeat = (x, day) => ({ id:rid('b'), title:x.title, purpose:x.purpose || '', part:x.title, hint:x.purpose || '', ...(x.fn ? { fn:x.fn } : {}), setup:x.setup || 'talking',
    script:'', sourceId:null, shots:[], day:day == null ? null : day, at:null, done:false, clipId:null });
  /* its words are still the ones the app gave it */
  const plainWords = b => (/^(Sequence \d+|New scene|Scene \d*)$/.test(str(b.title)) || !str(b.title) || (b.part && str(b.title) === str(b.part)))
    && (!str(b.purpose) || (b.hint && str(b.purpose) === str(b.hint)));
  const worked = (b, task) => !!((b.shots || []).length || str(b.script) || b.clipId || b.at || b.done || b.place || b.page || b.sourceId || b.cover
    || (task && (task.view === 'done' || task.at || (task.subs || []).length || str(task.note))));

  /* the day's sequences told as this story. tasks: Map(taskId → task).
     Returns { beats, gone:[beats left out], renamed:[beats given new words] }. */
  function fit(act, story, tasks){
    const old = act.beats || [], t = b => b.taskId && tasks ? tasks.get(b.taskId) : null;
    const kept = [], gone = [], renamed = [];
    old.forEach((b, i) => { if(plainWords(b) && !worked(b, t(b))) gone.push(b); else kept.push({ b, at:old.length < 2 ? 0 : i / (old.length - 1) }); });
    const S = story.scenes, n = S.length, k = kept.length, beats = [];
    const give = (b, x) => {
      const o = { ...b };
      if(x){
        if(plainWords(b)){ o.title = x.title; o.purpose = x.purpose || ''; renamed.push(o); }
        o.part = x.title; o.hint = x.purpose || ''; if(x.fn) o.fn = x.fn; else delete o.fn;
      } else { delete o.part; delete o.hint; }
      return o;
    };
    if(k <= n){
      /* each of yours takes the nearest part, in the order they are in */
      let prev = -1; const slot = new Map();
      kept.forEach((x, i) => { prev = Math.min(Math.max(Math.round(x.at * (n - 1)), prev + 1), n - (k - i)); slot.set(prev, x.b); });
      S.forEach((x, j) => beats.push(slot.has(j) ? give(slot.get(j), x) : newBeat(x, act.day)));
    } else {
      const part = new Map(S.map((x, j) => [n < 2 ? 0 : Math.round(j * (k - 1) / (n - 1)), x]));
      kept.forEach((x, i) => beats.push(give(x.b, part.get(i))));
    }
    return { beats, gone, renamed };
  }

  async function apply(vlogId, actId, storyId){
    const story = await get(storyId), v = await Store.get('vlogs', vlogId), a = v && (v.acts || []).find(x => x.id === actId);
    if(!story || !a) return null;
    const was = JSON.parse(JSON.stringify({ beats:a.beats || [], story:a.story || null })), tasks = new Map();
    for(const b of a.beats || []) if(b.taskId){ const t = await Store.get('tasks', b.taskId).catch(() => null); if(t) tasks.set(b.taskId, JSON.parse(JSON.stringify(t))); }
    const r = fit(a, story, tasks);
    a.beats = r.beats; a.story = story.id;
    await Store.put('vlogs', v);
    /* an empty sequence already sent to your days goes from there too */
    const clear = async () => { for(const b of r.gone) if(tasks.has(b.taskId)) await Store.del('tasks', b.taskId); };
    await (global.Trash && Trash.hushed ? Trash.hushed(clear) : clear());
    for(const b of r.renamed) if(tasks.has(b.taskId)){ const t = await Store.get('tasks', b.taskId); await Store.put('tasks', { ...t, title:b.title, prog:b.purpose }); }
    if(Data.invalidate) Data.invalidate();
    return async () => {
      const w = await Store.get('vlogs', vlogId), x = w && (w.acts || []).find(y => y.id === actId);
      if(!x) return;
      x.beats = was.beats; if(was.story) x.story = was.story; else delete x.story;
      await Store.put('vlogs', w);
      for(const b of r.gone.concat(r.renamed)) if(tasks.has(b.taskId)) await Store.put('tasks', tasks.get(b.taskId));
      if(Data.invalidate) Data.invalidate();
    };
  }

  /* ------------------------------------------------------------ a new week */
  async function dayOf(week, k){ const d = new Date(await Data.weekStartOf(+week)); d.setDate(d.getDate() + k); return Data.dateToDay(d.getTime()); }
  async function dayAct(k, week, o){
    const day = week ? await dayOf(week, k) : null;
    const s = o && o.story ? await get(o.story) : null;
    if(s) return { id:rid('a'), title:DAYS[k], day, open:k === 0, story:s.id, beats:s.scenes.map(x => newBeat(x, day)) };
    const a = WeekDefault.acts([(o && o.layout) || WeekDefault.standard()[k]], rid)[0];
    a.title = DAYS[k]; a.day = day; a.open = k === 0; a.beats.forEach(b => { b.day = day; });
    return a;
  }
  async function makeWeek({ week, about, days }){
    const acts = [];
    for(let k = 0; k < 7; k++) acts.push(await dayAct(k, week, (days || [])[k]));
    const v = { id:rid('v'), title:`Week ${week}${str(about) ? ' — ' + str(about) : ''}`, premise:str(about), format:'weekly', length:'15', seriesId:null, week:+week, acts, createdAt:Date.now() };
    await Store.put('vlogs', v);
    if(Data.invalidate) Data.invalidate();
    return v;
  }
  /* what your default week has for a weekday, or null */
  const layoutFor = (def, k) => (def || []).find(a => str(a.title).toLowerCase() === DAYS[k].toLowerCase()) || null;
  const missing = v => { const have = new Set((v.acts || []).map(a => str(a.title).toLowerCase())); return DAYS.filter(d => !have.has(d.toLowerCase())); };
  async function addDays(vlogId){
    const v = await Store.get('vlogs', vlogId), def = await WeekDefault.get();
    v.acts = v.acts || [];
    const want = missing(v);
    for(const d of want){
      const k = DAYS.indexOf(d), a = await dayAct(k, v.week, { layout:layoutFor(def, k) });
      /* in its place in the week: before the first later day, else at the end */
      const i = v.acts.findIndex(x => { const j = DAYS.findIndex(y => y.toLowerCase() === str(x.title).toLowerCase()); return j > k; });
      v.acts.splice(i < 0 ? v.acts.length : i, 0, a);
    }
    await Store.put('vlogs', v); if(Data.invalidate) Data.invalidate();
    return want.length;
  }

  /* ------------------------------------------------------------ the sheets */
  async function pick(o){
    css();
    const list = await all(), own = list.filter(s => s.own);
    const row = s => `<div class="dst-row${s.id === o.current ? ' on' : ''}"><button class="dst-pick" data-story="${esc(s.id)}" aria-pressed="${s.id === o.current}">${curve(s, 76, 31)}<span><b>${esc(s.name)}</b><small>${esc(s.scenes.map(x => x.title).join(', '))}</small></span></button>${s.own ? `<button class="dst-x" data-drop="${esc(s.id)}" aria-label="Delete ${esc(s.name)}">×</button>` : ''}</div>`;
    const canSave = o.act && (o.act.beats || []).length;
    App.sheet(`<h2 style="margin:0 0 12px">${esc(o.title)}</h2>
      <div class="dst-list">${own.length ? `<h3 class="dst-h">Yours</h3>${own.map(row).join('')}<h3 class="dst-h">Built in</h3>` : ''}${BUILT_IN.map(row).join('')}</div>
      ${o.act ? '<p class="dst-note">Scenes you already filled in stay. Only the empty ones change.</p>' : ''}
      <div class="sheetcta">${canSave ? '<button class="btn-ghost" data-keep>Save this day as my own</button>' : ''}<button class="btn-ghost" data-no>Cancel</button></div>`, sh => sh.addEventListener('click', async e => {
      if(e.target.closest('[data-no]')) return App.closeSheet();
      if(e.target.closest('[data-keep]')) return keepSheet(o);
      const d = e.target.closest('[data-drop]');
      if(d){ const s = own.find(x => x.id === d.dataset.drop); if(!confirm(`Delete “${s.name}”? Days that use it keep their scenes.`)) return; await remove(s.id); App.closeSheet(); return setTimeout(() => pick(o), 260); }
      const p = e.target.closest('[data-story]');
      if(p){ App.closeSheet(); o.onPick(p.dataset.story); }
    }));
  }
  function keepSheet(o){
    App.closeSheet();
    setTimeout(() => App.sheet(`<h2 style="margin:0 0 12px">Save this kind of day</h2><div class="field"><label for="dst-n">What do you call it?</label><input id="dst-n" type="text" placeholder="Gym and grind day"></div>
      <p class="dst-note">Keeps the scenes in order with their names and descriptions. Not the shots.</p>
      <div class="sheetcta"><button class="btn-primary" data-ok>Save</button><button class="btn-ghost" data-no>Cancel</button></div>`, sh => {
      const i = sh.querySelector('#dst-n'); setTimeout(() => i.focus(), 60);
      const go = async () => { if(!i.value.trim()) return U.toast('Give it a name'); const s = await saveFrom(o.act, i.value); App.closeSheet(); if(o.onSaved) await o.onSaved(s); U.toast(`“${s.name}” is one of your kinds of day`); };
      i.addEventListener('keydown', e => { if(e.key === 'Enter') go(); });
      sh.addEventListener('click', e => { if(e.target.closest('[data-no]')) return App.closeSheet(); if(e.target.closest('[data-ok]')) go(); });
    }), 260);
  }

  /* a sequence from a template: yours, and the Library's with their frames */
  async function templates(o){
    const list = await SeqLib.all();
    let shotTpls = [];
    try { shotTpls = (await ShotTemplates.all()).filter(t => (t.shots || []).length); } catch(e){ shotTpls = []; }
    const n = c => `${c} shot${c === 1 ? '' : 's'}`;
    App.sheet(`
      <h2 style="margin:0 0 3px">Add to ${esc(o.title)}</h2>
      <p class="hintline" style="margin:0 0 14px">Start from a template, or an empty one you name yourself.</p>
      <div class="group compact" style="margin:0 0 12px;max-height:46vh;overflow-y:auto">
        ${list.map(t => `<button class="row" data-tpl="${esc(t.id)}"><span class="lbl">${esc(t.name)}<small>${n((t.shots || []).length)}${
          (global.Quarters && Quarters.setupOf) ? ' · ' + Quarters.setupOf(t.setup || 'talking').label : ''}</small></span>${U.ICON.chevR}</button>`).join('')}
      </div>
      ${shotTpls.length ? `<h3 class="pgh" style="margin:4px 0 6px">Shot templates, with frames</h3>
      <div class="group compact" style="margin:0 0 12px;max-height:30vh;overflow-y:auto">
        ${shotTpls.map(t => `<button class="row" data-stpl="${esc(t.id)}"><span class="lbl">${esc(t.name)}<small>${n(t.shots.length)} · ${t.shots.filter(x => x.item).length} with frames</small></span>${U.ICON.chevR}</button>`).join('')}
      </div>` : ''}
      <button class="btn-ghost" data-manage style="width:100%;margin:0 0 10px">Edit these templates</button>
      <div class="sheetcta"><button class="btn-ghost" data-blank>Empty sequence</button><button class="btn-ghost" data-cancel>Cancel</button></div>`, sheet => {
      sheet.addEventListener('click', async ev => {
        if(ev.target.closest('[data-cancel]')) return App.closeSheet();
        if(ev.target.closest('[data-manage]')){ App.closeSheet(); return Screens.push('seq-templates', { onChange:() => {} }); }
        if(ev.target.closest('[data-blank]')){ App.closeSheet(); return o.onBlank(); }
        const st = ev.target.closest('[data-stpl]'), sq = ev.target.closest('[data-tpl]');
        let b = null, name = '';
        if(st){
          const t = shotTpls.find(x => x.id === st.dataset.stpl);
          if(t){ name = t.name; b = { id:rid('b'), title:t.name, purpose:t.description || '', setup:'talking', script:'', sourceId:null,
            shots:t.shots.map(ShotList.fromTplShot), day:o.day ?? null, at:null, done:false, clipId:null }; }
        } else if(sq){
          const t = await SeqLib.get(sq.dataset.tpl);
          /* the day's date, so it is scheduled the moment it lands */
          if(t){ name = t.name; b = SeqLib.toSequence(t, o.day); b.day = o.day ?? null; }
        }
        if(!b) return;
        App.closeSheet(); await o.onAdd(b); U.toast(`${name} · ${n(b.shots.length)}`);
      });
    });
  }

  /* the bar on a day that shows its story and changes it */
  const bar = (act, story) => { css(); return `<button class="dst-bar" data-daystory="${esc(act.id)}">${curve(story, 70, 28)}<span><small>This day’s story</small><b>${esc(story ? story.name : act.story ? 'Your own' : 'Not picked yet')}</b></span><i>${story ? 'Change' : 'Pick one'}</i></button>`; };

  const RH = 'font-family:var(--display),sans-serif;font-weight:900';
  function css(){
    if(document.getElementById('dst-css')) return;
    const st = document.createElement('style'); st.id = 'dst-css';
    st.textContent = `
    .dst-line{display:block;flex:0 0 auto}
    .dst-list{max-height:56vh;overflow-y:auto;margin:0 0 12px;color-scheme:dark}
    .dst-h{margin:12px 0 8px;${RH};font-size:15px;color:var(--cream)}.dst-h:first-child{margin-top:0}
    .dst-row{display:flex;margin:0 0 8px;border:2px solid var(--line);border-radius:var(--r);background:var(--bg)}
    .dst-row.on{border-color:var(--orange)}
    .dst-pick{flex:1;min-width:0;display:flex;align-items:center;gap:14px;min-height:64px;padding:8px 12px;border:0;background:none;color:var(--cream);font:inherit;text-align:left;cursor:pointer}
    .dst-pick span,.dst-bar span,.dst-day span{flex:1;min-width:0}
    .dst-pick b{display:block;font-size:16px;line-height:1.25}.dst-pick small{display:block;margin-top:2px;font-size:13px;line-height:1.35;color:#B5AF9F}
    .dst-x{flex:0 0 44px;border:0;background:none;color:#B5AF9F;font-size:22px;cursor:pointer}
    .dst-note{margin:0 0 12px;font-size:13.5px;line-height:1.45;color:#B5AF9F}
    .dst-bar{display:flex;align-items:center;gap:12px;width:100%;max-width:460px;min-height:52px;box-sizing:border-box;margin:0 0 14px;padding:6px 12px;border:1px solid #454036;border-radius:var(--r);background:var(--surface-2);color:var(--cream);font:inherit;text-align:left;cursor:pointer}
    .dst-bar small{display:block;font-size:13px;color:#B5AF9F}.dst-bar b{display:block;font-size:15px;line-height:1.25}.dst-bar i{font-style:normal;font-size:14px;color:#FDB37E;white-space:nowrap}
    .dst-pick:focus-visible,.dst-bar:focus-visible,.dst-day:focus-visible,.dst-x:focus-visible{outline:2px solid var(--orange);outline-offset:2px}
    @media (hover:hover){ .dst-bar:hover,.dst-row:hover{border-color:var(--orange)} }
    .dsn{max-width:760px;width:100%;margin:0 auto}
    .dsn-week{display:flex;align-items:center;gap:8px;margin:14px 0 4px}.dsn-week b{flex:1;min-width:0;font-size:16px}.dsn-week .btn-sm{width:46px;height:44px;justify-content:center;font-size:20px}
    .dsn-taken{margin:0 0 8px;font-size:14px;line-height:1.4;color:var(--amber)}
    .dsn-seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:0 0 8px}
    .dsn-seg button{min-height:48px;padding:4px 6px;border:1px solid #454036;border-radius:var(--r);background:var(--surface-1);color:var(--cream);font:inherit;font-weight:700;cursor:pointer}
    .dsn-seg [aria-pressed="true"]{background:var(--cream);color:#151515}
    .dst-day{display:flex;align-items:center;gap:12px;width:100%;min-height:58px;padding:5px 4px;border:0;border-bottom:1px solid var(--line);background:none;color:var(--cream);font:inherit;text-align:left;cursor:pointer}
    .dst-day em{flex:0 0 40px;font-style:normal;${RH};font-size:16px}.dst-day b{display:block;font-size:15.5px;line-height:1.25}.dst-day small{display:block;font-size:13px;color:#B5AF9F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dst-day svg:last-child{width:16px;height:16px;flex:0 0 16px}`;
    document.head.appendChild(st);
  }

  global.DayStory = { BUILT_IN, STORY_WEEK, DAYS, all, get, saveFrom, remove, fit, apply, makeWeek, missing, addDays, layoutFor, isDay, curve, bar, pick, templates, css };
})(window);
