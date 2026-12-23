// Decides when a phone should be told something. No network and no database here.
import { LOW, HIGH, MIN, GAP, STALE, zone, trend } from '../public/logic.js';
export const KINDS = ['low', 'high', 'back', 'signal'];
const HIGH_FOR = 30 * MIN,
  LOST = 45 * MIN,
  REMIND = 30 * MIN,
  REMIND_HIGH = 120 * MIN,
  EDGE = 5,
  VERY_HIGH = 250,
  VERY_LOW = 55;
export const START = { zone: 0, severe: false, lost: false, at: 0 };
const move = (rs) => {
  const t = trend(rs);
  return !t ? '' : t > 0 ? ', rising' : ', falling';
};
// How long the newest readings have all been high, without a gap
function highFor(rs) {
  let i = rs.length - 1;
  while (i > 0 && zone(rs[i - 1].v) > 0 && rs[i].t - rs[i - 1].t <= GAP) i--;
  return rs[rs.length - 1].t - rs[i].t;
}
// {time} is filled in on the phone, in its own time zone
export function step(rs, now, was) {
  const s = { ...START, ...was },
    last = rs[rs.length - 1];
  if (!last) return { state: s, event: null };
  const age = now - last.t,
    v = Math.round(last.v),
    say = (kind, title, body = 'Reading from {time}. Check the Libre app.') => ({ kind, title, body, t: last.t });
  if (age > LOST)
    return s.lost
      ? { state: s, event: null }
      : {
          state: { ...START, lost: true },
          event: say('signal', 'Lost the signal', 'No new readings since {time}. Check the Libre app.'),
        };
  if (age > STALE) return { state: s, event: null };
  s.lost = false;
  const z = zone(last.v),
    severe = last.v > VERY_HIGH || last.v < VERY_LOW;
  if (!z) {
    if (!s.zone || last.v < LOW + EDGE || last.v > HIGH - EDGE) return { state: s, event: null };
    return { state: { ...START }, event: say('back', `Back in range: ${v}`, 'Reading from {time}.') };
  }
  if (s.zone === -z) Object.assign(s, START);
  const word = (severe ? 'Very ' : '') + (z < 0 ? 'low' : 'high'),
    name = word[0].toUpperCase() + word.slice(1),
    long = highFor(rs),
    tell = (title) => ({
      state: { zone: z, severe: s.severe || severe, lost: false, at: now },
      event: say(z < 0 ? 'low' : 'high', title),
    });
  if (s.zone !== z)
    return z < 0 || severe
      ? tell(`${name}: ${v}${move(rs)}`)
      : long >= HIGH_FOR
        ? tell(`High for ${Math.round(long / MIN)} min: ${v}${move(rs)}`)
        : { state: s, event: null };
  if (severe && !s.severe) return tell(`${name}: ${v}${move(rs)}`);
  if (now - s.at >= (z < 0 ? REMIND : REMIND_HIGH)) return tell(`Still ${word}: ${v}${move(rs)}`);
  return { state: s, event: null };
}
