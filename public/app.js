import * as L from './logic.js';
const $ = (id) => document.getElementById(id),
  C = { ok: '#8EDB7A', out: '#FF7A66' };
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hm = (t) => {
  const d = new Date(t);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
const fullDay = (t) => new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let rs = [],
  loaded = false,
  failed = false,
  problem = null,
  view = matchMedia('(max-width: 900px)').matches ? 'r12' : 'r24',
  win = L.windowOf(view, Date.now()),
  at = null,
  raf = 0,
  shown = '',
  top_ = 260;

const WHY = {
  password: "LibreLinkUp didn't accept the login. Check it in Vercel's settings.",
  terms: 'LibreLinkUp has new terms. Open the LibreLinkUp app and accept them.',
  blocked: 'LibreLinkUp is refusing this server.',
  refused: "LibreLinkUp gave an answer I don't understand. Trying again in a few minutes.",
  busy: 'LibreLinkUp asked to slow down. Trying again in a few minutes.',
  unreachable: "LibreLinkUp isn't answering. I will keep trying.",
  choose: 'This account follows more than one person. Choose one in the settings.',
  nobody: 'Nobody is sharing readings with this LibreLinkUp account.',
  settings: "The LibreLinkUp login is missing from Vercel's settings.",
};
const DROP = 'M200 72C214 112 306 166 306 226A106 106 0 0 1 94 226C94 166 186 112 200 72Z';
const SHAPE = {
  ok: L.wavy(124, 10, 8, 200),
  high: L.wavy(126, 11, 14, 200, true),
  low: DROP,
  stale: L.wavy(124, 10, 5, 200),
  empty: L.wavy(124, 10, 5, 200),
};

function drawNow(now) {
  const s = L.status(rs, now);
  document.body.dataset.mode = s.mode;
  $('head').textContent = !loaded && failed ? "Can't connect" : loaded ? s.head : 'One moment';
  $('say').textContent = !loaded && failed ? 'No connection' : loaded ? s.say : 'Loading readings';
  $('num').textContent = s.ago ? Math.round(s.last.v) : loaded || failed ? '?' : '';
  $('arrow').toggleAttribute('hidden', s.arrow === null);
  if (s.arrow !== null) $('arrow').style.transform = `rotate(${s.arrow}deg)`;
  $('note').textContent =
    !loaded && failed
      ? 'Check your internet. I will keep trying.'
      : s.mode === 'stale'
        ? `Last one was ${Math.round(s.last.v)} at ${hm(s.last.t)}${s.last.t < L.midnight(now) ? ' on ' + NAMES[new Date(s.last.t).getDay()] : ''}. ${WHY[problem] || 'Open the Libre app for the current number.'}`
        : s.ago
          ? `mg/dL, updated ${s.ago}`
          : loaded
            ? WHY[problem] || 'New readings show up here by themselves.'
            : '';
  $('theme').content = getComputedStyle(document.body).getPropertyValue('--card').trim();
  $('shape').setAttribute('d', SHAPE[s.mode]);
  $('arcs').innerHTML = L.ring(rs, now - 24 * L.HOUR, now, { r: 184, w: 12, gap: 1, c: 200 })
    .map((q) => `<path d="${q.d}"${q.red ? ' class="red"' : ''}></path>`)
    .join('');
  const a = (L.clock(now) * Math.PI) / 180;
  $('dot').setAttribute('cx', 200 + 184 * Math.sin(a));
  $('dot').setAttribute('cy', 200 - 184 * Math.cos(a));
  document.title = s.ago ? `${Math.round(s.last.v)} ${s.say}` : loaded ? s.say : 'Glucose';
  $('icon').href =
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><path d="${SHAPE[s.mode]}" transform="translate(-100 -100) scale(1.5)" fill="${{ ok: '#2B9348', high: '#EE3F2B', low: '#EE3F2B' }[s.mode] || '#9A907A'}"/></svg>`,
    );
}

function drawPeriod(now) {
  const [a, b] = L.windowOf(view, now),
    s = L.stats(rs, a, b),
    day = view[0] === 'd' ? Number(view.slice(3)) : null,
    pop = shown !== view;
  shown = view;
  $('title').textContent = day === null ? `Last ${view.slice(1)} hours` : day === 0 ? 'Today' : fullDay(a);
  $('ranges')
    .querySelectorAll('button')
    .forEach((x) => x.setAttribute('aria-pressed', x.dataset.v === view));
  const drop = 'M80 10C88 36 146 66 146 98A62 58 0 0 1 14 98C14 66 72 36 80 10Z',
    v = (x, u = '') => (s ? x + u : '?');
  $('stickers').innerHTML = [
    ['#F7D767', L.wavy(66, 7, 8, 80), s?.pct == null ? '?' : s.pct + '%', 'in range'],
    ['#F7B9DC', L.wavy(63, 10, 4, 80), v(s?.avg), 'average'],
    ['#B9CDF2', L.wavy(68, 7, 12, 80, true), v(s?.hi), 'highest'],
    ['#D9C6F5', drop, v(s?.lo), 'lowest'],
  ]
    .map(
      ([c, d, n, l]) =>
        `<div class="st${pop ? ' pop' : ''}"><svg aria-hidden="true" viewBox="0 0 160 160"><path d="${d}" fill="${c}" stroke="${c}" stroke-width="8" stroke-linejoin="round"></path></svg><b>${n}</b><span>${l}</span></div>`,
    )
    .join('');
  const focus = document.activeElement?.dataset?.v;
  $('week').innerHTML = [6, 5, 4, 3, 2, 1, 0]
    .map((d) => {
      const [x, y] = L.windowOf('day' + d, now),
        q = L.stats(rs, x, Math.min(y, now)),
        name = d ? NAMES[new Date(x).getDay()] : 'Today';
      return `<button type="button" data-v="day${d}" aria-pressed="${day === d}" aria-label="${d ? fullDay(x) : 'Today'}, ${!q ? 'no readings' : q.pct == null ? 'too few readings' : q.pct + '% in range'}"${q ? '' : ' disabled'}>${name}<span class="dayring"><svg aria-hidden="true" viewBox="0 0 100 100"><circle cx="50" cy="50" r="42"></circle>${L.ring(
        rs,
        x,
        Math.min(y, now),
        { r: 42, w: 8, gap: 1.5, c: 50 },
      )
        .map((p) => `<path d="${p.d}"${p.red ? ' class="red"' : ''}></path>`)
        .join('')}</svg>${q?.pct != null ? `<b>${q.pct}%</b>` : ''}</span></button>`;
    })
    .join('');
  if (focus?.startsWith('day')) $('week').querySelector(`[data-v=${focus}]`)?.focus({ preventScroll: true });
}

function drawChart(now) {
  const [a, b] = win,
    W = b - a,
    X = (t) => ((t - a) / W) * 1000,
    near = rs.filter((r) => r.t >= a - L.GAP && r.t <= b + L.GAP),
    inside = rs.filter((r) => r.t >= a && r.t <= b);
  top_ = Math.max(260, ...inside.map((r) => Math.ceil((r.v + 25) / 20) * 20));
  const Y = (v) => ((top_ - Math.max(40, v)) / (top_ - 40)) * 220,
    y1 = Y(L.HIGH),
    y2 = Y(L.LOW),
    pct = (y) => y / 2.2;
  $('band').style.cssText = `top:${pct(y1)}%;height:${pct(y2 - y1)}%`;
  let line = '',
    hi = '',
    lo = '';
  for (const run of L.runs(near)) {
    const p = run.map((r) => [X(r.t), Y(r.v)]),
      d = L.curve(p);
    line += d;
    if (p.length > 1) {
      const s = p[0][0].toFixed(1),
        e = p[p.length - 1][0].toFixed(1);
      hi += `${d}L${e} ${y1}L${s} ${y1}Z`;
      lo += `${d}L${e} ${y2}L${s} ${y2}Z`;
    }
  }
  // A straight dashed line across short gaps. It is a guess, so it has no colour, no number and no part in the stats.
  const guess = L.bridges(rs)
    .filter(([p, q]) => q.t >= a && p.t <= b)
    .map(([p, q]) => `M${X(p.t).toFixed(1)} ${Y(p.v).toFixed(2)}L${X(q.t).toFixed(1)} ${Y(q.v).toFixed(2)}`)
    .join('');
  $('guessnote').hidden = !guess;
  const box = (id, y, h) => `<clipPath id="${id}"><rect x="-8" y="${y}" width="1016" height="${h}"></rect></clipPath>`;
  $('svg').innerHTML =
    `<defs>${box('h', -20, y1 + 20)}${box('o', y1, y2 - y1)}${box('l', y2, 260)}${box('g', -20, 300)}</defs><path class="guess" d="${guess}" clip-path="url(#g)"></path><path d="${hi}" clip-path="url(#h)" fill="#FFC2B5"></path><path d="${lo}" clip-path="url(#l)" fill="#FFC2B5"></path>` +
    [
      ['o', '#2B9348'],
      ['h', '#EE3F2B'],
      ['l', '#EE3F2B'],
    ]
      .map(([k, c]) => `<path class="line" d="${line}" clip-path="url(#${k})" stroke="${c}"></path>`)
      .join('');
  const last = rs[rs.length - 1];
  let m = `<span class="lv" style="top:${pct(y1)}%">180</span><span class="lv" style="top:${pct(y2)}%">70</span>`;
  if (loaded && !inside.length) m += '<div class="none">No readings here yet</div>';
  const near2 = []; // keep labels from covering each other
  if (at === null)
    for (const k of L.peaks(rs, a, b).sort((p, q) => (q.v - p.v) * p.k)) {
      const x = X(k.t) / 10;
      if (x < 3 || x > 95 || near2.some((q) => q.k === k.k && Math.abs(q.x - x) < 7)) continue;
      near2.push({ x, k: k.k });
      m += `<span class="peak" style="left:${x}%;top:${pct(Y(k.v))}%;transform:translate(-50%,${k.k > 0 ? '-145%' : '45%'})">${Math.round(k.v)}</span>`;
    }
  if (at === null && last && Math.abs(b - now) < 2 * L.MIN && last.t >= a)
    m += `<div class="end" style="left:${X(last.t) / 10}%;top:${pct(Y(last.v))}%;background:${now - last.t > L.STALE ? '#CFC6B2' : L.zone(last.v) ? C.out : C.ok}"></div>`;
  $('marks').innerHTML = m;
  const r = at !== null ? rs.find((q) => q.t === at && q.t >= a && q.t <= b) : null;
  if (r) {
    const x = X(r.t) / 10,
      y = pct(Y(r.v)),
      old = r.t < L.midnight(now);
    $('tip').innerHTML =
      `<div class="rule" style="left:${x}%"></div><div class="pt" style="left:${x}%;top:${y}%;background:${L.zone(r.v) ? C.out : C.ok}"></div><div class="tip" style="left:${x}%;top:${y}%;transform:translate(${x > 65 ? 'calc(-100% - 18px)' : '18px'},${y > 25 ? 'calc(-100% - 8px)' : '12px'})"><b>${Math.round(r.v)}</b><span>${old ? NAMES[new Date(r.t).getDay()] + ' ' : ''}${hm(r.t)}</span></div>`;
  } else $('tip').innerHTML = '';
  const h = W / L.HOUR,
    step = h <= 4 ? 1 : h <= 8 ? 2 : h <= 16 ? 3 : 4,
    d = new Date(a);
  d.setMinutes(0, 0, 0);
  let t = '';
  for (let i = 0; i < 30; i++, d.setHours(d.getHours() + 1)) {
    const x = X(+d) / 10;
    if (x > 97) break;
    if (x < 3 || d.getHours() % step) continue;
    const mid = d.getHours() === 0;
    t += `<span${mid ? ' class="day"' : ''} style="left:${x}%">${mid ? NAMES[d.getDay()] : hm(+d)}</span>`;
  }
  $('ticks').innerHTML = t;
}

function draw() {
  const now = Date.now();
  drawNow(now);
  drawPeriod(now);
  if (!raf) {
    win = L.windowOf(view, now);
    drawChart(now);
  }
}
function show(v) {
  if (v === view) return;
  view = v;
  at = null;
  const now = Date.now(),
    from = win,
    to = L.windowOf(v, now),
    t0 = performance.now();
  drawPeriod(now);
  cancelAnimationFrame(raf);
  raf = 0;
  if (calm.matches || document.hidden) {
    win = to;
    return drawChart(now);
  }
  const f = (n) => {
    const q = Math.min(1, Math.max(0, (n - t0) / 620)),
      e = q === 1 ? 1 : 1 - 2 ** (-10 * q);
    win = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e];
    raf = q < 1 ? requestAnimationFrame(f) : 0;
    drawChart(now);
  };
  raf = requestAnimationFrame(f);
}
async function load() {
  try {
    const r = await fetch('/api/readings', { cache: 'no-store' });
    if (r.status === 401) return signIn();
    if (!r.ok) throw 0;
    const d = await r.json();
    rs = L.clean(d.readings);
    problem = d.problem;
    $('login').hidden = true;
    $('app').hidden = false;
    loaded = true;
    failed = false;
  } catch {
    failed = true;
    if ($('login').hidden) $('app').hidden = false;
  }
  draw();
}
function signIn() {
  rs = [];
  loaded = false;
  script = null;
  for (const d of ['widget', 'notify']) if ($(d).open) $(d).close();
  $('app').hidden = true;
  document.title = 'Glucose';
  if ($('login').hidden) {
    $('login').hidden = false;
    $('password').focus();
  }
}
const post = (url, body) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
let script = null;
$('loginshape').setAttribute('d', L.wavy(170, 16, 8, 200));
$('login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = $('login').querySelector('button');
  b.disabled = true;
  $('loginerror').textContent = '';
  try {
    const r = await post('/api/login', { password: $('password').value });
    if (r.ok) {
      $('password').value = '';
      await load();
    } else {
      $('loginerror').textContent =
        r.status === 401
          ? "That password isn't right."
          : r.status === 429
            ? 'Too many tries. Wait 15 minutes.'
            : 'Something went wrong. Try again.';
      $('password').select();
    }
  } catch {
    $('loginerror').textContent = 'No connection. Try again.';
  }
  b.disabled = false;
});
$('logout').addEventListener('click', async () => {
  try {
    if ((await post('/api/logout', {})).ok) signIn();
  } catch {
    /* still signed in, so stay here */
  }
});
$('getwidget').addEventListener('click', async () => {
  $('copied').textContent = '';
  $('widget').showModal();
  try {
    const r = await fetch('/api/widget', { cache: 'no-store' });
    if (r.status === 401) return signIn();
    if (!r.ok) throw 0;
    script = (await r.json()).script;
    $('copy').disabled = false;
  } catch {
    $('copied').textContent = "Couldn't prepare the widget. Close this and try again.";
  }
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(script);
    $('copied').textContent = 'Copied. Now paste it in Scriptable.';
  } catch {
    $('copied').textContent = "Couldn't copy. Try again.";
  }
});
$('closewidget').addEventListener('click', () => $('widget').close());
// Notifications: each phone or computer turns them on for itself
const boxes = [...$('kinds').querySelectorAll('input')],
  chosen = () => boxes.filter((b) => b.checked).map((b) => b.value);
const isIOS =
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const ask = async (body) => {
  const r = await post('/api/notify', body);
  if (r.status === 401) {
    signIn();
    throw 0;
  }
  if (!r.ok) throw 0;
  return r.json();
};
let reg = null,
  sub = null,
  pushKey = null,
  on = false;
function drawNotify(note = '') {
  const blocked = canPush && Notification.permission === 'denied',
    home = !canPush && isIOS && !installed,
    ready = canPush && !blocked;
  $('nsay').textContent = home
    ? 'iPhone allows this only from your home screen. Do this once:'
    : !canPush
      ? "This browser can't show notifications. Try Safari or Chrome, and update it if it's old."
      : blocked
        ? "Notifications are blocked for this page. Allow them in your phone's or browser's settings, then come back."
        : on
          ? 'On for this device only.'
          : 'Get a message when something changes.';
  $('nsteps').hidden = !home;
  $('kinds').hidden = !ready;
  $('non').hidden = !ready || on;
  $('ntest').hidden = $('noff').hidden = !ready || !on;
  $('non').disabled = !pushKey || !chosen().length;
  $('nnote').textContent = note;
}
$('getnotify').addEventListener('click', async () => {
  drawNotify();
  $('notify').showModal();
  if (!canPush || Notification.permission === 'denied') return;
  try {
    reg = await navigator.serviceWorker.register('/sw.js');
    sub = await reg.pushManager.getSubscription();
    const d = await ask({ action: 'status', endpoint: sub?.endpoint });
    pushKey = d.key;
    on = !!sub && !!d.kinds && Notification.permission === 'granted';
    if (on) for (const b of boxes) b.checked = d.kinds.includes(b.value);
    drawNotify();
  } catch {
    drawNotify("Couldn't check notifications. Close this and try again.");
  }
});
$('non').addEventListener('click', async () => {
  const allowed = Notification.requestPermission();
  $('non').disabled = true; // asked first, because phones only allow it right after a tap
  try {
    if ((await allowed) !== 'granted') return drawNotify('Not turned on, because notifications were not allowed.');
    await navigator.serviceWorker.ready;
    if (sub) await sub.unsubscribe();
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(pushKey) });
    await ask({ action: 'save', subscription: sub.toJSON(), kinds: chosen() });
    on = true;
    drawNotify('Done. Send a test to see how it looks.');
  } catch {
    drawNotify("Couldn't turn on notifications. Try again.");
  }
});
$('kinds').addEventListener('change', async (e) => {
  if (!on) return drawNotify();
  try {
    await ask({ action: 'save', subscription: sub.toJSON(), kinds: chosen() });
    drawNotify('Saved.');
  } catch {
    e.target.checked = !e.target.checked;
    drawNotify("Couldn't save that. Try again.");
  }
});
$('ntest').addEventListener('click', async () => {
  $('ntest').disabled = true;
  try {
    await ask({ action: 'test', endpoint: sub.endpoint });
    drawNotify('Sent. It should show up in a few seconds.');
  } catch {
    drawNotify("Couldn't send it. Turn notifications off and on, then try again.");
  }
  $('ntest').disabled = false;
});
$('noff').addEventListener('click', async () => {
  try {
    await ask({ action: 'off', endpoint: sub.endpoint });
    await sub.unsubscribe();
    sub = null;
    on = false;
    drawNotify('Turned off on this device.');
  } catch {
    drawNotify("Couldn't turn them off. Try again.");
  }
});
$('nclose').addEventListener('click', () => $('notify').close());
$('ranges').innerHTML = [3, 6, 12, 24]
  .map((h) => `<button type="button" data-v="r${h}" aria-pressed="false" aria-label="Last ${h} hours">${h}h</button>`)
  .join('');
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-v]');
  if (b && !b.disabled) show(b.dataset.v);
});
const plot = $('plot'),
  seen = () => rs.filter((r) => r.t >= win[0] && r.t <= win[1]),
  scrub = (t) => {
    at = t;
    if (!raf) drawChart(Date.now());
  };
const point = (e) => {
  const s = seen();
  if (!s.length) return;
  const q = plot.getBoundingClientRect(),
    t = win[0] + ((e.clientX - q.left) / q.width) * (win[1] - win[0]);
  scrub(s.reduce((p, r) => (Math.abs(r.t - t) < Math.abs(p.t - t) ? r : p)).t);
};
plot.addEventListener('pointermove', point);
plot.addEventListener('pointerdown', point);
plot.addEventListener('pointerleave', () => scrub(null));
plot.addEventListener('blur', () => scrub(null));
plot.addEventListener('keydown', (e) => {
  const s = seen(),
    d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (e.key === 'Escape') return scrub(null);
  if (!d || !s.length) return;
  e.preventDefault();
  const i = s.findIndex((r) => r.t === at);
  scrub(s[i < 0 ? s.length - 1 : Math.max(0, Math.min(s.length - 1, i + d))].t);
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && $('login').hidden) load();
});
draw();
load();
setInterval(() => {
  if (!document.hidden && $('login').hidden) load();
}, 60000);
