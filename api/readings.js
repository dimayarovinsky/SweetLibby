import { handler, send } from '../lib/http.js';
import { hasSession, hasWidget } from '../lib/auth.js';
import { sync, list } from '../lib/sync.js';
export default handler('GET', async (req, res) => {
  const widget = hasWidget(req);
  if (!widget && !hasSession(req)) return send(res, 401, { error: 'login' });
  const problem = await sync();
  send(res, 200, { readings: await list(widget ? 24 : 192), problem });
});
