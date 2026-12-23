// Turns notifications on, off or tests them, for the phone or computer that asks
import { handler, send, json } from '../lib/http.js';
import { hasSession } from '../lib/auth.js';
import { schema } from '../lib/db.js';
import * as push from '../lib/push.js';
import { KINDS } from '../lib/alerts.js';
export default handler('POST', async (req, res) => {
  if (!hasSession(req)) return send(res, 401, { error: 'login' });
  const b = await json(req);
  if (!b) return send(res, 400, { error: 'request' });
  await schema();
  const at = typeof b.endpoint === 'string' ? b.endpoint : null;
  if (b.action === 'status')
    return send(res, 200, { key: await push.publicKey(), kinds: at ? await push.kindsOf(at) : null });
  if (b.action === 'save') {
    const sub = push.valid(b.subscription),
      host = req.headers.host || '';
    if (
      !sub ||
      !Array.isArray(b.kinds) ||
      !b.kinds.every((k) => KINDS.includes(k)) ||
      !/^[a-z0-9.-]+(:\d+)?$/i.test(host)
    )
      return send(res, 400, { error: 'request' });
    await push.save(sub, b.kinds, `https://${host}`);
    return send(res, 200, { kinds: await push.kindsOf(sub.endpoint) });
  }
  if (b.action === 'off' && at) {
    await push.remove(at);
    return send(res, 200, { kinds: null });
  }
  if (b.action === 'test' && at) return send(res, (await push.test(at)) ? 200 : 502, {});
  send(res, 400, { error: 'request' });
});
