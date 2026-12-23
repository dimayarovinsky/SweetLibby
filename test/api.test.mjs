// Needs TEST_DATABASE_URL, an empty throwaway Postgres. Never point it at the real one.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeLibre } from './fake-libre.mjs';
import { site } from './site.mjs';
const url = process.env.TEST_DATABASE_URL;
if (!url || !/@(localhost|127\.0\.0\.1)[:/]/.test(url))
  throw new Error('Set TEST_DATABASE_URL to a local throwaway database');
Object.assign(process.env, {
  DATABASE_URL: url,
  SECRET: 's'.repeat(40),
  CRON_SECRET: 'c'.repeat(40),
  APP_PASSWORD: 'test-password-1',
  LIBRE_EMAIL: 'test@example.com',
  LIBRE_PASSWORD: 'libre-pass',
  LIBRE_REGION: 'EU',
});
const libre = fakeLibre(),
  f = libre.f,
  db = await import('../lib/db.js'),
  push = await import('../lib/push.js');
let server,
  base,
  reply = null;
const sent = [];
push.out.send = async (sub, body, opts) => {
  sent.push({ to: sub.endpoint, opts, ...JSON.parse(body) });
  if (reply) throw Object.assign(new Error('push'), { statusCode: reply });
};
before(async () => {
  process.env.LIBRE_TEST_URL = await libre.start();
  server = await site();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  await db.schema();
});
after(async () => {
  server.close();
  server.closeAllConnections();
  libre.stop();
  await db.close();
});
beforeEach(async () => {
  await db.query('truncate glucose, kv, attempts, devices');
  Object.assign(f, { mode: 'ok', logins: 0, graphs: 0, token: 'tok1', v: 128 });
  sent.length = 0;
  reply = null;
  process.env.LIBRE_PASSWORD = 'libre-pass';
  process.env.APP_PASSWORD = 'test-password-1';
  delete process.env.LIBRE_PATIENT_ID;
});
const get = (p, h = {}) => fetch(base + p, { headers: h }),
  login = (password, h = {}) =>
    fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...h },
      body: JSON.stringify({ password }),
    });
const cookie = async () => {
  const r = await login('test-password-1');
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie');
};
const signed = async () => ({ Cookie: (await cookie()).split(';')[0] }),
  again = () => db.query("delete from kv where k='sync'");

