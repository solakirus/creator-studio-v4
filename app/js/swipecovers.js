/* Swipe covers from the video itself (Kris, 2026-12-02).

   Facebook and Instagram don't hand out pictures for saved posts (the data
   download has none, the lookups come back empty, and the picture addresses
   die after a few days). So the laptop/Mint app makes its own: for every swipe
   without one it fetches only the first few seconds of the video (signed in,
   through the grabber — CS3Lib.coverGrab) and keeps
     - a still from about the first second → 'swipe-thumb' (the card's picture)
     - the first 3 seconds as a small silent mp4 → 'swipe-preview' (plays on
       the card: on hover with a mouse, once as it scrolls into view on a phone)
   Both are synced, so the phone and the iPad get them too.

   It runs by itself whenever the desktop app is open: a while after start,
   again every 30 minutes, and right after an import. One video at a time with
   a pause in between, newest swipes and those with no picture at all first.
   A video that fails is tried again later (at most 3 times, then left alone);
   a photo post gets its own picture and no preview.

   SwipeCovers.run() / .status() / .stop(); event 'cs-swipe-cover' {id}. */
(function(global){
  const can = () => !!(global.CS3Lib && CS3Lib.coverGrab);
  const VIDEO = /(facebook\.com|fb\.watch|instagram\.com|tiktok\.com|tiktokv\.com|youtube\.com|youtu\.be)/i;
  const GAP = 4000, START_AFTER = 20000, EVERY = 30 * 60 * 1000;
  const MAX_TRIES = 3, RETRY_AFTER = 6 * 3600 * 1000;
  /* two desktops open at once: each takes a swipe for itself for a while */
  const CLAIM = 10 * 60 * 1000;
  const me = (() => { try { let id = localStorage.getItem('cs4-cover-me'); if(!id){ id = 'c' + Math.random().toString(36).slice(2, 9); localStorage.setItem('cs4-cover-me', id); } return id; } catch(e){ return 'c' + Math.random().toString(36).slice(2, 9); } })();

  const st = { running:false, stop:false, done:0, got:0, left:0, current:'', last:'' };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function wanted(s, hasThumb, hasPrev, now){
    if(!s || !s.url || !VIDEO.test(s.url)) return false;
    const c = s.cover || {};
    if(c.photo) return !hasThumb;                          /* a photo post: its picture is all there is */
    if(hasThumb && hasPrev) return false;
    if((c.tries || 0) >= MAX_TRIES) return false;
    if(c.failedAt && now - c.failedAt < RETRY_AFTER) return false;
    if(c.by && c.by !== me && c.claimedAt && now - c.claimedAt < CLAIM) return false;
    return true;
  }

  async function todo(){
    const now = Date.now();
    const [swipes, thumbs, prevs] = await Promise.all([
      Store.all('swipes').then(r => r.values), Store.keys('swipe-thumb'), Store.keys('swipe-preview')]);
    const T = new Set(thumbs), P = new Set(prevs);
    return swipes.filter(s => wanted(s, T.has(s.id), P.has(s.id), now))
      /* no picture at all first, then newest */
      .sort((a, b) => (T.has(a.id) - T.has(b.id)) || ((b.savedAt || b.createdAt || 0) - (a.savedAt || a.createdAt || 0)))
      .map(s => s.id);
  }

  const toBlob = (d, type) => d ? new Blob([d instanceof Uint8Array ? d : new Uint8Array(d)], { type }) : null;

  async function one(id){
    let s = await Store.get('swipes', id);
    if(!s) return false;
    const hasThumb = !!(await Store.get('swipe-thumb', id));
    s.cover = { ...(s.cover || {}), by: me, claimedAt: Date.now() };
    await Store.put('swipes', s);
    let r;
    try { r = await CS3Lib.coverGrab({ url: s.url }); } catch(e){ r = { ok:false, why: e.message }; }
    if(r && r.busy){ await sleep(15000); return null; }      /* another grab is running: come back to it */
    s = await Store.get('swipes', id) || s;
    const c = { ...(s.cover || {}) };
    delete c.by; delete c.claimedAt;
    let got = false;
    if(r && r.ok){
      const still = toBlob(r.still, 'image/jpeg');
      if(still && !hasThumb){ await Store.put('swipe-thumb', still, id); got = true; }
      const prev = toBlob(r.preview, 'video/mp4');
      if(prev){ await Store.put('swipe-preview', prev, id); got = true; }
      c.from = r.photo ? 'photo' : 'video'; c.at = Date.now();
      if(r.photo) c.photo = true;
      delete c.failedAt; delete c.why;
    } else {
      c.tries = (c.tries || 0) + 1; c.failedAt = Date.now(); c.why = String((r && r.why) || '').slice(0, 140);
      st.last = c.why;
    }
    s.cover = c;
    await Store.put('swipes', s);
    if(got) try { global.dispatchEvent(new CustomEvent('cs-swipe-cover', { detail:{ id } })); } catch(e){}
    return got;
  }

  async function run(){
    if(!can() || st.running) return;
    st.running = true; st.stop = false;
    try {
      let list = await todo();
      st.left = list.length;
      while(list.length && !st.stop){
        const id = list.shift();
        st.current = id;
        const got = await one(id).catch(() => false);
        if(got === null){ list.push(id); continue; }
        st.done++; if(got) st.got++;
        st.left = list.length;
        try { global.dispatchEvent(new CustomEvent('cs-swipe-covers', { detail: status() })); } catch(e){}
        await sleep(GAP);
      }
    } finally { st.running = false; st.current = ''; }
  }

  function status(){ return { running: st.running, done: st.done, got: st.got, left: st.left, last: st.last }; }
  function stop(){ st.stop = true; }

  /* by itself on the laptop/Mint app */
  function start(){
    if(!can() || global.__noCoverAuto) return;
    setTimeout(run, START_AFTER);
    setInterval(run, EVERY);
    global.addEventListener('cs-swipes-added', () => setTimeout(run, 3000));
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  global.SwipeCovers = { run, status, stop, wanted, todo, VIDEO };
})(window);
