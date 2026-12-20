/* Production — every video's shoot, edit and post days on one timeline, how
   many are at each stage, and what's due next (Kris, 20 Dec 2026). Reads the
   videos' schedules (schedule.js); tap a bar or a deadline to open the video.
   The same three are home-screen widgets (CSWidgetGantt/Stages/Due). Opened
   from the Month tab's Timeline, or cs4://go/production. */
(function(global){
  const esc = s => U.esc(s);
  const STAGE = [['plan', 'Plan', '#B3B3B3'], ['shoot', 'Shoot', '#FB6900'], ['edit', 'Edit', '#85B7EB'], ['post', 'Post', '#ED93B1']];

  function css(){
    if(document.getElementById('prod-css')) return;
    const st = document.createElement('style'); st.id = 'prod-css';
    st.textContent = `
    .pd-card{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:14px;margin:0 0 14px}
    .pd-k{font-family:var(--display),sans-serif;font-weight:900;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--orange);margin:0 0 10px;display:flex;justify-content:space-between;align-items:center}
    .pd-k span{color:var(--muted);letter-spacing:0;font-family:inherit;font-weight:400;text-transform:none;font-size:12px}
    .pd-g{display:grid;grid-template-columns:96px minmax(0,1fr);row-gap:8px;align-items:center}
    .pd-days,.pd-bar{display:grid;grid-template-columns:repeat(14,minmax(0,1fr));gap:2px}
    .pd-days span{font-size:10px;color:var(--muted);text-align:center}
    .pd-days span.td{color:var(--orange);font-weight:700}
    .pd-name{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:8px;background:none;border:none;color:var(--cream);text-align:left;cursor:pointer;padding-left:0}
    .pd-bar{height:16px;position:relative;cursor:pointer}
    .pd-bar i{border-radius:3px;background:var(--surface-2)}
    .pd-bar i.td{outline:1.5px solid var(--cream);outline-offset:-1.5px}
    .pd-legend{display:flex;gap:12px;margin-top:10px;font-size:12px;color:var(--muted);flex-wrap:wrap}
    .pd-legend b{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px}
    .pd-st{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .pd-s{background:var(--surface-2);border-radius:12px;padding:10px 12px}
    .pd-s b{display:block;font-size:24px}
    .pd-s span{font-size:12px;color:var(--muted)}
    .pd-due{display:flex;align-items:center;gap:10px;width:100%;padding:10px 2px;border:none;border-top:1px solid var(--line);background:none;color:var(--cream);text-align:left;cursor:pointer}
    .pd-due:first-of-type{border-top:none}
    .pd-due .t{flex:1;min-width:0}
    .pd-due .t b{display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .pd-due .t small{font-size:12px;color:var(--muted)}
    .pd-due .n{font-weight:700;font-size:14px}
    .pd-empty{color:var(--muted);font-size:14px;margin:4px 0}`;
    document.head.appendChild(st);
  }

  const dayWord = n => n <= 0 ? 'Today' : n === 1 ? '1d' : n + 'd';
  const dueColor = n => n <= 2 ? 'var(--red, #E24B4A)' : n <= 5 ? 'var(--orange)' : 'var(--muted)';
  const open = link => { if(global.Shortcuts && Shortcuts.handle) Shortcuts.handle(link); };

  async function mount(el, params){
    css();
    const embedded = params && params.embedded;
    let from = Schedule.sundayOf(Schedule.todayIso());
    async function draw(){
      const P = await Schedule.production(from, 14);
      const days = [...Array(14).keys()].map(i => Schedule.addDays(from, i));
      const fmt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month:'short', day:'numeric' }); };
      const rows = P.timeline.map(x => `
        <button class="pd-name" data-plink="${esc(x.link)}">${esc(x.title)}</button>
        <div class="pd-bar" data-plink="${esc(x.link)}" aria-label="${esc(x.title)}">${days.map(d => {
          const ty = x.days[d];
          return `<i class="${d === P.today ? 'td' : ''}" style="${ty ? `background:${Schedule.COLOR[ty]}` : ''}" title="${ty ? Schedule.LABEL[ty] + ' ' + d : ''}"></i>`;
        }).join('')}</div>`).join('');
      const tot = Object.values(P.stages).reduce((a, b) => a + b, 0);
      el.querySelector('#pdBody').innerHTML = `
        <div class="pd-card">
          <div class="pd-k">Timeline <span>
            <button class="btn-sm" data-pnav="-7" aria-label="Earlier">‹</button>
            ${fmt(from)} – ${fmt(days[13])}
            <button class="btn-sm" data-pnav="7" aria-label="Later">›</button></span></div>
          ${P.timeline.length ? `<div class="pd-g"><span></span><div class="pd-days">${days.map(d => {
            const [y, m, dd] = d.split('-').map(Number);
            return `<span class="${d === P.today ? 'td' : ''}">${'SMTWTFS'[new Date(y, m - 1, dd).getDay()]}<br>${dd}</span>`; }).join('')}</div>${rows}</div>`
            : '<p class="pd-empty">Nothing scheduled these two weeks. Give a video shoot, edit and post days in its Schedule section.</p>'}
          <div class="pd-legend">${['film', 'edit', 'post'].map(t => `<span><b style="background:${Schedule.COLOR[t]}"></b>${Schedule.LABEL[t]}</span>`).join('')}</div>
        </div>
        <div class="pd-card">
          <div class="pd-k">Pipeline <span>${tot} video${tot === 1 ? '' : 's'} on the go</span></div>
          <div class="pd-st">${STAGE.map(([k, l, c]) => `<div class="pd-s"><b style="color:${c}">${P.stages[k]}</b><span>${l}</span></div>`).join('')}</div>
        </div>
        <div class="pd-card">
          <div class="pd-k">Due next <span>by post day</span></div>
          ${P.due.length ? P.due.slice(0, 8).map(x => `
            <button class="pd-due" data-plink="${esc(x.link)}"><span class="t"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span>
              <span class="n" style="color:${dueColor(x.inDays)}">${dayWord(x.inDays)}</span></button>`).join('')
            : '<p class="pd-empty">No post days coming up.</p>'}
        </div>`;
    }
    el.innerHTML = (embedded ? '' : Screens.bar({ kicker:'Creator studio', title:'Production' })) +
      `<div class="view"><div id="pdBody"><p class="pd-empty">Loading…</p></div></div>`;
    el.addEventListener('click', e => {
      const n = e.target.closest('[data-pnav]');
      if(n){ from = Schedule.addDays(from, +n.dataset.pnav); draw(); return; }
      const l = e.target.closest('[data-plink]');
      if(l) open(l.dataset.plink);
    });
    await draw();
  }

  Screens.register('production', mount);
})(window);