test('nothing is readable without signing in', async () => {
  for (const p of ['readings', 'widget', 'refresh'])
    for (const h of [
      {},
      { Cookie: '__Host-glucose=9999999999999.x' },
      { Authorization: 'Bearer x' },
      { Authorization: 'Bearer ' },
    ]) {
      const r = await get('/api/' + p, h);
      assert.equal(r.status, 401);
      assert.deepEqual(await r.json(), { error: 'login' });
    }
  assert.equal(f.logins, 0);
});
test('the session cookie is locked down, and dies when the password changes', async () => {
  const c = await cookie();
  for (const x of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(c.includes(x), x);
  const h = { Cookie: c.split(';')[0] };
  assert.equal((await get('/api/readings', h)).status, 200);
  const [exp, sig] = h.Cookie.split('=')[1].split('.');
  assert.equal((await get('/api/readings', { Cookie: `__Host-glucose=${Number(exp) + 1}.${sig}` })).status, 401);
  process.env.APP_PASSWORD = 'another-password';
  assert.equal((await get('/api/readings', h)).status, 401);
});
test('password guessing is stopped, even in parallel', async () => {
  const r = await Promise.all(Array.from({ length: 40 }, () => login('wrong'))),
    codes = r.map((x) => x.status);
  assert.ok(codes.filter((c) => c === 401).length <= 10, codes.join());
  assert.equal((await login('test-password-1')).status, 429);
});
test('odd login requests are refused', async () => {
  for (const p of [null, 5, '', {}, ['test-password-1']]) assert.equal((await login(p)).status, 401);
  assert.equal((await fetch(base + '/api/login', { method: 'POST', body: 'password=test-password-1' })).status, 400);
  assert.equal((await get('/api/login')).status, 405);
});
test('readings arrive once each, with the right time and arrow', async () => {
  const h = await signed(),
    d = await (await get('/api/readings', h)).json();
  assert.equal(d.problem, null);
  assert.equal(d.readings.length, 49);
  const last = d.readings.at(-1);
  assert.equal(last.v, 128);
  assert.equal(last.dir, 'FortyFiveUp');
  assert.ok(Math.abs(Date.now() - last.t) < 5000, 'time read as UTC');
  await again();
  f.now = () => last.t;
  assert.equal((await (await get('/api/readings', h)).json()).readings.length, 49);
  f.now = () => Date.now();
  assert.equal(f.logins, 1, 'the Libre login is reused');
});
test('a burst of visits makes one LibreLinkUp request', async () => {
  const h = await signed();
  await Promise.all(Array.from({ length: 12 }, () => get('/api/readings', h)));
  assert.equal(f.graphs, 1);
});
test('an expired Libre session signs in again by itself', async () => {
  const h = await signed();
  await get('/api/readings', h);
  f.token = 'tok2';
  await again();
  assert.equal((await (await get('/api/readings', h)).json()).problem, null);
  assert.equal(f.logins, 2);
});
test('a region redirect is followed', async () => {
  f.mode = 'redirect';
  const d = await (await get('/api/readings', await signed())).json();
  assert.equal(d.problem, null);
  assert.equal(f.logins, 2);
});
test('a wrong Libre password is tried once, then waits, and a fix works at once', async () => {
  const h = await signed();
  process.env.LIBRE_PASSWORD = 'bad';
  for (let i = 0; i < 4; i++) {
    assert.equal((await (await get('/api/readings', h)).json()).problem, 'password');
    await again();
  }
  assert.equal(f.logins, 1);
  process.env.LIBRE_PASSWORD = 'libre-pass';
  assert.equal((await (await get('/api/readings', h)).json()).problem, null);
});
test('switching to another person never mixes readings', async () => {
  const h = await signed();
  await get('/api/readings', h);
  await again();
  process.env.LIBRE_PATIENT_ID = 'p-2';
  const d = await (await get('/api/readings', h)).json();
  assert.equal(d.readings.length, 1);
  assert.equal(d.readings[0].v, 90);
  delete process.env.LIBRE_PATIENT_ID;
  assert.equal((await (await get('/api/readings', h)).json()).readings.length, 49);
});
test('being blocked or slowed down is reported, and saved readings stay', async () => {
  const h = await signed();
  await get('/api/readings', h);
  for (const [mode, code] of [
    ['html', 'blocked'],
    ['busy', 'busy'],
  ]) {
    f.mode = mode;
    await db.query("delete from kv where k in ('sync','hold')");
    const d = await (await get('/api/readings', h)).json();
    assert.equal(d.problem, code);
    assert.equal(d.readings.length, 49);
  }
});
test('the Libre login is stored sealed', async () => {
  await get('/api/readings', await signed());
  const all = JSON.stringify((await db.query('select * from kv')).rows);
  for (const x of ['tok1', 'libre-pass', 'test@example.com']) assert.ok(!all.includes(x), x);
});
test('the schedule works only with its own key', async () => {
  assert.equal((await get('/api/refresh', { Authorization: 'Bearer ' + process.env.CRON_SECRET })).status, 200);
  assert.equal((await db.query('select count(*)::int n from glucose')).rows[0].n, 49);
  assert.equal((await get('/api/readings', { Authorization: 'Bearer ' + process.env.CRON_SECRET })).status, 401);
});
test('the widget key reads one day and nothing else', async () => {
  const h = await signed(),
    { script } = await (await get('/api/widget', h)).json(),
    key = /KEY = "([^"]+)"/.exec(script)[1];
  assert.ok(!/__SITE__|__KEY__|\/\*LOGIC\*\/|^export /m.test(script));
  await get('/api/readings', h);
  await db.query('insert into glucose(who,t,v) select who,$1,100 from glucose limit 1', [Date.now() - 30 * 36e5]);
  const w = { Authorization: 'Bearer ' + key };
  assert.equal((await (await get('/api/readings', w)).json()).readings.length, 49);
  assert.equal((await (await get('/api/readings', h)).json()).readings.length, 50);
  assert.equal((await get('/api/widget', w)).status, 401);
  assert.equal((await get('/api/refresh', w)).status, 401);
  process.env.APP_PASSWORD = 'another-password';
  assert.equal((await get('/api/readings', w)).status, 401);
});
test('pages carry the safety headers and private files are not served', async () => {
  const r = await get('/');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  for (const p of ['/package.json', '/../package.json', '/lib/auth.js', '/widget/widget.js', '/.env'])
    assert.equal((await get(p)).status, 404);
  assert.match((await get('/api/readings')).headers.get('cache-control'), /no-store/);
});

