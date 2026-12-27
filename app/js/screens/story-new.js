/* A new vlog, from the Storyboard: what the week is about, which week, and the
   story each of its 7 days tells. Makes the same episode the Vlog section does,
   and opens its storyboard.

     Screens.push('story-new', { onChange }) */
(function(){
  const esc = s => U.esc(s), str = v => String(v == null ? '' : v).trim();

  async function mount(el, params){
    DayStory.css();
    const D = DayStory.DAYS, list = ((await Store.all('vlogs')).values || []), def = await WeekDefault.get(), first = await Data.currentWeek().catch(() => 1);
    const holder = n => list.find(v => +v.week === n);
    const S = params._st = params._st || { about:'', week:0, start:'mine', over:{} };
    if(!S.week){ S.week = Math.max(1, first); while(holder(S.week)) S.week++; }
    let label = '', shapes = [];
    /* a day: its kind, or what your default week has for it */
    const dayAt = k => S.over[k] || (S.start === 'mine' ? null : S.start === 'same' ? S.same || 'bme' : DayStory.STORY_WEEK[k]);
    const layout = k => DayStory.layoutFor(def, k) || (def ? { title:D[k], beats:[] } : WeekDefault.standard()[k]);
    const plan = () => D.map((d, k) => { const id = dayAt(k); if(id) return { story:id }; const l = layout(k); return { layout:l }; });

    async function draw(){
      if(!el.isConnected && el.innerHTML) return;
      shapes = await DayStory.all();
      label = (await Data.weekDates(S.week)).label;
      const had = el.querySelector('.view'), y = had ? had.scrollTop : 0, h = holder(S.week);
      const rows = D.map((d, k) => {
        const id = dayAt(k), l = id ? null : layout(k), s = shapes.find(x => x.id === (id || l.story));
        const scenes = l ? l.beats.map(b => b.title) : s.scenes.map(x => x.title);
        return `<button class="dst-day" data-day="${k}" aria-label="${d}, ${esc(s ? s.name : 'your week')}. Change"><em>${d.slice(0, 3)}</em>${DayStory.curve(s, 64, 26)}<span><b>${esc(s ? s.name : scenes.length ? `${scenes.length} scene${scenes.length === 1 ? '' : 's'}` : 'Empty')}</b><small>${esc(scenes.join(', ') || 'Add scenes on the storyboard')}</small></span>${U.ICON.chevR}</button>`; }).join('');
      el.innerHTML = Screens.bar({ kicker:'New vlog', title:'Week ' + S.week }) + `
        <div class="view"><div class="dsn">
          <div class="field" style="margin:0"><label for="dsn-a">What is this week about?</label><input id="dsn-a" type="text" value="${esc(S.about)}" placeholder="Creativity"></div>
          <div class="dsn-week"><b>${esc(label)}</b><button class="btn-sm" data-wk="-1" aria-label="The week before" ${S.week < 2 ? 'disabled' : ''}>‹</button><button class="btn-sm" data-wk="1" aria-label="The week after">›</button></div>
          ${h ? `<p class="dsn-taken">Week ${S.week} already has “${esc(h.title || 'a vlog')}”. <button class="stg-link" data-open="${esc(h.id)}">Open its storyboard</button></p>` : ''}
          <h3 class="pgh">Start the days from</h3>
          <div class="dsn-seg">${[['mine', 'My week'], ['story', 'Story week'], ['same', 'All the same']].map(([k, n]) => `<button data-start="${k}" aria-pressed="${S.start === k}">${n}</button>`).join('')}</div>
          ${rows}
        </div></div>
        <div class="sd-foot"><button class="btn-primary" data-make>Make the 7 days</button></div>`;
      const v = el.querySelector('.view'); if(v) v.scrollTop = y;
    }
    el.addEventListener('input', e => { if(e.target.id === 'dsn-a') S.about = e.target.value; });
    let busy = false;
    el.addEventListener('click', async e => {
      const w = e.target.closest('[data-wk]'), s = e.target.closest('[data-start]'), d = e.target.closest('[data-day]'), o = e.target.closest('[data-open]');
      if(w){ S.week = Math.max(1, S.week + +w.dataset.wk); return draw(); }
      if(s){ S.start = s.dataset.start; S.over = {}; return draw(); }
      const leaveTo = id => { Screens.pop(); setTimeout(() => { if(params.onChange) params.onChange(); Screens.push('story-page', { vlogId:id, onChange:params.onChange || (() => {}) }); }, 280); };
      if(o) return leaveTo(o.dataset.open);
      if(d){ const k = +d.dataset.day, same = S.start === 'same';
        return DayStory.pick({ title:same ? 'Every day’s story' : D[k] + '’s story', current:dayAt(k) || layout(k).story, onPick:id => { if(same) S.same = id; else S.over[k] = id; draw(); } }); }
      if(e.target.closest('[data-make]') && !busy){
        busy = true;
        try { const v = await DayStory.makeWeek({ week:S.week, about:str(S.about), days:plan() }); leaveTo(v.id); }
        catch(err){ busy = false; console.error('new vlog', err); U.toast('That didn’t save. ' + (err.message || err)); }
      }
    });
    await draw();
  }
  Screens.register('story-new', mount);
})();
