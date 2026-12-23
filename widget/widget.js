// Glucose widget for Scriptable. Copy it from your dashboard: this file holds a private key, so don't share it.
const SITE = '__SITE__',
  KEY = '__KEY__';
const L = (() => {
  /*LOGIC*/
  return { HIGH, LOW, HOUR, MIN, GAP, STALE, zone, clean, runs, bridges, stats, status, peaks, ring, clock };
})();
const INK = '#191714',
  PAPER = '#FBF4E4',
  RED = '#EE3F2B',
  GREEN = '#2B9348';
const LOOK = {
  ok: ['#D8EFB8', '#8EDB7A', '#93CC86'],
  high: ['#FFD3C8', '#FF7A66', '#A9C795'],
  low: ['#FFC9C6', '#FF7A66', '#A9C795'],
};
const look = (m) => LOOK[m] || ['#EDE4CF', '#D9CFB9', '#B9C6A4'];
const rad = Math.PI / 180,
  two = (n) => String(n).padStart(2, '0'),
  hm = (t) => {
    const d = new Date(t);
    return two(d.getHours()) + ':' + two(d.getMinutes());
  };

// Readings: from the dashboard, or the last saved copy when offline
async function load() {
  const fm = FileManager.local(),
    file = fm.joinPath(fm.libraryDirectory(), 'glucose-readings.json');
  let error = null,
    list = null;
  try {
    const q = new Request(SITE + '/api/readings');
    q.headers = { Authorization: 'Bearer ' + KEY };
    q.timeoutInterval = 20;
    const body = await q.loadString();
    if (q.response.statusCode === 401) error = 'key';
    else if (q.response.statusCode !== 200) error = 'offline';
    else {
      list = JSON.parse(body).readings;
      fm.writeString(file, JSON.stringify(list));
    }
  } catch (e) {
    error = 'offline';
  }
  if (!list && error !== 'key' && fm.fileExists(file))
    try {
      list = JSON.parse(fm.readString(file));
    } catch (e) {
      list = null;
    }
  return { rs: L.clean(list || []), error };
}

