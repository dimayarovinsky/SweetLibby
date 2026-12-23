// Sends notifications to the phones and computers that asked for them
import crypto from 'node:crypto';
import * as webpush from 'web-push';
import * as db from './db.js';
import { seal, open, deviceTag } from './auth.js';
import { KINDS, START, step } from './alerts.js';
const MAX = 10,
  RETRY = 3,
  TTL = 15 * 60; // an alert that couldn't be delivered in 15 minutes is old news
// Only real push services, so a saved address can never point this server somewhere else
const HOSTS =
  /^(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;
export const out = { send: webpush.sendNotification };
const idOf = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('base64url');
const key64 = (s, bytes) =>
  typeof s === 'string' && /^[A-Za-z0-9_-]+=*$/.test(s) && Buffer.from(s, 'base64url').length === bytes;
export function valid(s) {
  if (!s || typeof s.endpoint !== 'string' || s.endpoint.length > 1500) return null;
  let u;
  try {
    u = new URL(s.endpoint);
  } catch {
    return null;
  }
  if (
    u.protocol !== 'https:' ||
    u.port ||
    u.username ||
    u.password ||
    !HOSTS.test(u.hostname) ||
    !key64(s.keys?.p256dh, 65) ||
    !key64(s.keys?.auth, 16)
  )
    return null;
  return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}
// Made once by the server itself, so there is nothing to set up
async function vapid() {
  const read = async () => open((await db.get('vapid'))?.box ?? '');
  let k = await read();
  if (k) return k;
  const stale = await db.get('vapid'),
    box = { box: seal(webpush.generateVAPIDKeys()) };
  if (stale) await db.set('vapid', box);
  else
    await db.query("insert into kv(k,v,at) values('vapid',$1,$2) on conflict (k) do nothing", [
      JSON.stringify(box),
      Date.now(),
    ]);
  return read();
}
export const publicKey = async () => (await vapid()).publicKey;
const mine = async () => (await db.query('select id, box, kinds from devices where tag=$1', [deviceTag()])).rows;
export async function kindsOf(endpoint) {
  return (
    (await db.query('select kinds from devices where id=$1 and tag=$2', [idOf(endpoint), deviceTag()])).rows[0]
      ?.kinds ?? null
  );
}
export async function save(sub, kinds, site) {
  await db.query('delete from devices where tag<>$1', [deviceTag()]);
  await db.query(
    'insert into devices(id,tag,box,kinds,at) values($1,$2,$3,$4,$5) on conflict (id) do update set tag=excluded.tag, box=excluded.box, kinds=excluded.kinds, at=excluded.at',
    [
      idOf(sub.endpoint),
      deviceTag(),
      seal({ sub, site }),
      JSON.stringify(KINDS.filter((k) => kinds.includes(k))),
      Date.now(),
    ],
  );
  await db.query('delete from devices where id in (select id from devices order by at desc offset $1)', [MAX]);
}
export const remove = (endpoint) => db.query('delete from devices where id=$1', [idOf(endpoint)]);
async function one(row, event, keys) {
  const d = open(row.box);
  if (!d) return false;
  const go = () =>
    out.send(d.sub, JSON.stringify(event), {
      vapidDetails: { subject: d.site, ...keys },
      TTL,
      urgency: 'high',
      timeout: 5000,
    });
  for (let i = 0; i < 2; i++)
    try {
      await go();
      return true;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        await db.query('delete from devices where id=$1', [row.id]);
        return false;
      } // turned off on the phone
      if (i || (e.statusCode && e.statusCode < 500)) {
        console.error('push failed', e.statusCode || e.code || '');
        return false;
      }
    }
}
export async function test(endpoint) {
  const row = (await mine()).find((r) => r.id === idOf(endpoint));
  if (!row) return false;
  return one(
    row,
    { kind: 'test', title: 'Notifications are on', body: "You'll hear from me when something changes.", t: Date.now() },
    await vapid(),
  );
}
// Looks at the newest readings and tells every phone that wants to know. Saved first, so one change is never told twice.
export async function check(who, rs, now = Date.now()) {
  const k = 'alerts:' + who,
    was = await db.get(k),
    { state, event } = step(rs, now, was);
  await db.set(k, { ...state, missed: 0 });
  if (!event) return null;
  const to = (await mine()).filter((r) => r.kinds.includes(event.kind));
  if (to.length) {
    const keys = await vapid();
    const got = await Promise.all(to.map((r) => one(r, event, keys))),
      missed = (was?.missed || 0) + 1;
    // Nobody got it: go back, so the next check says it again. After a few misses it is let go.
    if (!got.some(Boolean) && missed <= RETRY) await db.set(k, { ...START, ...was, missed });
  }
  return event;
}