const phone = (n) => ({
  endpoint: `https://web.push.apple.com/phone-${n}`,
  keys: { p256dh: Buffer.alloc(65, 4).toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') },
});
const notify = (h, body) =>
  fetch(base + '/api/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...h },
    body: JSON.stringify(body),
  });
const all = ['low', 'high', 'back', 'signal'],
  look = async (h, v) => {
    f.v = v;
    await again();
    await db.query('delete from glucose');
    return get('/api/readings', h);
  };
test('notifications need the password, and only real push services are accepted', async () => {
  assert.equal((await notify({}, { action: 'status' })).status, 401);
  assert.equal(
    (await notify({ Authorization: 'Bearer ' + process.env.CRON_SECRET }, { action: 'status' })).status,
    401,
  );
  const h = await signed();
  for (const endpoint of [
    'http://web.push.apple.com/x',
    'https://localhost/x',
    'https://169.254.169.254/x',
    'https://web.push.apple.com.evil.com/x',
    'https://evilpush.apple.com.co/x',
    'https://web.push.apple.com:8443/x',
    'https://a@web.push.apple.com/x',
    'nope',
    5,
  ])
    assert.equal(
      (await notify(h, { action: 'save', kinds: all, subscription: { ...phone(1), endpoint } })).status,
      400,
      String(endpoint),
    );
  for (const bad of [
    { kinds: ['x'], subscription: phone(1) },
    { kinds: 'low', subscription: phone(1) },
    { kinds: all },
    { kinds: all, subscription: { endpoint: phone(1).endpoint } },
  ])
    assert.equal((await notify(h, { action: 'save', ...bad })).status, 400);
  for (const b of [{}, { action: 'off' }, { action: 'test' }]) assert.equal((await notify(h, b)).status, 400);
  assert.equal((await get('/api/notify', h)).status, 405);
  assert.equal((await db.query('select * from devices')).rowCount, 0);
});
test('each phone hears once about what it chose', async () => {
  const h = await signed();
  await notify(h, { action: 'save', kinds: all, subscription: phone(1) });
  await notify(h, { action: 'save', kinds: ['back'], subscription: phone(2) });
  assert.deepEqual((await (await notify(h, { action: 'status', endpoint: phone(2).endpoint })).json()).kinds, ['back']);
  await look(h, 100);
  assert.equal(sent.length, 0);
  await look(h, 62);
  await look(h, 61);
  assert.deepEqual(
    sent.map((s) => [s.to, s.kind]),
    [[phone(1).endpoint, 'low']],
  );
  assert.match(sent[0].title, /^Low: 62/);
  assert.ok(sent[0].opts.vapidDetails.subject.startsWith('https://'));
  assert.ok(sent[0].opts.TTL <= 900);
  await look(h, 110);
  assert.deepEqual(
    sent.slice(1).map((s) => s.kind),
    ['back', 'back'],
  );
  await notify(h, { action: 'off', endpoint: phone(1).endpoint });
  await look(h, 50);
  assert.equal(sent.length, 3);
});
test('the schedule and the widget also send alerts', async () => {
  const h = await signed();
  await notify(h, { action: 'save', kinds: all, subscription: phone(1) });
  f.v = 60;
  await get('/api/refresh', { Authorization: 'Bearer ' + process.env.CRON_SECRET });
  assert.equal(sent.length, 1);
  const { script } = await (await get('/api/widget', h)).json(),
    key = /KEY = "([^"]+)"/.exec(script)[1];
  await look({ Authorization: 'Bearer ' + key }, 120);
  assert.equal(sent.at(-1).kind, 'back');
});
test('a lost signal is told once, even when LibreLinkUp is down', async () => {
  const h = await signed();
  await notify(h, { action: 'save', kinds: all, subscription: phone(1) });
  await get('/api/readings', h);
  await db.query('update glucose set t = t - $1', [60 * 6e4]);
  f.mode = 'html';
  for (let i = 0; i < 3; i++) {
    await again();
    await get('/api/readings', h);
  }
  assert.deepEqual(
    sent.map((s) => s.kind),
    ['signal'],
  );
});
test('a failed notification never hides readings, and a phone that said no is forgotten', async () => {
  const h = await signed();
  await notify(h, { action: 'save', kinds: all, subscription: phone(1) });
  reply = 500;
  assert.equal((await (await look(h, 60)).json()).readings.length, 49);
  assert.equal(sent.length, 2, 'tried twice');
  assert.equal((await db.query('select * from devices')).rowCount, 1);
  await look(h, 110);
  reply = 410;
  await look(h, 60);
  assert.equal((await db.query('select * from devices')).rowCount, 0);
  assert.equal((await notify(h, { action: 'test', endpoint: phone(1).endpoint })).status, 502);
});
test('a new password stops notifications, addresses are stored sealed, and ten devices is the limit', async () => {
  let h = await signed();
  for (let i = 0; i < 12; i++) await notify(h, { action: 'save', kinds: all, subscription: phone(i) });
  assert.equal((await db.query('select * from devices')).rowCount, 10);
  const rows = JSON.stringify([
    (await db.query('select * from devices')).rows,
    (await db.query('select * from kv')).rows,
  ]);
  for (const x of ['push.apple.com', 'privateKey', 'p256dh']) assert.ok(!rows.includes(x), x);
  assert.equal((await notify(h, { action: 'test', endpoint: phone(11).endpoint })).status, 200);
  assert.equal(sent.at(-1).kind, 'test');
  sent.length = 0;
  process.env.APP_PASSWORD = 'another-password';
  h = { Cookie: (await login('another-password')).headers.get('set-cookie').split(';')[0] };
  await look(h, 60);
  assert.equal(sent.length, 0);
  assert.equal((await (await notify(h, { action: 'status', endpoint: phone(11).endpoint })).json()).kinds, null);
});

