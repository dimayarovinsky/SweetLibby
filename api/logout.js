import { handler, json, send } from '../lib/http.js';
import { clearCookie } from '../lib/auth.js';
export default handler('POST', async (req, res) => {
  if (!(await json(req))) return send(res, 400, { error: 'body' });
  send(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
});
