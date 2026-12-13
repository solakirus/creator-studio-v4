/* Folder suggestions for a swipe — Quick sort's ✨ row (Kris, 13 Dec 2026,
   after losing a morning of sorting: make re-sorting mostly one tap).

   Three things point at a folder, strongest first:
     1. the creator: where their other swipes went
     2. words: titles, notes and tags of the swipes already in each folder
     3. the folder's own name, its parent's, and a starter list of words for
        common topics (stretch, hips, lower back → Mobility; transition,
        capcut → Transitions…), so it helps before anything is filed

     const m = FolderSuggest.model(swipes, folders)    folders: SwipeFolders.tree()
     FolderSuggest.suggest(m, swipe, 3)                 [{ id, score, why }]
     FolderSuggest.learn(m, swipe, folderId)            as you file

   The most specific folder wins: when a subfolder and its parent both fit,
   only the subfolder is offered. */
(function(global){
  const STOP = new Set(('the a an and or but of to in on for with at by from is are was be this that these those it its i me my you your we our ' +
    'how what why when who do does did not no yes so if just get got make made new day days today video reel reels post tiktok instagram ' +
    'youtube shorts short follow like comment share save link bio part one two more most best top tip tips way ways here there all can will').split(' '));

  function stem(w){
    w = w.toLowerCase();
    if(w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
    else if(w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
    else if(w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) w = w.slice(0, -2);
    else if(w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if(w.length > 6 && w.endsWith('ity')) w = w.slice(0, -3);
    return w;
  }
  function words(text){
    const out = [];
    String(text || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
      .replace(/https?:\/\/\S+/g, ' ').split(/[^a-z0-9äöüß]+/).forEach(w => {
        if(w.length < 2 || STOP.has(w) || /^\d+$/.test(w)) return;
        out.push(stem(w));
      });
    return out;
  }

  /* starter words, by a word a folder's name might contain */
  const TOPICS = {
    mobility: 'mobility stretch stretching flexibility flexible yoga hip hips hamstring hamstrings spine posture loosen limber warmup recovery foam roll pigeon',
    stretch: 'stretch stretching flexibility yoga mobility hip hamstring loosen',
    back: 'back lower lumbar spine sciatica posture pain disc',
    strength: 'strength strong lift lifting gym workout squat deadlift bench press pull push row curl muscle hypertrophy weight dumbbell kettlebell barbell glute',
    leg: 'leg legs squat lunge glute quad hamstring calf',
    upper: 'chest shoulder arm bicep tricep lat push pull pushup pullup',
    core: 'core ab abs plank oblique',
    agility: 'agility speed quick footwork ladder plyo plyometric jump sprint explosive athletic',
    cardio: 'cardio run running hiit conditioning endurance',
    fitness: 'fitness workout exercise gym train training athlete',
    transition: 'transition transitions cut cuts edit capcut premiere davinci seamless match whip',
    effect: 'effect effects vfx capcut premiere aftereffects after effects edit glitch',
    edit: 'edit editing capcut premiere davinci resolve cut timeline',
    film: 'film filmmaking cinematic camera shot lens gimbal broll b-roll lighting color grade lut drone',
    camera: 'camera lens gimbal shot angle cinematic drone',
    motivation: 'motivation motivate discipline mindset grind hustle success goal consistency focus confidence speech',
    mindset: 'mindset discipline motivation focus confidence habit',
    family: 'family kid kids daughter son child parent parenting dad father mom',
    parent: 'parent parenting kid kids daughter son child dad',
    food: 'food recipe cook cooking meal prep protein eat healthy kitchen',
    recipe: 'recipe cook cooking meal prep kitchen',
    nutrition: 'nutrition protein calorie meal healthy diet',
    design: 'design ui ux figma app website web layout',
    car: 'car cars engine mechanic drift repair diagnose truck',
    music: 'music beat producer production dj rap song studio',
    money: 'money invest investing stock budget finance income',
    home: 'home house diy garden yard tool repair build'
  };
  const TOPIC_STEMS = Object.fromEntries(Object.entries(TOPICS).map(([k, v]) => [stem(k), new Set(v.split(' ').map(stem))]));

  function swipeText(s){ return [s.title && !/^untitled swipe$/i.test(s.title) ? s.title : '', s.note, s.why, (s.tags || []).join(' ')].join(' '); }

  function model(swipes, folders){
    const m = { folders: folders || [], byAuthor: new Map(), byWord: new Map(), docs: new Map(), vocab: new Map(), parent: new Map() };
    /* parents from the tree's order and depth */
    const stack = [];
    for(const f of m.folders){ stack.length = f.depth || 0; m.parent.set(f.id, (f.depth ? stack[f.depth - 1] : null) || f.parent || null); stack[f.depth || 0] = f.id; }
    /* each folder's own words: its name, its parent's, and their topics */
    for(const f of m.folders){
      const v = new Set();
      const own = words(f.name);
      const up = m.parent.get(f.id) ? words((m.folders.find(x => x.id === m.parent.get(f.id)) || {}).name) : [];
      own.forEach(w => { v.add(w); (TOPIC_STEMS[w] || []).forEach(x => v.add(x)); });
      m.vocab.set(f.id, { own: v, up: new Set(up) });
    }
    for(const s of swipes || []) for(const fid of (s.folders || [])) learn(m, s, fid);
    return m;
  }

  function learn(m, s, fid){
    if(!s || !fid) return;
    const a = String(s.author || '').toLowerCase().replace(/^@/, '');
    if(a){ if(!m.byAuthor.has(a)) m.byAuthor.set(a, new Map()); const x = m.byAuthor.get(a); x.set(fid, (x.get(fid) || 0) + 1); }
    m.docs.set(fid, (m.docs.get(fid) || 0) + 1);
    for(const w of new Set(words(swipeText(s)))){
      if(!m.byWord.has(w)) m.byWord.set(w, new Map());
      const x = m.byWord.get(w); x.set(fid, (x.get(fid) || 0) + 1);
    }
  }

  function suggest(m, s, n){
    n = n || 3;
    if(!m || !s || !m.folders.length) return [];
    const have = new Set(s.folders || []);
    const score = new Map(), why = new Map();
    const add = (fid, v, w) => { if(!m.vocab.has(fid)) return; score.set(fid, (score.get(fid) || 0) + v); if(w && !why.has(fid)) why.set(fid, w); };

    const a = String(s.author || '').toLowerCase().replace(/^@/, '');
    if(a && m.byAuthor.has(a)) for(const [fid, c] of m.byAuthor.get(a)) add(fid, 4 + Math.min(c, 4), `@${a}'s usually go here`);

    const ws = [...new Set(words(swipeText(s) + ' ' + (s.url || '').replace(/[^a-z]+/gi, ' ')))];
    const nf = m.folders.length;
    for(const w of ws){
      const per = m.byWord.get(w);
      if(per){
        const idf = Math.log(1 + nf / per.size);
        for(const [fid, c] of per) add(fid, Math.min(c, 3) * idf * 0.8, null);
      }
      for(const [fid, v] of m.vocab){
        if(v.own.has(w)) add(fid, 2.2, null);
        else if(v.up.has(w)) add(fid, 0.6, null);
      }
    }
    let list = [...score].filter(([fid, v]) => v >= 1.8 && !have.has(fid)).sort((x, y) => y[1] - x[1]);
    /* the most specific: drop a parent when one of its subfolders is offered */
    const ids = new Set(list.map(x => x[0]));
    list = list.filter(([fid]) => ![...ids].some(o => o !== fid && isUnder(m, o, fid)));
    return list.slice(0, n).map(([id, v]) => ({ id, score: Math.round(v * 10) / 10, why: why.get(id) || '' }));
  }
  function isUnder(m, child, anc){
    let p = m.parent.get(child), guard = 0;
    while(p && guard++ < 20){ if(p === anc) return true; p = m.parent.get(p); }
    return false;
  }

  global.FolderSuggest = { model, suggest, learn, words };
  if(typeof module !== 'undefined' && module.exports) module.exports = { model, suggest, learn, words };
})(typeof window !== 'undefined' ? window : globalThis);
