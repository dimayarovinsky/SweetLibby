// Pure calculations, no page code. Times are in ms, glucose in mg/dL.
export const LOW = 70,
  HIGH = 180,
  MIN = 6e4,
  HOUR = 36e5;
export const GAP = 40 * MIN; // a longer silence breaks the line instead of being drawn over
export const STALE = 20 * MIN; // older than this is not shown as the current number
export const zone = (v) => (v > HIGH ? 1 : v < LOW ? -1 : 0);

export function clean(raw) {
  const by = new Map();
  for (const r of raw) by.set(Math.round(r.t / MIN), { t: +r.t, v: +r.v, dir: r.dir });
  return [...by.values()].sort((a, b) => a.t - b.t);
}
// Runs of readings without a gap
export function runs(rs) {
  const out = [];
  let cur = null;
  for (const r of rs) {
    if (!cur || r.t - cur[cur.length - 1].t > GAP) out.push((cur = []));
    cur.push(r);
  }
  return out;
}
// The readings on both sides of each gap that is short enough to guess across
export const BRIDGE = 3 * HOUR;
export function bridges(rs) {
  const out = [],
    all = runs(rs);
  for (let i = 1; i < all.length; i++) {
    const p = all[i - 1][all[i - 1].length - 1],
      q = all[i][0];
    if (q.t - p.t <= BRIDGE) out.push([p, q]);
  }
  return out;
}
// Even 5-minute samples, so dense and sparse stretches weigh the same
export function samples(rs, a, b, step = 5 * MIN) {
  const out = [];
  for (const run of runs(rs)) {
    if (run.length === 1) {
      const r = run[0];
      if (r.t >= a && r.t <= b) out.push({ t: r.t, v: r.v });
      continue;
    }
    let i = 0;
    const end = Math.min(b, run[run.length - 1].t);
    for (let t = Math.max(a, run[0].t); t <= end; t += step) {
      while (run[i + 1].t < t) i++;
      const p = run[i],
        q = run[i + 1];
      out.push({ t, v: p.v + ((q.v - p.v) * (t - p.t)) / (q.t - p.t) });
    }
  }
  return out;
}
export function stats(rs, a, b) {
  const s = samples(rs, a, b),
    real = rs.filter((r) => r.t >= a && r.t <= b);
  if (!s.length || !real.length) return null;
  const vs = real.map((r) => r.v),
    hi = Math.max(...vs),
    lo = Math.min(...vs),
    share = s.filter((x) => !zone(x.v)).length / s.length;
  let pct = Math.round(share * 100);
  if (pct === 100 && (hi > HIGH || lo < LOW)) pct = 99;
  if (pct === 0 && share > 0) pct = 1;
  if (s.length < 12) pct = null; // under an hour of data says nothing about a period
  return { pct, avg: Math.round(s.reduce((n, x) => n + x.v, 0) / s.length), hi: Math.round(hi), lo: Math.round(lo) };
}
const DIR = { DoubleDown: -2, SingleDown: -2, FortyFiveDown: -1, Flat: 0, FortyFiveUp: 1, SingleUp: 2, DoubleUp: 2 };
// -2 fast down .. 2 fast up, null when it cannot be known
export function trend(rs) {
  const last = rs[rs.length - 1];
  if (!last) return null;
  if (last.dir in DIR) return DIR[last.dir];
  const old = rs.filter((r) => last.t - r.t >= 8 * MIN && last.t - r.t <= 25 * MIN).pop();
  if (!old) return null;
  const rate = (last.v - old.v) / ((last.t - old.t) / MIN),
    a = Math.abs(rate);
  return a < 1 ? 0 : Math.sign(rate) * (a < 2 ? 1 : 2);
}
export function status(rs, now) {
  const last = rs[rs.length - 1];
  if (!last) return { mode: 'empty', head: 'Nothing yet', say: 'Waiting for readings', arrow: null };
  const age = now - last.t,
    mins = Math.max(0, Math.floor(age / MIN));
  const span =
    mins < 120 ? `${mins} min` : mins < 2880 ? `${Math.floor(mins / 60)} hours` : `${Math.floor(mins / 1440)} days`;
  if (age > STALE) return { mode: 'stale', head: 'Lost the signal', say: `No reading for ${span}`, arrow: null, last };
  const z = zone(last.v),
    t = trend(rs),
    ago = mins < 1 ? 'just now' : `${mins} min ago`;
  const move =
    t === null ? '' : t === 0 ? 'steady' : (Math.abs(t) === 2 ? 'quickly ' : '') + (t > 0 ? 'rising' : 'falling');
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const arrow = t === null ? null : [90, 45, 0, -45, -90][t + 2];
  if (!z)
    return { mode: 'ok', head: 'Looking good!', say: move ? `${cap(move)}, in range` : 'In range', arrow, ago, last };
  const word = z > 0 ? (last.v > 250 ? 'Very high' : 'High') : last.v < 55 ? 'Very low' : 'Low';
  return {
    mode: z > 0 ? 'high' : 'low',
    head: z > 0 ? 'Running high' : 'Running low',
    say: move ? `${word} and ${move}` : word,
    arrow,
    ago,
    last,
  };
}
// Highest or lowest real reading of every trip out of range
export function peaks(rs, a, b) {
  const out = [];
  let cur = null;
  for (const run of runs(rs)) {
    cur = null;
    for (const r of run) {
      if (r.t < a || r.t > b) continue;
      const k = zone(r.v);
      if (!k) {
        cur = null;
        continue;
      }
      if (!cur || cur.k !== k) out.push((cur = { k, t: r.t, v: r.v }));
      else if ((r.v - cur.v) * k > 0) {
        cur.v = r.v;
        cur.t = r.t;
      }
    }
  }
  return out;
}
export const midnight = (now, back = 0) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
};
export function windowOf(view, now) {
  if (view[0] === 'r') return [now - Number(view.slice(1)) * HOUR, now];
  const d = Number(view.slice(3));
  return [midnight(now, d), midnight(now, d - 1)];
}
const pol = (r, deg, c) => {
  const q = (deg * Math.PI) / 180;
  return `${(c + r * Math.sin(q)).toFixed(1)} ${(c - r * Math.cos(q)).toFixed(1)}`;
};
export const clock = (t) => {
  const d = new Date(t);
  return (d.getHours() + d.getMinutes() / 60) * 15;
};
// 24-hour dial, midnight at the top. Stretches without readings stay empty.
export function ring(rs, a, b, { r, w, gap, c }) {
  const s = samples(rs, a, b),
    pad = (w / 2 / r) * 57.3 + gap,
    m = 2 * pad,
    base = clock(a),
    ang = (t) => base + ((t - a) / HOUR) * 15,
    out = [];
  const arc = (p, q, red) => {
    p += pad;
    q = Math.max(q - pad, p + 0.3);
    out.push({ d: `M${pol(r, p, c)}A${r} ${r} 0 ${q - p > 180 ? 1 : 0} 1 ${pol(r, q, c)}`, red });
  };
  const parts = [];
  for (const x of s) {
    const p = parts[parts.length - 1];
    if (p && x.t - p[p.length - 1].t <= 6 * MIN) p.push(x);
    else parts.push([x]);
  }
  for (const part of parts) {
    const A = ang(part[0].t),
      Z = Math.max(ang(part[part.length - 1].t), A),
      reds = [];
    let cur = null;
    for (const x of part) {
      const k = zone(x.v),
        d = ang(x.t);
      if (!k) {
        cur = null;
        continue;
      }
      if (!cur || cur.k !== k) reds.push((cur = { k, s: d, e: d }));
      else cur.e = d;
    }
    for (const q of reds) {
      const x = (m - (q.e - q.s)) / 2;
      if (x > 0) {
        q.s -= x;
        q.e += x;
      }
      if (q.e > Z) {
        q.s -= q.e - Z;
        q.e = Z;
      }
      if (q.s < A) {
        q.e += A - q.s;
        q.s = A;
      }
    }
    let at = A;
    for (const q of reds) {
      if (q.s - at >= m) arc(at, q.s, false);
      arc(q.s, q.e, true);
      at = q.e;
    }
    if (Z - at >= m) arc(at, Z, false);
  }
  return out;
}
// Smooth line that never bends past a real reading (monotone cubic)
export function curve(pts) {
  const n = pts.length;
  if (!n) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(2)}`;
  if (n === 1) return d + 'h.1';
  const k = [],
    m = [];
  for (let i = 0; i < n - 1; i++) k.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  for (let i = 0; i < n; i++)
    m.push(
      i === 0 ? k[0] : i === n - 1 ? k[n - 2] : k[i - 1] * k[i] <= 0 ? 0 : (2 * k[i - 1] * k[i]) / (k[i - 1] + k[i]),
    );
  for (let i = 0; i < n - 1; i++) {
    const h = (pts[i + 1][0] - pts[i][0]) / 3;
    d += `C${(pts[i][0] + h).toFixed(1)} ${(pts[i][1] + m[i] * h).toFixed(2)} ${(pts[i + 1][0] - h).toFixed(1)} ${(pts[i + 1][1] - m[i + 1] * h).toFixed(2)} ${pts[i + 1][0].toFixed(1)} ${pts[i + 1][1].toFixed(2)}`;
  }
  return d;
}
export const wavy = (R, amp, n, c, sharp) => {
  let d = '';
  if (sharp) for (let i = 0; i < n * 2; i++) d += (i ? 'L' : 'M') + pol(i % 2 ? R - amp : R + amp, (i * 180) / n, c);
  else
    for (let i = 0; i < 180; i++) d += (i ? 'L' : 'M') + pol(R + amp * Math.cos((i * 2 * n * Math.PI) / 180), i * 2, c);
  return d + 'Z';
};
