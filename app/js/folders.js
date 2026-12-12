/* Swipe folders — collections, the way social apps keep saved posts.

   Folders can hold folders (Dec 2026, Kris: "Amiyah" › "Dance", "Recipes"):
   a folder's `parent` is the folder it sits in, none for the top level, as
   deep as you like. A swipe can sit in as many folders as fit, so folders
   behave like tags but look and read like folders. A swipe is in the folders
   it was put in — a subfolder's swipes show in the subfolder, and the folder
   above counts them on its tile. Deleting a folder never deletes what's in it:
   its swipes stay, and its subfolders move up to where it was.

   The folder list lives in settings ('swipe-folders'); each swipe remembers its
   own folder ids in `folders`. Both are already in the backup and sync.

     tree()            every folder, each followed by its subfolders:
                       { ...folder, depth, label:'Amiyah › Dance' }
     children(id)      the folders directly inside id (null: the top level)
     path(id)          [top … id], for the "‹ Amiyah" back button
     within(id)        id and every folder inside it, at any depth
     move(id, parent)  false when that would put a folder inside itself */
(function(global){

  const KEY = 'swipe-folders';
  const EMOJI = ['📁','💪','🧘','🩹','📚','✏️','🎨','🧸','🍳','🏠','🔧','🚗','🎬','🎤','🎧','🇩🇪','💼','💡','❤️','⭐'];

  const uid = () => 'fd_' + Date.now().toString(36) + Math.random().toString(36).slice(2,5);

  let cache = null;
  async function all(){
    if(cache) return cache;
    let list = null;
    try { list = await Store.get('settings', KEY); } catch(e){}
    cache = Array.isArray(list) ? list : [];
    return cache;
  }
  /* pinned first, then the order you set, then newest */
  async function sorted(){
    return (await all()).slice().sort((a, b) =>
      ((b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)) || ((a.order ?? 1e9) - (b.order ?? 1e9)) ||
      ((b.createdAt || 0) - (a.createdAt || 0)));
  }
  async function save(list){ cache = list; await Store.put('settings', list, KEY); }
  async function get(id){ return (await all()).find(f => f.id === id) || null; }

  /* a parent that's gone (deleted on another device) means the top level */
  const parentOf = (list, f) => f && f.parent && list.some(x => x.id === f.parent) ? f.parent : null;
  const order = (a, b) => ((b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)) || ((a.order ?? 1e9) - (b.order ?? 1e9)) ||
    ((b.createdAt || 0) - (a.createdAt || 0));

  async function children(id){
    const list = await all();
    return list.filter(f => parentOf(list, f) === (id || null)).sort(order);
  }
  async function path(id){
    const list = await all(), out = [];
    let f = list.find(x => x.id === id);
    while(f && out.length < 50){ out.unshift(f); f = list.find(x => x.id === parentOf(list, f)); }
    return out;
  }
  async function within(id){
    const list = await all(), out = new Set([id]);
    let grew = true;
    while(grew){ grew = false; for(const f of list) if(!out.has(f.id) && out.has(parentOf(list, f))){ out.add(f.id); grew = true; } }
    return out;
  }
  async function tree(){
    const list = await all(), out = [], seen = new Set();
    const walk = (pid, depth, names) => list.filter(f => parentOf(list, f) === pid).sort(order).forEach(f => {
      if(seen.has(f.id)) return; seen.add(f.id);
      const label = names.concat(f.name).join(' › ');
      out.push({ ...f, depth, label });
      walk(f.id, depth + 1, names.concat(f.name));
    });
    walk(null, 0, []);
    list.filter(f => !seen.has(f.id)).forEach(f => out.push({ ...f, depth:0, label:f.name }));  /* a loop from two devices */
    return out;
  }

  async function create(name, emoji, parent){
    const n = String(name || '').trim();
    if(!n) return null;
    const list = (await all()).slice();
    const pid = parent && list.some(f => f.id === parent) ? parent : null;
    const same = list.find(f => f.name.toLowerCase() === n.toLowerCase() && parentOf(list, f) === pid);
    if(same) return same;
    /* the id comes from the name (and the folder it's in), so "Cars" made on
       the phone and "Cars" made on the laptop before they sync are one folder,
       not two. A folder that once had this name and was renamed keeps its id;
       this one gets its own. */
    let id = global.U && U.stableId ? U.stableId('fd', pid ? pid + '/' + n : n) : uid();
    if(list.some(f => f.id === id)) id = uid();
    const f = { id, name:n, emoji:emoji || '📁', pinned:false, order:null, createdAt:Date.now() };
    if(pid) f.parent = pid;
    list.push(f);
    await save(list);
    return f;
  }
  async function update(id, patch){
    const p = { ...patch };
    if('parent' in p){
      if(p.parent && (await within(id)).has(p.parent)) delete p.parent;   /* not inside itself */
      else if(!p.parent) p.parent = null;
    }
    const list = (await all()).map(f => f.id === id ? { ...f, ...p } : f);
    await save(list);
    return list.find(f => f.id === id);
  }
  async function move(id, parent){
    if(parent && (await within(id)).has(parent)) return false;
    await update(id, { parent: parent || null });
    return true;
  }

  async function swipes(){
    try { return (await Store.all('swipes')).values; } catch(e){ return []; }
  }
  /* the folder goes; the swipes in it stay and just lose the folder, and the
     folders inside it move up to where it was */
  async function remove(id){
    for(const s of (await swipes()).filter(x => (x.folders || []).includes(id)))
      await Store.put('swipes', { ...s, folders:s.folders.filter(f => f !== id) });
    const list = await all(), gone = list.find(f => f.id === id);
    const up = gone ? parentOf(list, gone) : null;
    await save(list.filter(f => f.id !== id).map(f => f.parent === id ? { ...f, parent: up } : f));
  }

  async function addTo(ids, fid){
    let n = 0;
    for(const id of ids){
      const s = await Store.get('swipes', id);
      if(!s) continue;
      if((s.folders || []).includes(fid)){
        if(s.inbox) await Store.put('swipes', { ...s, inbox:false });
        continue;
      }
      /* filed means sorted: it leaves the Inbox */
      await Store.put('swipes', { ...s, folders:(s.folders || []).concat(fid), inbox:false });
      n++;
    }
    return n;
  }
  async function removeFrom(ids, fid){
    let n = 0;
    for(const id of ids){
      const s = await Store.get('swipes', id);
      if(!s || !(s.folders || []).includes(fid)) continue;
      await Store.put('swipes', { ...s, folders:s.folders.filter(f => f !== fid) });
      n++;
    }
    return n;
  }

  /* what each folder holds, for the tiles. out[id]: the swipes put in that
     folder; deep[id]: those and everything in the folders inside it, once each */
  async function contents(){
    const list = await swipes(), fl = await all();
    const out = { __none:[] }, deep = {};
    fl.forEach(f => { out[f.id] = []; deep[f.id] = []; });
    const ups = id => { const r = []; let f = fl.find(x => x.id === id);
      while(f && r.length < 50){ r.push(f.id); f = fl.find(x => x.id === parentOf(fl, f)); } return r; };
    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).forEach(s => {
      const fs = (s.folders || []).filter(id => out[id]);
      if(!fs.length) out.__none.push(s);
      fs.forEach(id => out[id].push(s));
      new Set(fs.flatMap(ups)).forEach(id => deep[id].push(s));
    });
    Object.defineProperty(out, 'deep', { value: deep, enumerable: false });
    return out;
  }

  global.SwipeFolders = { EMOJI, all, sorted, save, get, create, update, remove, addTo, removeFrom, contents,
                          children, path, within, tree, move,
                          invalidate: () => { cache = null; } };
})(window);
