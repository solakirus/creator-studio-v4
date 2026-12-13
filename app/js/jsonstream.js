/* Reads a sync page — { "changes":[ {…}, {…} ], "cursor":N, "more":bool } —
   a piece at a time, handing over each change as soon as it is whole.

   Why (Dec 2026): Sync Hub sends 200 changes a page whatever their size. A
   phone's first sync gets pages full of the laptop's GIFs and clips, written
   out as text; holding a whole page (hundreds of MB) and parsing it at once
   closed the app. This keeps one change in memory at a time.

     const p = JsonStream.page(async change => { … });
     await p.push(textPiece)  any number of times (waits for the callback)
     const rest = await p.end()   { changes:[], cursor, more }

   Only each new piece is scanned, and strings are skipped with indexOf, so a
   long base64 run costs little. */
(function(global){
  function page(onChange){
    let depth = 0, inStr = false, esc = false;
    let keyParts = null, keyFrom = 0, lastKey = '';   /* the last string at depth 1 */
    let inChanges = false;
    let el = null;                                    /* pieces of the change being read */
    let rest = '';                                    /* the page outside its changes */
    let queue = Promise.resolve();

    async function push(text){
      const n = text.length;
      let i = 0, seg = 0;
      const emit = j => {
        if(j > seg){
          const s = text.slice(seg, j);
          if(el) el.push(s);
          else if(!(inChanges && depth === 2)) rest += s;   /* commas between changes are dropped */
        }
        seg = j;
      };
      while(i < n){
        if(inStr){
          if(esc){ esc = false; i++; continue; }
          const q = text.indexOf('"', i), b = text.indexOf('\\', i);
          if(b !== -1 && (q === -1 || b < q)){ esc = true; i = b + 1; continue; }
          if(q === -1){ i = n; break; }
          inStr = false;
          if(keyParts){ keyParts.push(text.slice(keyFrom, q)); lastKey = keyParts.join(''); keyParts = null; }
          i = q + 1; continue;
        }
        const c = text.charCodeAt(i);
        if(c === 34){                                 /* " */
          inStr = true;
          if(depth === 1){ keyParts = []; keyFrom = i + 1; }
          i++; continue;
        }
        if(c === 123 || c === 91){                    /* { [ */
          if(depth === 1 && c === 91 && lastKey === 'changes'){ emit(i + 1); depth = 2; inChanges = true; i++; continue; }
          if(inChanges && depth === 2 && c === 123){ emit(i); el = []; }
          depth++; i++; continue;
        }
        if(c === 125 || c === 93){                    /* } ] */
          depth--; i++;
          if(el && inChanges && depth === 2){
            emit(i);
            const t = el.join(''); el = null;
            let ch;
            try { ch = JSON.parse(t); } catch(e){ throw new Error('A change from the server was broken'); }
            await onChange(ch);
          } else if(inChanges && depth === 1){
            seg = i - 1; inChanges = false;           /* the ] goes to the rest */
          }
          continue;
        }
        i++;
      }
      emit(n);
      if(inStr && keyParts){ keyParts.push(text.slice(keyFrom)); keyFrom = 0; }
    }

    return {
      push: text => (queue = queue.then(() => push(text))),
      async end(){
        await queue;
        if(depth !== 0 || inStr) throw new Error('The server\'s answer was cut off');
        const r = JSON.parse(rest);
        r.changes = [];
        return r;
      }
    };
  }

  global.JsonStream = { page };
  if(typeof module !== 'undefined' && module.exports) module.exports = { page };
})(typeof window !== 'undefined' ? window : globalThis);
