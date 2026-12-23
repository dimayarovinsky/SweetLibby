// Serves the site locally the way Vercel does: public files, api handlers and the headers from vercel.json
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'),
  TYPES = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
    '.webmanifest': 'application/manifest+json',
    '.txt': 'text/plain',
  };
export async function site(extra = {}) {
  process.chdir(root);
  const conf = JSON.parse(fs.readFileSync('vercel.json')),
    api = {};
  for (const f of fs.readdirSync('api'))
    api['/api/' + f.slice(0, -3)] = (await import(path.join(root, 'api', f))).default;
  return http.createServer((q, r) => {
    const p = q.url.split('?')[0];
    for (const h of conf.headers[0].headers) r.setHeader(h.key, h.value);
    if (extra[p]) return extra[p](q, r);
    if (api[p]) return api[p](q, r);
    const f = path.join(root, 'public', path.normalize(p === '/' ? 'index.html' : p));
    if (!f.startsWith(path.join(root, 'public')) || !fs.existsSync(f) || !fs.statSync(f).isFile()) {
      r.writeHead(404);
      return r.end();
    }
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    r.end(fs.readFileSync(f));
  });
}
