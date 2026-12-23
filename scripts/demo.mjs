// npm run demo: the real dashboard with invented readings. No accounts, no database.
//   http://localhost:1340         the dashboard (add ?high, ?low, ?stale or ?gaps once to switch the story)
//   http://localhost:1340/widgets the iPhone widget in every size
import fs from 'node:fs';
import { site } from '../test/site.mjs';
import { build } from '../api/widget.js';
const MIN = 6e4,
  HOUR = 36e5,
  STATES = ['ok', 'high', 'low', 'stale'];
let state = 'ok';
export function invented(kind, now = Date.now()) {
  const end = now - (kind === 'stale' ? 48 : 2) * MIN,
    start = end - 7.6 * 24 * HOUR,
    out = [],
    bump = (h, at, size, w) => size * Math.exp(-(((h - at) / w) ** 2));
  const tail = {
    ok: [150, 141, 131, 122, 116, 113],
    high: [128, 139, 158, 181, 203, 221],
    low: [112, 101, 91, 81, 72, 64],
    stale: [150, 141, 131, 122, 116, 113],
  }[kind];
  for (let t = end - Math.floor((end - start) / (15 * MIN)) * 15 * MIN; t <= end; t += 15 * MIN) {
    const d = new Date(t),
      h = d.getHours() + d.getMinutes() / 60,
      k = d.getDate(),
      r = (n) => (Math.sin(k * 12.9898 + n * 78.233) * 43758.5453) % 1,
      wob = Math.sin(t / 2.1e6) * 4 + Math.sin(t / 5.7e6) * 5;
    out.push({
      t,
      v: Math.round(
        108 +
          wob +
          bump(h, 8.6 + r(1) * 0.5, 52 + r(2) * 30, 1.1) +
          bump(h, 13.4 + r(3) * 0.6, 48 + r(4) * 34, 1.3) +
          bump(h, 20.2 + r(5) * 0.6, 58 + r(6) * 32, 1.5) -
          bump(h, 4 + r(7), k % 3 ? 12 : 46, 1),
      ),
    });
  }
  const n = out.length;
  tail.forEach((v, i) => (out[n - tail.length + i].v = v));
  for (let i = 1; i <= 4; i++) {
    const p = out[n - tail.length - i];
    p.v = Math.round(p.v + (tail[0] - p.v) * (1 - i / 5));
  }
  return out;
}
// The usual day with two stretches missing: one short enough to guess across, one too long
const gappy = (now = Date.now()) =>
  invented('ok', now).filter((r) => {
    const ago = (now - r.t) / HOUR;
    return !(ago > 2 && ago < 3.5) && !(ago > 6 && ago < 10.5);
  });
if (process.argv[1]?.endsWith('demo.mjs')) {
  const send = (r, type, body) => {
    r.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    r.end(body);
  };
  const page = await site({
    '/api/readings': (q, r) =>
      send(
        r,
        'application/json',
        JSON.stringify({ readings: state === 'gaps' ? gappy() : invented(state), problem: null }),
      ),
    '/api/widget': (q, r) =>
      send(
        r,
        'application/json',
        JSON.stringify({ script: '// This is only the demo. Copy the widget from your own dashboard.' }),
      ),
    '/api/notify': (q, r) => {
      let s = '';
      q.on('data', (c) => (s += c)).on('end', () => {
        const b = JSON.parse(s || '{}');
        send(r, 'application/json', JSON.stringify({ key: 'BA'.padEnd(87, 'A'), kinds: b.kinds ?? null }));
      });
    },
    '/api/logout': (q, r) => send(r, 'application/json', '{}'),
    '/widgets': (q, r) => {
      r.removeHeader('Content-Security-Policy');
      send(
        r,
        'text/html',
        '<!doctype html><meta charset=utf-8><title>Widgets</title><style>body{margin:32px;background:#FBF4E4;color:#191714;display:flex;flex-wrap:wrap;gap:24px;font:15px system-ui}figure{margin:0}figcaption{margin-top:8px}</style><script>window.overflow=[]</script><script src=/widgets.js></script>',
      );
    },
    '/widgets.js': (q, r) =>
      send(
        r,
        'text/javascript',
        fs.readFileSync('test/scriptable.js', 'utf8') +
          `;window.code_=${JSON.stringify(build('http://localhost:1340', 'demo'))};window.sets=${JSON.stringify({ ...Object.fromEntries(STATES.map((s) => [s, invented(s)])), gaps: gappy() })};window.phone=[393,852];if(!location.search)addEventListener('load',async()=>{for(const s of ['ok','high','low','stale','gaps'])for(const [f,z] of [['small',[158,158]],['medium',[338,158]],['large',[338,354]]]){window.data=sets[s];await run(code_,f,z,s+', '+f)}})`,
      ),
  });
  const plain = page.listeners('request')[0];
  page.removeAllListeners('request');
  page.on('request', (q, r) => {
    const s = q.url.split('?')[1];
    if (q.url.startsWith('/?') && [...STATES, 'gaps'].includes(s)) state = s;
    plain(q, r);
  });
  page.listen(1340, '127.0.0.1', () =>
    console.log(
      'Dashboard  http://localhost:1340\nWidgets    http://localhost:1340/widgets\nInvented readings only. Press Ctrl+C to stop.',
    ),
  );
}
