import { handler, json, send } from '../lib/http.js';
import { tryPassword, sessionCookie } from '../lib/auth.js';
export default handler('POST', async (req, res) => {
  const b = await json(req);
  if (!b) return send(res, 400, { error: 'body' });
  const r = await tryPassword(req, b.password);
  if (r === 'ok') return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie() });
  send(res, r === 'wait' ? 429 : 401, { error: r });
});
