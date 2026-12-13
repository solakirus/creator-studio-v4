/* FolderSuggest: the right folder for a swipe, most specific first. */
const assert = require('assert');
const { model, suggest, learn } = require('../js/foldersuggest.js');
const F = [
  { id:'fit', name:'Fitness', depth:0 }, { id:'str', name:'Strength', depth:1, parent:'fit' }, { id:'agi', name:'Agility', depth:1, parent:'fit' },
  { id:'mob', name:'Mobility', depth:1, parent:'fit' }, { id:'lb', name:'Lower back', depth:2, parent:'mob' },
  { id:'am', name:'Amiyah', depth:0 }, { id:'fam', name:'Bae & Family', depth:0 },
  { id:'film', name:'Filmmaking', depth:0 }, { id:'tr', name:'Transitions', depth:1, parent:'film' }
];
let n = 0;
const top = (m, s) => (suggest(m, s, 3)[0] || {}).id;
const check = (got, want, label) => { assert.strictEqual(got, want, label + ' → ' + got); n++; };
(() => {
  const m = model([], F);
  check(top(m, { title:'5 minute hip stretches for tight hips' }), 'mob', 'hip stretches, nothing filed yet');
  check(top(m, { title:'Fix lower back pain with these stretches' }), 'lb', 'lower back pain');
  check(top(m, { title:'Heavy deadlift and squat workout' }), 'str', 'deadlifts');
  check(top(m, { title:'Ladder footwork drills for speed #agility' }), 'agi', 'footwork');
  check(top(m, { title:'Smooth CapCut transition tutorial' }), 'tr', 'capcut transition');
  check(suggest(m, { title:'welcome to jurassic park' }, 3).length, 0, 'nothing fits, nothing offered');
  /* a parent and its child both fit: only the child */
  const s = suggest(m, { title:'mobility stretch fitness routine' }, 3).map(x => x.id);
  assert.ok(s.includes('mob') && !s.includes('fit'), 'child over parent ' + s); n++;
  /* learns from what's filed: a creator, and words */
  const m2 = model([{ title:'Morning routine', author:'kneesovertoesguy', folders:['lb'] }, { title:'random clip', author:'kneesovertoesguy', folders:['lb'] }], F);
  const r = suggest(m2, { title:'try this', author:'@KneesOverToesGuy' }, 3);
  check(r[0] && r[0].id, 'lb', 'same creator');
  assert.ok(/kneesovertoesguy/.test(r[0].why)); n++;
  const m3 = model([], F);
  ['Amiyah dance recital', 'Amiyah piano practice', 'dance recital highlights'].forEach((t, i) => learn(m3, { title:t }, 'am'));
  check(top(m3, { title:'Her first dance recital' }), 'am', 'learned words');
  /* already in it: not offered */
  check(suggest(m, { title:'hip stretches', folders:['mob'] }, 3).some(x => x.id === 'mob'), false, 'already there');
  console.log(`foldersuggest: ${n} checks passed`);
})();
