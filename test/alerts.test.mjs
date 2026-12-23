import test from 'node:test';
import assert from 'node:assert/strict';
import { step, START } from '../lib/alerts.js';
import { valid } from '../lib/push.js';
const M = 6e4,
  T = 1.8e12;
// Feeds readings every 5 minutes, checks after each one, and lists what the phone would show
const play = (vs, every = 5) => {
  let s = START;
  const rs = [],
    out = [];
  vs.forEach((v, i) => {
    const now = T + i * every * M;
    if (v !== null) rs.push({ t: now, v });
    const r = step(rs, now, s);
    s = r.state;
    if (r.event) out.push(`${i * every} ${r.event.title}`);
  });
  return out;
};
const n = (v, k) => Array(k).fill(v);
test('a low is told at once, and again every half hour until it ends', () => {
  assert.deepEqual(play([90, 66, ...n(66, 6), 80]), ['5 Low: 66', '35 Still low: 66', '40 Back in range: 80']);
});
test('a high waits 30 minutes, so a short one after a meal stays quiet', () => {
  assert.deepEqual(play([170, ...n(200, 5), 170]), []);
  assert.deepEqual(play([170, ...n(200, 9), 170]), ['35 High for 30 min: 200', '50 Back in range: 170']);
});
test('a long high is told again every two hours', () => {
  assert.deepEqual(play([170, ...n(200, 34)]), ['35 High for 30 min: 200', '155 Still high: 200']);
});
test('very high and very low are told straight away', () => {
  assert.deepEqual(play([170, 260]), ['5 Very high: 260']);
  assert.deepEqual(play([75, 66, 52]), ['5 Low: 66', '10 Very low: 52, falling']);
});
test('hovering at the edge does not repeat itself', () => {
  assert.deepEqual(play([69, 71, 69, 72, 69, 71]), ['0 Low: 69']);
});
test('a low that rebounds straight into a high does not say back in range', () => {
  assert.deepEqual(play([60, 190, 190]), ['0 Low: 60']);
});
test('a lost signal is told once, and a low after it is news again', () => {
  assert.deepEqual(play([60, ...n(null, 12), 60]), ['0 Low: 60', '50 Lost the signal', '65 Low: 60']);
});
test('nothing is said without readings, or from old ones', () => {
  assert.deepEqual(step([], T, null).event, null);
  const r = step([{ t: T - 30 * M, v: 50 }], T, START);
  assert.equal(r.event, null);
});
test('every big browser can sign up', () => {
  const keys = { p256dh: Buffer.alloc(65, 4).toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') };
  for (const h of [
    'fcm.googleapis.com',
    'jmt17.google.com',
    'web.push.apple.com',
    'updates.push.services.mozilla.com',
    'wns2-par02p.notify.windows.com',
  ])
    assert.ok(valid({ endpoint: `https://${h}/x`, keys }), h);
});
