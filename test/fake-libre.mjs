// A stand-in LibreLinkUp for tests: same addresses and answers, invented readings
import http from 'node:http';
import crypto from 'node:crypto';
export function fakeLibre() {
  const f = { mode: 'ok', logins: 0, graphs: 0, token: 'tok1', v: 128, now: () => Date.now() };
  const stamp = (t) => {
    const d = new Date(t),
      h = d.getUTCHours();
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  };
  const m = (t, v, a) => ({ FactoryTimestamp: stamp(t), ValueInMgPerDl: v, ...(a ? { TrendArrow: a } : {}) });
  const server = http.createServer(async (q, r) => {
    let s = '';
    for await (const c of q) s += c;
    const send = (o, c = 200) => {
      r.writeHead(c, { 'Content-Type': 'application/json' });
      r.end(JSON.stringify(o));
    };
    if (f.mode === 'html') {
      r.writeHead(403);
      return r.end('<html>denied</html>');
    }
    if (f.mode === 'busy') return send({ status: 429 }, 429);
    if (q.url === '/llu/auth/login') {
      f.logins++;
      const b = JSON.parse(s);
      if (f.mode === 'odd') return send({ status: 920, data: {} });
      if (b.password !== 'libre-pass') return send({ status: 2, error: { message: 'notAuthenticated' } });
      if (f.mode === 'redirect') {
        f.mode = 'ok';
        return send({ status: 0, data: { redirect: true, region: 'eu2' } });
      }
      return send({
        status: 0,
        data: {
          user: { id: 'user-1' },
          authTicket: { token: f.token, expires: Math.floor(Date.now() / 1000) + 86400 },
        },
      });
    }
    if (
      q.headers.authorization !== 'Bearer ' + f.token ||
      q.headers['account-id'] !== crypto.createHash('sha256').update('user-1').digest('hex')
    )
      return send({ message: 'no' }, 401);
    if (q.url === '/llu/connections')
      return send({
        status: 0,
        data: [
          { patientId: 'p-1', firstName: 'Sam', lastName: 'Example' },
          ...(f.mode === 'two' ? [{ patientId: 'p-2', firstName: 'Alex', lastName: 'Example' }] : []),
        ],
      });
    if (q.url === '/llu/connections/p-1/graph') {
      f.graphs++;
      const n = f.now();
      return send({
        status: 0,
        data: {
          connection: { glucoseMeasurement: m(n, f.v, 4) },
          graphData: Array.from({ length: 48 }, (_, i) =>
            m(n - (48 - i) * 15 * 6e4, Math.round(125 + 60 * Math.sin(i / 5))),
          ),
        },
      });
    }
    if (q.url === '/llu/connections/p-2/graph')
      return send({ status: 0, data: { connection: { glucoseMeasurement: m(f.now(), 90, 3) }, graphData: [] } });
    send({}, 404);
  });
  return {
    ...{},
    f,
    start: (port = 0) =>
      new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`))),
    stop: () => server.close(),
  };
}
