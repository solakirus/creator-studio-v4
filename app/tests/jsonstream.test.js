/* JsonStream.page: every change handed over whole, in order, whatever the
   pieces; the rest of the page (cursor, more) intact. */
const assert = require('assert');
const { page } = require('../js/jsonstream.js');
let n = 0;
const big = 'QUJD'.repeat(50000);
function sample(k){
  const changes = [];
  for(let i = 0; i < k; i++) changes.push({ store: i % 3 ? 'task-frames' : 'vlogs', id: JSON.stringify(['k' + i, i]),
    updatedAt: 1000 + i, deviceId: 'd"x\\y', deleted: false,
    data: i % 3 ? { uid: 'db:li_' + i, blob: { __blob: 'image/gif', b64: big + i } } : { title: 'He said "hi" {not} [an] \\ array é ' + i, acts: [[1, { a: '}' }]] } });
  return { changes, cursor: 4242, more: true };
}
async function run(obj, cut){
  const text = JSON.stringify(obj, null, cut % 2 ? 0 : 1);
  const got = [];
  const p = page(async c => { await null; got.push(c); });
  for(let i = 0; i < text.length;){ const len = 1 + Math.floor(Math.random() * cut); p.push(text.slice(i, i + len)); i += len; }
  const rest = await p.end();
  assert.deepStrictEqual(got, obj.changes, 'changes');
  assert.strictEqual(rest.cursor, obj.cursor); assert.strictEqual(rest.more, obj.more);
  assert.deepStrictEqual(rest.changes, []);
  n++;
}
(async () => {
  for(const cut of [1, 2, 3, 7, 64, 1000, 70000, 1e9]) await run(sample(cut === 1 ? 4 : 9), cut);
  await run({ changes: [], cursor: 5, more: false }, 3);
  await run({ cursor: 9, changes: [{ a: 1 }], more: false }, 2);            /* changes not first */
  await run({ more: false, cursor: 1, extra: { changes: [1] }, changes: [{ x: '[' }] }, 5);   /* a nested key named changes */
  /* a cut-off answer is an error, not a quiet success */
  const p = page(async () => {}); p.push('{"changes":[{"a":1},{"b":'); await assert.rejects(p.end());
  /* only one change is held at a time: the callback sees each before the next is read */
  const seen = []; const q = page(async c => { seen.push(c.i); });
  await q.push('{"changes":[{"i":1},'); assert.deepStrictEqual(seen, [1]);
  await q.push('{"i":2}],"cursor":3,"more":false}'); assert.deepStrictEqual(seen, [1, 2]); await q.end();
  console.log(`jsonstream: ${n + 2} checks passed`);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
