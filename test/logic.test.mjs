import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const L = await import(
  'data:text/javascript,' + encodeURIComponent(fs.readFileSync(new URL('../public/logic.js', import.meta.url), 'utf8'))
);
const M = 6e4,
  now = new Date(2026, 11, 22, 14, 20).getTime(),
  mk = (vs, step = 15, end = now) => vs.map((v, i) => ({ t: end - (vs.length - 1 - i) * step * M, v }));
test('status follows the newest reading', () => {
  assert.equal(L.status(mk([110, 112]), now).say, 'Steady, in range');
  assert.equal(L.status(mk([170, 208]), now).say, 'High and quickly rising');
  assert.equal(L.status(mk([76, 56]), now).say, 'Low and falling');
  assert.equal(L.status(mk([60, 50]), now).say, 'Very low and steady');
  assert.equal(L.status(mk([70]), now).mode, 'ok');
  assert.equal(L.status(mk([180]), now).mode, 'ok');
  assert.equal(L.status(mk([112]), now).say, 'In range');
});
test('an old reading is never the current number', () => {
  const s = L.status(mk([110, 112], 15, now - 42 * M), now);
  assert.equal(s.mode, 'stale');
  assert.equal(s.ago, undefined);
  assert.equal(s.say, 'No reading for 42 min');
  assert.equal(L.status([], now).mode, 'empty');
});
test('the Libre arrow wins over the calculated one', () => {
  const r = mk([110, 112]);
  r[1].dir = 'SingleUp';
  assert.equal(L.trend(r), 2);
  r[1].dir = 'NOT COMPUTABLE';
  assert.equal(L.trend(r), 0);
});
test('time in range weighs time, not number of readings', () => {
  const sparse = mk([100, 100, 100, 100, 100], 15, now - 60 * M),
    dense = mk(Array(61).fill(200), 1, now),
    s = L.stats([...sparse, ...dense.slice(1)], now - 2 * L.HOUR, now);
  assert.ok(s.pct > 45 && s.pct < 60, String(s.pct));
});
test('a trip out of range never rounds to 100%', () => {
  const v = Array(288).fill(100);
  v[100] = 190;
  assert.equal(L.stats(mk(v, 5), now - 24 * L.HOUR, now).pct, 99);
});
test('a single reading gets no percentage', () => {
  const s = L.stats(mk([105]), now - 24 * L.HOUR, now);
  assert.equal(s.pct, null);
  assert.equal(s.avg, 105);
});
test('gaps stay gaps', () => {
  const r = [...mk([100, 100], 15, now - 120 * M), ...mk([100, 100])];
  assert.equal(L.runs(r).length, 2);
  assert.equal(L.ring(r, now - 24 * L.HOUR, now, { r: 184, w: 12, gap: 0.2, c: 200 }).filter((q) => q.red).length, 0);
  assert.equal(L.stats([], 0, now), null);
});
test('a short gap gets a guess from its two ends, a long one does not', () => {
  const r = [...mk([100, 110], 15, now - 5 * L.HOUR), ...mk([120, 130], 15, now - 90 * M), ...mk([140, 150])];
  const g = L.bridges(r);
  assert.equal(g.length, 1);
  assert.deepEqual([g[0][0].v, g[0][1].v], [130, 140]);
  assert.equal(L.bridges(mk([100, 100, 100])).length, 0);
  assert.equal(L.stats(r, now - 80 * M, now - 20 * M), null, 'a guess is never counted');
});
test('red in the ring for highs and lows, valid paths everywhere', () => {
  const q = L.ring(mk([100, 100, 200, 100, 100, 60, 100, 100]), now - 24 * L.HOUR, now, {
    r: 184,
    w: 12,
    gap: 1,
    c: 200,
  });
  assert.equal(q.filter((x) => x.red).length, 2);
  assert.ok(q.every((x) => !x.d.includes('NaN')));
});
test('the smooth line stays between readings', () => {
  const p = [
      [0, 10],
      [10, 90],
      [20, 90],
      [30, 20],
    ],
    ys = L.curve(p)
      .match(/-?[\d.]+ -?[\d.]+/g)
      .map((s) => +s.split(' ')[1]);
  assert.ok(Math.max(...ys) <= 90 && Math.min(...ys) >= 10);
});
test('days start at local midnight', () => {
  const [a, b] = L.windowOf('day1', now);
  assert.equal(new Date(a).getHours(), 0);
  assert.equal(b, L.midnight(now));
});
