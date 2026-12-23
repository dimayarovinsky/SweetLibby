import crypto from 'node:crypto';
import { query, schema } from './db.js';
const DAYS = 180,
  COOKIE = '__Host-glucose';
const env = (k, min) => {
  const v = process.env[k];
  if (!v || v.length < min) throw new Error(`${k} is missing or too short`);
  return v;
};
const sign = (s) =>
  crypto
    .createHmac('sha256', env('SECRET', 32))
    .update(s + '\n' + env('APP_PASSWORD', 10))
    .digest('base64url');
const same = (a, b) => {
  const h = (x) => crypto.createHash('sha256').update(String(x)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};
// Both depend on APP_PASSWORD: changing it signs out every browser and widget, and stops notifications
export const widgetToken = () => sign('widget');
export const deviceTag = () => sign('device');
export function sessionCookie() {
  const exp = Date.now() + DAYS * 864e5;
  return `${COOKIE}=${exp}.${sign('session.' + exp)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Strict`;
}
export const clearCookie = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
export function hasSession(req) {
  const c =
    (req.headers.cookie || '')
      .split(/;\s*/)
      .find((x) => x.startsWith(COOKIE + '='))
      ?.slice(COOKIE.length + 1) || '';
  const [exp, sig] = c.split('.');
  return !!sig && /^\d+$/.test(exp) && Number(exp) > Date.now() && same(sig, sign('session.' + exp));
}
const bearer = (req) => /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
export const hasWidget = (req) => {
  const b = bearer(req);
  return !!b && same(b, widgetToken());
};
export const isSchedule = (req) => {
  const b = bearer(req);
  return !!b && same(b, env('CRON_SECRET', 32));
};
// Counts first, checks second, so parallel guesses cannot slip through
export async function tryPassword(req, password) {
  await schema();
  const ip = String(req.headers['x-real-ip'] || req.socket?.remoteAddress || '?'),
    who = sign('ip.' + ip),
    now = Date.now(),
    since = now - 15 * 6e4;
  await query('delete from attempts where at < $1', [now - 864e5]);
  await query('insert into attempts(who,at) values($1,$2)', [who, now]);
  const {
    rows: [r],
  } = await query(
    'select count(*)::int as all, (count(*) filter (where who=$1))::int as mine from attempts where at > $2',
    [who, since],
  );
  // Under a flood from many addresses, each one gets fewer tries. Nobody else is locked out by it.
  if (r.mine > (r.all > 200 ? 3 : 10)) return 'wait';
  if (typeof password !== 'string' || !same(password, env('APP_PASSWORD', 10))) return 'wrong';
  await query('delete from attempts where who=$1', [who]);
  return 'ok';
}
export const loginTag = () =>
  sign('libre.' + [process.env.LIBRE_EMAIL, process.env.LIBRE_PASSWORD, process.env.LIBRE_REGION].join('\n'));
const key = () =>
  crypto
    .createHash('sha256')
    .update('box.' + env('SECRET', 32))
    .digest();
export function seal(o) {
  const iv = crypto.randomBytes(12),
    c = crypto.createCipheriv('aes-256-gcm', key(), iv),
    d = Buffer.concat([c.update(JSON.stringify(o)), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64');
}
export function open(s) {
  try {
    const b = Buffer.from(s, 'base64'),
      c = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
    c.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([c.update(b.subarray(28)), c.final()]));
  } catch {
    return null;
  }
}
