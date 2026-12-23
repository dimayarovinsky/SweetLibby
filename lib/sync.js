import crypto from 'node:crypto';
import * as db from './db.js';
import * as libre from './libre.js';
import { seal, open, loginTag } from './auth.js';
import { check } from './push.js';
// Each followed person has their own readings, so changing LIBRE_PATIENT_ID never mixes two people
const who = () =>
  crypto
    .createHash('sha256')
    .update('who.' + (process.env.LIBRE_PATIENT_ID || ''))
    .digest('base64url');
// Fetches new readings at most once a minute. Returns the last problem, or null.
export async function sync() {
  await db.schema();
  if (!(await db.claim('sync', 55000))) return (await db.get('problem'))?.code ?? null;
  const problem = await fetchNew();
  // The page shows a week. Readings older than a year are removed, once a day.
  try {
    if (await db.claim('prune', DAY)) await db.query('delete from glucose where t < $1', [Date.now() - KEEP]);
  } catch (e) {
    console.error('prune', e.message);
  }
  // A notification that fails must never hide the readings
  try {
    await check(who(), await list(4));
  } catch (e) {
    console.error('alerts', e.message);
  }
  return problem;
}
const HOLD = ['password', 'terms', 'busy', 'blocked', 'refused'],
  WAIT = 15 * 6e4,
  DAY = 864e5,
  KEEP = 365 * DAY;
async function fetchNew() {
  const hold = await db.get('hold');
  if (hold?.until > Date.now() && hold.tag === loginTag()) return hold.code;
  try {
    const kept = await db.get('session');
    let s = kept?.tag === loginTag() ? open(kept.box) : null,
      list = null;
    const fresh = async () => {
      s = await libre.login();
      await db.set('session', { box: seal(s), tag: loginTag() });
    };
    if (!s || s.until < Date.now() + 6e4) await fresh();
    try {
      list = await libre.readings(s);
    } catch (e) {
      if (e.code !== 'expired') throw e;
      await fresh();
      list = await libre.readings(s);
    }
    const by = new Map();
    for (const r of list) by.set(r.t, { ...by.get(r.t), ...r, trend: r.trend ?? by.get(r.t)?.trend ?? null });
    const rows = [...by.values()];
    if (rows.length)
      await db.query(
        'insert into glucose(who,t,v,trend) select $4, * from unnest($1::bigint[],$2::smallint[],$3::smallint[]) on conflict (who,t) do update set v=excluded.v, trend=coalesce(excluded.trend, glucose.trend)',
        [rows.map((r) => r.t), rows.map((r) => r.v), rows.map((r) => r.trend), who()],
      );
    await db.set('problem', { code: null });
    if (hold?.code) await db.set('hold', {});
    return null;
  } catch (e) {
    const code = e.code && e instanceof libre.LibreError ? e.code : 'server';
    console.error(e.message);
    await db.set('problem', { code });
    // Repeated wrong logins can lock the Libre account, so wait before trying again.
    // A wrong password waits twice as long each time, up to a day, until the login settings change.
    if (HOLD.includes(code)) {
      const tries = hold?.code === code && hold.tag === loginTag() ? (hold.tries || 1) + 1 : 1;
      const wait = code === 'password' ? Math.min(WAIT * 2 ** (tries - 1), DAY) : WAIT;
      await db.set('hold', { code, tries, until: Date.now() + wait, tag: loginTag() });
    }
    return code;
  }
}
const DIR = { '-2': 'SingleDown', '-1': 'FortyFiveDown', 0: 'Flat', 1: 'FortyFiveUp', 2: 'SingleUp' };
export async function list(hours) {
  const { rows } = await db.query('select t,v,trend from glucose where who=$2 and t > $1 order by t', [
    Date.now() - hours * 36e5,
    who(),
  ]);
  if (rows.length) return rows.map(shape);
  return (await db.query('select t,v,trend from glucose where who=$1 order by t desc limit 1', [who()])).rows.map(
    shape,
  );
}
const shape = (r) => ({ t: Number(r.t), v: r.v, dir: r.trend === null ? undefined : DIR[r.trend] });