const later = () => db.query(`update kv set v = jsonb_set(v, '{until}', '0') where k='hold'`);
test('a wrong Libre password waits longer each time', async () => {
  const h = await signed();
  process.env.LIBRE_PASSWORD = 'bad';
  for (let i = 1; i <= 3; i++) {
    assert.equal((await (await get('/api/readings', h)).json()).problem, 'password');
    const hold = await db.get('hold');
    assert.equal(hold.tries, i);
    assert.ok(Math.abs(hold.until - Date.now() - 15 * 6e4 * 2 ** (i - 1)) < 60000, String(hold.until - Date.now()));
    await later();
    await again();
  }
  assert.equal(f.logins, 3);
  await db.query(`update kv set v = jsonb_set(v, '{tries}', '20') where k='hold'`);
  await get('/api/readings', h);
  assert.ok((await db.get('hold')).until - Date.now() <= 864e5, 'never longer than a day');
  await again();
  process.env.LIBRE_PASSWORD = 'libre-pass';
  assert.equal((await (await get('/api/readings', h)).json()).problem, null);
  assert.equal((await db.get('hold')).code, undefined, 'a good login clears the wait');
});
test('an answer LibreLinkUp never gave before is not blamed on the password', async () => {
  f.mode = 'odd';
  const h = await signed();
  assert.equal((await (await get('/api/readings', h)).json()).problem, 'refused');
  await again();
  await get('/api/readings', h);
  assert.equal(f.logins, 1, 'and it waits before trying again');
});
test('a flood of guesses from elsewhere does not lock the owner out', async () => {
  const flood = () =>
    db.query('insert into attempts(who,at) select $1 || n, $2 from generate_series(1,250) n', ['bot', Date.now()]);
  await flood();
  assert.equal((await login('test-password-1')).status, 200);
  for (let i = 0; i < 3; i++) assert.equal((await login('wrong')).status, 401);
  assert.equal((await login('test-password-1')).status, 429, 'but everyone gets fewer tries meanwhile');
});
test('an alert that reached nobody is sent again at the next check', async () => {
  const h = await signed();
  await notify(h, { action: 'save', kinds: all, subscription: phone(1) });
  reply = 500;
  await look(h, 60);
  assert.deepEqual(
    sent.map((s) => s.kind),
    ['low', 'low'],
    'tried twice, failed',
  );
  reply = null;
  await look(h, 59);
  assert.equal(sent.length, 3);
  assert.match(sent[2].title, /^Low: 59/);
  await look(h, 58);
  assert.equal(sent.length, 3, 'told once after it arrived');
  await look(h, 110);
  assert.equal(sent.at(-1).kind, 'back');
  reply = 500;
  for (let i = 0; i < 6; i++) await look(h, 60 - i);
  assert.equal(sent.length, 4 + 4 * 2, 'a phone that never answers is tried four times, then let go');
});
test('readings older than a year are removed', async () => {
  await db.query("insert into glucose(who,t,v) values('x',$1,100),('x',$2,100)", [
    Date.now() - 400 * 864e5,
    Date.now() - 300 * 864e5,
  ]);
  await get('/api/readings', await signed());
  assert.deepEqual((await db.query("select count(*)::int n from glucose where who='x'")).rows[0], { n: 1 });
});