// Drawing helpers
function canvas(w, h) {
  const c = new DrawContext();
  c.size = new Size(w, h);
  c.opaque = false;
  c.respectScreenScale = true;
  return c;
}
function poly(c, pts, color, width) {
  if (!pts.length) return;
  const p = new Path();
  pts.forEach(([x, y], i) => (i ? p.addLine(new Point(x, y)) : p.move(new Point(x, y))));
  if (!width) {
    p.closeSubpath();
    c.addPath(p);
    c.setFillColor(new Color(color));
    return c.fillPath();
  }
  c.addPath(p);
  c.setStrokeColor(new Color(color));
  c.setLineWidth(width);
  c.strokePath();
}
function disc(c, x, y, r, color) {
  c.setFillColor(new Color(color));
  c.fillEllipse(new Rect(x - r, y - r, r * 2, r * 2));
}
function line(c, pts, color, width) {
  poly(c, pts, color, width);
  for (const p of [pts[0], pts[pts.length - 1]]) disc(c, p[0], p[1], width / 2, color);
}
function round(c, x, y, w, h, r, color) {
  const p = new Path();
  p.addRoundedRect(new Rect(x, y, w, h), r, r);
  c.addPath(p);
  c.setFillColor(new Color(color));
  c.fillPath();
}
function text(c, s, x, y, w, size, { color = INK, bold = false, align = 'Center' } = {}) {
  c.setFont(bold ? Font.boldRoundedSystemFont(size) : Font.semiboldRoundedSystemFont(size));
  c.setTextColor(new Color(color));
  c['setTextAligned' + align]();
  c.drawTextInRect(s, new Rect(x, y - size * 0.6, w, size * 1.3));
}
function blob(c, mode, x, y, r, color) {
  const pts = [];
  if (mode === 'high')
    for (let i = 0; i < 28; i++) {
      const q = r * (i % 2 ? 0.9 : 1.06),
        a = (i * Math.PI) / 14;
      pts.push([x + q * Math.sin(a), y - q * Math.cos(a)]);
    }
  else if (mode === 'low') {
    const k = r * 0.86;
    for (let a = -138; a <= 138; a += 4) pts.push([x - k * Math.sin(a * rad), y + r * 0.16 + k * Math.cos(a * rad)]);
    pts.push([x, y - r * 1.2]);
  } else {
    const n = mode === 'ok' ? 8 : 5;
    for (let a = 0; a < 360; a += 2) {
      const q = r * (0.95 + 0.075 * Math.cos(a * n * rad));
      pts.push([x + q * Math.sin(a * rad), y - q * Math.cos(a * rad)]);
    }
  }
  poly(c, pts, color);
}
function arrow(c, x, y, r, deg, color, width) {
  const t = deg * rad,
    q = (a, b) => [x + a * Math.cos(t) - b * Math.sin(t), y + a * Math.sin(t) + b * Math.cos(t)];
  line(c, [q(-r, 0), q(r, 0)], color, width);
  line(c, [q(r * 0.2, -r * 0.8), q(r, 0), q(r * 0.2, r * 0.8)], color, width);
}
// Smooth line through the readings that never bends past one
function smooth(p) {
  if (p.length < 3) return p;
  const n = p.length,
    k = [],
    m = [],
    out = [];
  for (let i = 0; i < n - 1; i++) k.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  for (let i = 0; i < n; i++)
    m.push(
      i === 0 ? k[0] : i === n - 1 ? k[n - 2] : k[i - 1] * k[i] <= 0 ? 0 : (2 * k[i - 1] * k[i]) / (k[i - 1] + k[i]),
    );
  for (let i = 0; i < n - 1; i++) {
    const h = p[i + 1][0] - p[i][0];
    for (let j = 0; j < 8; j++) {
      const t = j / 8,
        a = t * t,
        b = a * t;
      out.push([
        p[i][0] + h * t,
        (2 * b - 3 * a + 1) * p[i][1] +
          (b - 2 * a + t) * h * m[i] +
          (3 * a - 2 * b) * p[i + 1][1] +
          (b - a) * h * m[i + 1],
      ]);
    }
  }
  return [...out, p[n - 1]];
}
function chart(c, rs, now, hours, x, y, w, h, { mono = false, width = 4 } = {}) {
  const a = now - hours * L.HOUR,
    near = rs.filter((r) => r.t >= a && r.t <= now),
    top = Math.max(230, ...near.map((r) => r.v + 20)),
    X = (t) => x + ((t - a) / (now - a)) * w,
    Y = (v) => y + ((top - Math.max(45, v)) / (top - 45)) * h;
  if (mono) {
    c.setFillColor(new Color('#FFFFFF', 0.22));
    c.fillRect(new Rect(x, Y(L.HIGH), w, Y(L.LOW) - Y(L.HIGH)));
  } else round(c, x, Y(L.HIGH), w, Y(L.LOW) - Y(L.HIGH), 10, '#DFF0C2');
  // A dotted straight line across short gaps: a guess, so it gets no colour
  for (const [p, q] of L.bridges(rs)) {
    if (q.t < a || p.t > now) continue;
    const t0 = Math.max(p.t, a),
      from = [X(t0), Y(p.v + ((q.v - p.v) * (t0 - p.t)) / (q.t - p.t))],
      to = [X(q.t), Y(q.v)],
      n = Math.floor(Math.hypot(to[0] - from[0], to[1] - from[1]) / (width * 1.6));
    c.setFillColor(mono ? new Color('#FFFFFF', 0.6) : new Color('#9A907A'));
    for (let i = 1; i < n; i++) {
      const dx = from[0] + ((to[0] - from[0]) * i) / n,
        dy = from[1] + ((to[1] - from[1]) * i) / n,
        r = width * 0.3;
      c.fillEllipse(new Rect(dx - r, dy - r, r * 2, r * 2));
    }
  }
  for (const run of L.runs(near)) {
    if (run.length === 1) {
      disc(c, X(run[0].t), Y(run[0].v), width / 2, mono ? '#FFFFFF' : L.zone(run[0].v) ? RED : GREEN);
      continue;
    }
    const pts = smooth(run.map((r) => [r.t, r.v]));
    let part = [pts[0]],
      z = L.zone(pts[0][1]);
    const flush = () => {
      if (part.length > 1)
        line(
          c,
          part.map(([t, v]) => [X(t), Y(v)]),
          mono ? '#FFFFFF' : z ? RED : GREEN,
          width,
        );
    };
    for (let i = 1; i < pts.length; i++) {
      const q = L.zone(pts[i][1]);
      if (q !== z) {
        const [p0, p1] = [pts[i - 1], pts[i]],
          edge = z > 0 || q > 0 ? L.HIGH : L.LOW,
          cut = [p0[0] + ((p1[0] - p0[0]) * (edge - p0[1])) / (p1[1] - p0[1]), edge];
        part.push(cut);
        flush();
        part = [cut];
        z = q;
      }
      part.push(pts[i]);
    }
    flush();
  }
  const last = near[near.length - 1];
  if (last && !mono) {
    disc(c, X(last.t), Y(last.v), 6, INK);
    disc(c, X(last.t), Y(last.v), 3.4, L.zone(last.v) ? '#FF7A66' : '#8EDB7A');
  }
  if (!near.length && !mono) text(c, 'No readings here yet', x, (Y(L.HIGH) + Y(L.LOW)) / 2, w, 13);
  return { X, Y };
}
function ticks(c, now, hours, X, x, y, w) {
  const step = hours > 8 ? 3 : 2,
    d = new Date(now - hours * L.HOUR);
  d.setMinutes(0, 0, 0);
  for (let i = 0; i <= hours + 1; i++, d.setHours(d.getHours() + 1)) {
    const p = X(+d);
    if (d.getHours() % step || p < x + 14 || p > x + w - 14) continue;
    text(c, hm(+d), p - 20, y, 40, 11, { color: '#5E574A' });
  }
}
function dial(c, rs, now, x, y, r, w, color) {
  const at = (a, q = r) => [x + q * Math.sin(a * rad), y - q * Math.cos(a * rad)],
    arc = (a, b) => {
      const p = [];
      for (let q = a; q < b; q += 2) p.push(at(q));
      p.push(at(b));
      return p;
    };
  c.setStrokeColor(new Color('#FFFFFF', 0.55));
  c.setLineWidth(w);
  c.strokeEllipse(new Rect(x - r, y - r, r * 2, r * 2));
  for (const q of L.ring(rs, now - 24 * L.HOUR, now, { r, w, gap: 1, c: 0 })) {
    const n = q.d.match(/-?[\d.]+/g).map(Number),
      a = Math.atan2(n[0], -n[1]) / rad;
    let b = Math.atan2(n[7], -n[8]) / rad;
    while (b < a) b += 360;
    line(c, arc(a, b), q.red ? RED : color, w);
  }
  const p = at(L.clock(now));
  disc(c, p[0], p[1], w * 0.62, INK);
}
const short = (s) =>
  ({ stale: 'No signal', empty: 'No readings' })[s.mode] || s.say.replace(', in range', '').replace(' and ', ', ');
