export function send(res, code, body, headers = {}) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    ...headers,
  });
  res.end(JSON.stringify(body));
}
export const handler = (method, fn) => async (req, res) => {
  if (req.method !== method) return send(res, 405, { error: 'method' });
  try {
    await fn(req, res);
  } catch (e) {
    console.error(e.message);
    if (!res.headersSent) send(res, 500, { error: 'server' });
  }
};
export async function json(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) return null;
  if (req.body !== undefined) return typeof req.body === 'object' ? req.body : null;
  let s = '';
  for await (const c of req) {
    s += c;
    if (s.length > 4096) return null;
  }
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
