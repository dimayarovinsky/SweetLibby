// Reads glucose from LibreLinkUp, the same way the follower app does.
import crypto from 'node:crypto';
const HOSTS = {
  AE: 'api-ae',
  AP: 'api-ap',
  AU: 'api-au',
  CA: 'api-ca',
  DE: 'api-de',
  EU: 'api-eu',
  EU2: 'api-eu2',
  FR: 'api-fr',
  JP: 'api-jp',
  LA: 'api-la',
  US: 'api-us',
};
const HEAD = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  version: '4.16.0',
  product: 'llu.ios',
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU OS 17_4.1 like Mac OS X) AppleWebKit/536.26 (KHTML, like Gecko) Version/17.4.1 Mobile/10A5355d Safari/8536.25',
};
const TREND = { 1: -2, 2: -1, 3: 0, 4: 1, 5: 2 };
export class LibreError extends Error {
  constructor(code, detail = '') {
    super(`LibreLinkUp: ${code} ${detail}`.trim());
    this.code = code;
  }
}
const base = (region) => process.env.LIBRE_TEST_URL || `https://${HOSTS[region]}.libreview.io`;

async function call(region, path, opts = {}) {
  let r;
  try {
    r = await fetch(base(region) + path, {
      ...opts,
      headers: { ...HEAD, ...opts.headers },
      signal: AbortSignal.timeout(9000),
    });
  } catch {
    throw new LibreError('unreachable');
  }
  if (r.status === 429) throw new LibreError('busy');
  if (r.status === 401) throw new LibreError('expired');
  if (r.status === 403) throw new LibreError('blocked', '403');
  let b;
  try {
    b = await r.json();
  } catch {
    throw new LibreError(r.ok ? 'blocked' : 'unreachable', String(r.status));
  }
  if (b.status === 429) throw new LibreError('busy');
  if (!r.ok) throw new LibreError('unreachable', String(r.status));
  return b;
}
export async function login() {
  const email = process.env.LIBRE_EMAIL,
    password = process.env.LIBRE_PASSWORD;
  let region = (process.env.LIBRE_REGION || 'EU').toUpperCase();
  if (!email || !password || !HOSTS[region]) throw new LibreError('settings');
  for (let i = 0; i < 3; i++) {
    let b;
    try {
      b = await call(region, '/llu/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    } catch (e) {
      if (e.code === 'expired') throw new LibreError('password');
      throw e;
    }
    if (b.data?.redirect) {
      region = String(b.data.region).toUpperCase();
      if (!HOSTS[region]) throw new LibreError('region');
      continue;
    }
    if (b.status === 4) throw new LibreError('terms');
    const t = b.data?.authTicket,
      id = b.data?.user?.id;
    // 2 is the only answer that means a wrong email or password. Anything else unexpected is not blamed on the login.
    if (b.status === 2) throw new LibreError('password');
    if (b.status || !t?.token || !id) throw new LibreError('refused', `status ${b.status}`);
    return {
      region,
      token: t.token,
      account: crypto.createHash('sha256').update(id).digest('hex'),
      until: Number(t.expires) * 1000 || Date.now() + 36e5,
    };
  }
  throw new LibreError('region');
}
// "12/22/2026 2:06:09 PM", always UTC
export const time = (s) => {
  const t = Date.parse(/(z|[+-]\d\d:?\d\d)$/i.test(s) ? s : s + ' UTC');
  return Number.isFinite(t) ? t : null;
};
const authOf = (s) => ({ headers: { Authorization: `Bearer ${s.token}`, 'Account-Id': s.account } });
export const connections = async (s) => (await call(s.region, '/llu/connections', authOf(s))).data || [];
export async function readings(s) {
  const auth = authOf(s);
  let id = process.env.LIBRE_PATIENT_ID;
  if (!id) {
    const l = await connections(s);
    if (l.length !== 1) throw new LibreError(l.length ? 'choose' : 'nobody');
    id = l[0].patientId;
  }
  const d = (await call(s.region, `/llu/connections/${encodeURIComponent(id)}/graph`, auth)).data || {};
  const now = d.connection?.glucoseMeasurement || d.connection?.glucoseItem;
  return [...(d.graphData || []), now]
    .filter(Boolean)
    .map((r) => ({
      t: time(r.FactoryTimestamp || r.Timestamp || ''),
      v: Math.round(r.ValueInMgPerDl),
      trend: TREND[r.TrendArrow] ?? null,
    }))
    .filter((r) => r.t && r.t < Date.now() + 6e5 && r.v >= 20 && r.v <= 600);
}
