/* Grab button — a one-click Chrome bookmark (bookmarklet) that does what
   "Pull my saves" does, right in the browser you're already looking at.

   On your Facebook Saved page, Instagram Saved page or TikTok Favorites tab,
   click the bookmark: a small box opens in the corner, the page scrolls down
   the list by itself and every video/post link is kept as it goes past
   (these lists drop rows as they scroll). At the bottom it stops and offers
   Copy links and Download file; then Swipe → Import → Your saves → paste
   (or pick the .txt). Stop keeps what it found so far.

   Built for strict pages: no innerHTML (Facebook enforces Trusted Types),
   nothing sent anywhere, nothing kept after the box is closed.

   GrabButton.href  the javascript: link to drag to the bookmarks bar
   GrabButton.run   the function itself (tests call it on a page)          */
(function(global){

  function run(){
    var ID = '__cs4grab';
    var old = document.getElementById(ID);
    if (old) { if (old.__stop) old.__stop(); return; }

    var MAIN = document.querySelector('[role=main]') || document.querySelector('main') || document.body;
    var KEEP = /\/(reel|reels|videos|watch|posts|permalink\.php|story\.php|share\/[rvp]|p|tv)\/|[?&]v=\d|\/video\/\d{6,}/;
    var site = (location.hostname.replace(/^(www|m|web)\./, '').split('.')[0] || 'page');
    var found = new Map();
    var stopped = false, done = false;

    function clean(href){
      var u;
      try { u = new URL(href, location.href); } catch (e) { return ''; }
      if (!/^https?:$/.test(u.protocol)) return '';
      var v = u.searchParams.get('v');
      u.search = v ? '?v=' + v : '';
      u.hash = '';
      return u.href;
    }
    /* the card a link sits in: climb while no other saved link joins in */
    function cardOf(a, u){
      var el = a, best = a;
      for (var k = 0; k < 10; k++) {
        el = el.parentElement;
        if (!el || el === MAIN || el === document.body) break;
        var other = false, as = el.querySelectorAll('a[href]');
        for (var j = 0; j < as.length; j++) {
          var v = clean(as[j].getAttribute('href'));
          if (v && v !== u && KEEP.test(v) && !/\/saved\b|\/collections?\b/.test(v)) { other = true; break; }
        }
        if (other) break;
        best = el;
      }
      return best;
    }
    var JUNK = /^((\d{1,2}:)?\d{1,2}:\d{2}|[\d.,]+\s*[KMB]?|add to collection|saved from .*|share|more|remove|unsave|see more|play|pause|mute|unmute|(reels?|videos?|posts?|links?|photos?)\s*[•·].*|(reels?|videos?|posts?|photos?))$/i;
    /* what the card shows: title, creator, picture */
    function details(card){
      var d = { title:'', author:'', image:'' };
      var lines = String(card.innerText || '').split('\n').map(function(x){ return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
      for (var i = 0; i < lines.length; i++) {
        var m = /^saved from (.+?)['’]s (post|video|reel|photo|story)/i.exec(lines[i]) || /^(?:reels?|videos?|posts?|photos?)\s*[•·]\s*(.+)$/i.exec(lines[i]);
        if (m && !d.author) d.author = m[1].trim();
        if (!d.title && lines[i].length >= 8 && !JUNK.test(lines[i])) d.title = lines[i];
      }
      var imgs = card.querySelectorAll('img'), area = 0, alt = '';
      for (var n = 0; n < imgs.length; n++) {
        var im = imgs[n], src = im.currentSrc || im.src || '';
        if (!/^https:/.test(src)) continue;
        var w = im.naturalWidth || im.width || 0, h = im.naturalHeight || im.height || 0;
        if (w * h > area && w >= 60 && h >= 60) { area = w * h; d.image = src; alt = im.alt || ''; }
      }
      /* Instagram and TikTok grids: the caption is the picture's alt text */
      alt = alt.replace(/\s+/g, ' ').trim();
      var tt = / created by ([^\s].*?) with /i.exec(alt);
      if (tt && !d.author) d.author = tt[1];
      alt = alt.replace(/ created by .*$/i, '').replace(/^(photo|video) (by|shared by) [^.]+?\.\s*/i, '').replace(/^may be .*$/i, '');
      if (!d.title && alt.length >= 8) d.title = alt;
      if (d.title.length > 160) d.title = d.title.slice(0, 159).replace(/\s+\S*$/, '') + '…';
      return d;
    }
    function look(){
      var as = MAIN.querySelectorAll('a[href]');
      for (var i = 0; i < as.length; i++) {
        var a = as[i];
        if (a.closest('nav,[role=navigation],header,#' + ID)) continue;
        var u = clean(a.getAttribute('href'));
        if (!u || /\/saved\b|\/collections?\b/.test(u) || !KEEP.test(u)) continue;
        var had = found.get(u);
        if (had && had.title && had.image) continue;
        var d = details(cardOf(a, u));
        if (!had) found.set(u, d);
        else { if (!had.title) had.title = d.title; if (!had.author) had.author = d.author; if (!had.image) had.image = d.image; }
      }
    }

    /* the box in the corner */
    var box = document.createElement('div');
    box.id = ID;
    box.setAttribute('style', 'position:fixed;top:16px;right:16px;z-index:2147483647;width:280px;padding:14px 16px;' +
      'background:#16130f;color:#f3ead8;border:1px solid #ff6a00;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.45);' +
      'font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif');
    var head = document.createElement('div');
    head.setAttribute('style', 'font-weight:700;margin-bottom:4px');
    head.textContent = 'Grabbing saved links…';
    var count = document.createElement('div');
    count.setAttribute('style', 'font-size:28px;font-weight:800;color:#ff8a2b');
    count.textContent = '0';
    var note = document.createElement('div');
    note.setAttribute('style', 'font-size:12px;color:#b9ad97;margin-bottom:10px');
    note.textContent = 'Scrolling down your list — leave this tab open.';
    var row = document.createElement('div');
    row.setAttribute('style', 'display:flex;gap:6px;flex-wrap:wrap');
    function btn(label, main){
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('style', 'cursor:pointer;padding:7px 11px;border-radius:8px;font:600 13px system-ui,sans-serif;' +
        (main ? 'background:#ff6a00;color:#fff;border:0' : 'background:transparent;color:#f3ead8;border:1px solid #5a4f40'));
      return b;
    }
    var stopB = btn('Stop', false), copyB = btn('Copy links', true), dlB = btn('Download file', false), closeB = btn('Close', false);
    dlB.style.display = closeB.style.display = 'none';
    row.appendChild(stopB); row.appendChild(copyB); row.appendChild(dlB); row.appendChild(closeB);
    box.appendChild(head); box.appendChild(count); box.appendChild(note); box.appendChild(row);
    document.body.appendChild(box);

    var text = function(){
      var items = [];
      found.forEach(function(d, u){ items.push({ url:u, title:d.title, author:d.author, image:d.image }); });
      return JSON.stringify({ cs4grab:1, site:site, items:items });
    };
    stopB.onclick = function(){ stopped = true; note.textContent = 'Stopping — keeping what it found…'; };
    box.__stop = stopB.onclick;
    copyB.onclick = function(){
      var t = text();
      var ok = function(){ copyB.textContent = 'Copied ' + found.size + ' ✓'; setTimeout(function(){ if (!done) copyB.textContent = 'Copy ' + found.size + ' so far'; }, 2500); note.textContent = 'Now: Creator Studio → Swipe → Import → Your saves → paste.'; };
      var fallback = function(){
        var ta = document.createElement('textarea');
        ta.value = t; ta.setAttribute('style', 'position:fixed;left:-9999px');
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); ok(); } catch (e) { note.textContent = 'Copy failed — use Download file'; }
        ta.remove();
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, fallback); else fallback();
    };
    dlB.onclick = function(){
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text()], { type: 'application/json' }));
      a.download = site + '-saved.json';
      document.body.appendChild(a); a.click(); a.remove();
      note.textContent = 'Saved to Downloads. Swipe → Import → Your saves → pick the file.';
    };
    closeB.onclick = function(){ box.remove(); };

    function finish(){
      done = true;
      head.textContent = (stopped ? 'Stopped — ' : 'Done — ') + found.size + ' link' + (found.size === 1 ? '' : 's');
      note.textContent = found.size ? 'Copy them, or save them as a file.' : 'No video links found on this page. Open your Saved page (or TikTok Favorites tab) and click again.';
      stopB.style.display = 'none';
      copyB.textContent = 'Copy links';
      copyB.style.display = dlB.style.display = found.size ? '' : 'none';
      closeB.style.display = '';
      box.__stop = function(){ box.remove(); };
    }

    var last = -1, same = 0, i = 0;
    (function step(){
      if (stopped || i++ > 3000) return finish();
      look();
      count.textContent = String(found.size);
      if (!done && copyB.textContent.indexOf('✓') < 0) copyB.textContent = 'Copy ' + found.size + ' so far';
      window.scrollBy(0, Math.round(window.innerHeight * 0.9));
      setTimeout(function(){
        look();
        count.textContent = String(found.size);
        var bottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 10;
        if (bottom && found.size === last) { if (++same >= 8) return finish(); } else same = 0;
        last = found.size;
        step();
      }, 1300);
    })();
  }

  const src = '(' + run.toString() + ')()';
  const api = { run, src, href: 'javascript:' + encodeURIComponent(src) };
  global.GrabButton = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
