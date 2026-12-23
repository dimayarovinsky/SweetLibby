// Hands the signed-in owner a ready widget script, with its address and read-only key filled in
import fs from 'node:fs';
import path from 'node:path';
import { handler, send } from '../lib/http.js';
import { hasSession, widgetToken } from '../lib/auth.js';
export function build(site, token) {
  const file = (f) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');
  return file('widget/widget.js')
    .replace('/*LOGIC*/', () => file('public/logic.js').replace(/^export /gm, ''))
    .replace("'__SITE__'", JSON.stringify(site))
    .replace("'__KEY__'", JSON.stringify(token));
}
export default handler('GET', async (req, res) => {
  if (!hasSession(req)) return send(res, 401, { error: 'login' });
  const host = req.headers.host || '';
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host)) return send(res, 400, { error: 'host' });
  send(res, 200, { script: build(`${host.startsWith('localhost') ? 'http' : 'https'}://${host}`, widgetToken()) });
});
