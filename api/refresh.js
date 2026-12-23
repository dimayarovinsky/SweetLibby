// Called by Vercel every 15 minutes, so history fills in when nobody is looking
import { handler, send } from '../lib/http.js';
import { isSchedule } from '../lib/auth.js';
import { sync, list } from '../lib/sync.js';
export default handler('GET', async (req, res) => {
  if (!isSchedule(req)) return send(res, 401, { error: 'login' });
  const problem = await sync(),
    rs = await list(24),
    last = rs.at(-1);
  console.log(
    `problem: ${problem}, readings in 24 h: ${rs.length}, newest: ${last ? Math.round((Date.now() - last.t) / 6e4) + ' min old' : 'none'}`,
  );
  send(res, problem ? 503 : 200, { problem });
});