function pill(c, s, x, y, size) {
  const t = short(s),
    chars = [...t].reduce((n, x) => n + (/[ilt,. ]/.test(x) ? 0.31 : /[A-Zmw]/.test(x) ? 0.72 : 0.58), 0) * size,
    has = s.arrow !== null,
    w = chars + (has ? size * 1.5 : 0) + size * 1.6,
    h = size * 1.95;
  round(c, x - w / 2, y - h / 2, w, h, h / 2, INK);
  if (has) arrow(c, x - w / 2 + size * 1.35, y, size * 0.42, s.arrow, '#FFFFFF', size * 0.17);
  if (has) text(c, t, x - w / 2 + size * 2.25, y, w - size * 2.25, size, { color: '#FFFFFF', align: 'Left' });
  else text(c, t, x - w / 2, y, w, size, { color: '#FFFFFF' });
}
const number = (s) => (s.ago ? String(Math.round(s.last.v)) : '?');

// Every size keeps a live "how old" line, because iPhone decides when a widget refreshes
function age(stack, s, size, color) {
  if (!s.last) {
    const t = stack.addText('Open the dashboard');
    t.font = Font.mediumRoundedSystemFont(size);
    t.textColor = color;
    t.centerAlignText();
    return;
  }
  const d = stack.addDate(new Date(s.last.t));
  d.applyRelativeStyle();
  d.font = Font.mediumRoundedSystemFont(size);
  d.textColor = color;
  d.lineLimit = 1;
  d.minimumScaleFactor = 0.7;
  d.centerAlignText();
}
function put(stack, c, w, h) {
  const i = stack.addImage(c.getImage());
  i.imageSize = new Size(w, h);
  return i;
}
function hero(rs, s, now, w, h, big) {
  const c = canvas(w, h),
    [, b, arc] = look(s.mode),
    pillSize = big ? 13 : 12,
    r = Math.min(w * 0.5 - (big ? 12 : 16), (h - pillSize * 2 - 20) / 2),
    y = r + 13;
  if (big) dial(c, rs, now, w / 2, y, r - 3, 6, arc);
  const q = big ? r * 0.7 : r;
  blob(c, s.mode, w / 2, y, q, b);
  text(c, number(s), 0, y + (s.mode === 'low' ? q * 0.14 : 0), w, q * (number(s).length > 2 ? 0.78 : 0.92), {
    bold: true,
  });
  if (!big) pill(c, s, w / 2, h - pillSize - 1, pillSize);
  return c;
}
function home(family, data, now) {
  const { rs, error } = data,
    s = L.status(rs, now),
    W = new ListWidget(),
    [card] = look(s.mode),
    foot = 24;
  W.setPadding(0, 0, 0, 0);
  W.backgroundColor = new Color(card);
  W.spacing = 0;
  if (error === 'key') {
    W.setPadding(16, 16, 16, 16);
    const t = W.addText('Copy the widget again from your dashboard');
    t.font = Font.boldRoundedSystemFont(15);
    t.textColor = new Color(INK);
    t.minimumScaleFactor = 0.7;
    return W;
  }
  const [sm, wide, tall] = sizes(),
    ink = new Color(INK);
  // The panel is the widget's own background, which always fills it, so no strip shows if a phone's real size differs from the table
  const panel = (w, h, x, y, r) => {
    const c = canvas(w, h);
    c.setFillColor(new Color(card));
    c.fillRect(new Rect(0, 0, w, h));
    round(c, x, y, w - x + (x ? 40 : 0), h - y + (y ? 40 : 0), r, PAPER);
    W.backgroundImage = c.getImage();
  };
  const column = (parent, c, w, h) => {
    const v = parent.addStack();
    v.layoutVertically();
    v.size = new Size(w, h);
    v.spacing = 0;
    put(v, c, w, h - foot);
    const f = v.addStack();
    f.size = new Size(w, foot - 7);
    f.centerAlignContent();
    age(f, s, 12, ink);
    v.addSpacer(7);
  };
  if (family === 'small') {
    column(W, hero(rs, s, now, sm, sm - foot), sm, sm);
    return W;
  }
  if (family === 'medium') {
    const lw = Math.round(sm * 0.94),
      rw = wide - lw,
      row = W.addStack();
    row.spacing = 0;
    row.size = new Size(wide, sm);
    column(row, hero(rs, s, now, lw, sm - foot), lw, sm);
    panel(wide, sm, lw, 0, 22);
    const c = canvas(rw, sm);
    text(c, 'Last 6 hours', 16, 22, rw - 32, 14, { bold: true, align: 'Left' });
    const { X } = chart(c, rs, now, 6, 16, 40, rw - 34, sm - 74);
    ticks(c, now, 6, X, 16, sm - 18, rw - 34);
    put(row, c, rw, sm);
    return W;
  }
  const th = Math.round(tall * 0.51),
    lw = Math.round(wide * 0.52),
    rw = wide - lw,
    row = W.addStack();
  row.spacing = 0;
  row.size = new Size(wide, th);
  column(row, hero(rs, s, now, lw, th - foot, true), lw, th);
  const c = canvas(rw, th),
    q = L.stats(rs, now - 24 * L.HOUR, now);
  text(c, s.head, 0, 34, rw - 12, 19, { bold: true });
  pill(c, s, (rw - 12) / 2, 66, 12);
  const pair = [
      ['#F7D767', 'ok', q && q.pct != null ? q.pct + '%' : '?', 'in range'],
      ['#B9CDF2', 'high', q ? String(q.avg) : '?', 'average'],
    ],
    r = Math.min((rw - 24) / 4, (th - 96) / 2);
  pair.forEach(([color, shape, v, l], i) => {
    const x = (rw - 12) * (i ? 0.76 : 0.24),
      y = 90 + (th - 98) / 2;
    blob(c, shape, x, y, r, color);
    text(c, v, x - r, y - r * 0.16, r * 2, r * 0.52, { bold: true });
    text(c, l, x - r, y + r * 0.34, r * 2, Math.max(9, r * 0.27));
  });
  put(row, c, rw, th);
  const bh = tall - th,
    p = canvas(wide, bh);
  panel(wide, tall, 0, th, 26);
  text(p, 'Last 12 hours', 20, 26, wide - 40, 16, { bold: true, align: 'Left' });
  const { X, Y } = chart(p, rs, now, 12, 44, 48, wide - 64, bh - 84, { width: 5 });
  for (const v of [180, 70]) text(p, String(v), 6, Y(v), 32, 11, { color: '#5E574A', align: 'Right' });
  ticks(p, now, 12, X, 44, bh - 20, wide - 64);
  put(W, p, wide, bh);
  return W;
}
// Two lock screen widgets side by side read as one full-row graph: give one the Parameter "left" and the other "right".
// iPhone leaves a gap between them, so the time axis runs on behind the gap and the line meets on both sides.
function half(W, left, rs, s, now, title) {
  const w = 160,
    h = 30,
    hours = 12,
    full = w * 2.1,
    white = Color.white();
  const row = (height) => {
    const r = W.addStack();
    r.size = new Size(0, height);
    r.centerAlignContent();
    return r;
  };
  const label = (r, t, size, bold) => {
    const x = r.addText(t);
    x.font = bold ? Font.boldRoundedSystemFont(size) : Font.mediumRoundedSystemFont(size);
    x.textColor = white;
    x.lineLimit = 1;
    x.minimumScaleFactor = 0.6;
    return x;
  };
  W.spacing = 1;
  const top = row(22);
  if (left) {
    label(top, title, 18, true);
    top.addSpacer();
  } else {
    top.addSpacer();
    if (s.last) {
      const d = top.addDate(new Date(s.last.t));
      d.applyRelativeStyle();
      d.font = Font.mediumRoundedSystemFont(13);
      d.textColor = white;
      d.lineLimit = 1;
      d.minimumScaleFactor = 0.7;
      d.rightAlignText();
    } else label(top, 'Open the dashboard', 12);
  }
  // No fixed size: the picture stretches to the widget's own width, so both halves reach the edges on every iPhone
  const c = canvas(w, h);
  chart(c, rs, now, hours, left ? 2 : 2 - (full - w), 1, full - 4, h - 2, { mono: true, width: 2.5 });
  W.addImage(c.getImage());
  const foot = row(14);
  if (left) {
    label(foot, hm(now - hours * L.HOUR), 11);
    foot.addSpacer();
  } else {
    foot.addSpacer();
    label(foot, 'now', 11);
  }
  return W;
}
function lock(family, data, now, side) {
  const { rs, error } = data,
    s = L.status(rs, now),
    W = new ListWidget(),
    white = Color.white(),
    sign = s.arrow === null ? '' : { 90: '↓', 45: '↘', 0: '→', '-45': '↗', '-90': '↑' }[s.arrow],
    word = { high: 'High', low: 'Low' }[s.mode] || '';
  const say = (t, size, bold) => {
    const x = W.addText(t);
    x.font = bold ? Font.boldRoundedSystemFont(size) : Font.mediumRoundedSystemFont(size);
    x.textColor = white;
    x.lineLimit = 1;
    x.minimumScaleFactor = 0.6;
    return x;
  };
  if (family === 'accessoryInline') {
    W.addText(
      error === 'key'
        ? 'Copy the widget again'
        : s.ago
          ? `${number(s)} ${sign} ${word} ${hm(s.last.t)}`.replace(/ +/g, ' ')
          : 'No signal',
    );
    return W;
  }
  W.setPadding(0, 0, 0, 0);
  if (family === 'accessoryCircular') {
    W.addAccessoryWidgetBackground = true;
    W.spacing = 0;
    if (word) say(word, 10).centerAlignText();
    say(number(s), 22, true).centerAlignText();
    say(s.ago ? `${sign} ${hm(s.last.t)}`.trim() : 'No signal', 10).centerAlignText();
    return W;
  }
  const title = error === 'key' ? 'Copy widget again' : s.ago ? `${number(s)} ${sign} ${word}`.trim() : short(s);
  if (side === 'left' || side === 'right') return half(W, side === 'left', rs, s, now, title);
  W.spacing = 1;
  say(title, 18, true);
  const c = canvas(150, 30);
  chart(c, rs, now, 6, 3, 1, 144, 28, { mono: true, width: 2.5 });
  put(W, c, 150, 30);
  age(W, s, 11, white);
  return W;
}
// Widget sizes in points, by screen height
function sizes() {
  const h = Math.max(Device.screenSize().width, Device.screenSize().height);
  return h >= 926
    ? [170, 364, 382]
    : h === 874
      ? [163, 349, 364]
      : h === 896
        ? [169, 360, 379]
        : h >= 844
          ? [158, 338, 354]
          : h === 736
            ? [157, 348, 357]
            : h >= 780
              ? [155, 329, 345]
              : h === 667
                ? [148, 321, 324]
                : [141, 292, 311];
}
async function make(family) {
  const data = await load(),
    now = Date.now(),
    side = String((typeof args !== 'undefined' && args.widgetParameter) || '')
      .trim()
      .toLowerCase(),
    W = family.startsWith('accessory')
      ? lock(family, data, now, side)
      : home(family === 'extraLarge' ? 'large' : family, data, now);
  W.url = SITE;
  W.refreshAfterDate = new Date(now + 5 * L.MIN);
  return W;
}
if (config.runsInWidget || config.runsInAccessoryWidget) Script.setWidget(await make(config.widgetFamily || 'small'));
else {
  const a = new Alert();
  a.title = 'Preview';
  for (const s of ['Small', 'Medium', 'Large']) a.addAction(s);
  a.addCancelAction('Close');
  const i = await a.presentSheet();
  if (i >= 0)
    await (await make(['small', 'medium', 'large'][i]))[['presentSmall', 'presentMedium', 'presentLarge'][i]]();
}
Script.complete();
