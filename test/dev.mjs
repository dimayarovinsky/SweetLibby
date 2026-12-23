// npm run dev: the whole site with invented readings. Needs a throwaway Postgres in TEST_DATABASE_URL. Password: local-password
import fs from 'node:fs';
import { fakeLibre } from './fake-libre.mjs';
import { site } from './site.mjs';
const url = process.env.TEST_DATABASE_URL;
if (!url || !/@(localhost|127\.0\.0\.1)[:/]/.test(url))
  throw new Error('Set TEST_DATABASE_URL to a local throwaway database');
const libre = fakeLibre();
Object.assign(process.env, {
  LIBRE_TEST_URL: await libre.start(),
  DATABASE_URL: url,
  SECRET: 'local'.repeat(8),
  CRON_SECRET: 'cron'.repeat(10),
  APP_PASSWORD: 'local-password',
  LIBRE_EMAIL: 'test@example.com',
  LIBRE_PASSWORD: 'libre-pass',
});
const { build } = await import('../api/widget.js'),
  js = (t) => (q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/javascript' });
    r.end(t());
  };
(
  await site({
    '/preview': (q, r) => {
      r.removeHeader('Content-Security-Policy');
      r.writeHead(200, { 'Content-Type': 'text/html' });
      r.end(
        '<!doctype html><meta charset=utf-8><style>body{margin:24px;background:#7a8a99;display:flex;flex-wrap:wrap;gap:18px;font:13px system-ui;color:#fff}figure{margin:0}figcaption{margin-top:5px}</style><script>window.overflow=[]</script><script src=/preview.js></script>',
      );
    },
    '/preview.js': js(
      () =>
        fs.readFileSync('test/scriptable.js', 'utf8') +
        ';window.code_=' +
        JSON.stringify(build('http://localhost:1339', 'x')),
    ),
  })
).listen(1339, '127.0.0.1', () => console.log('http://localhost:1339 and http://localhost:1339/preview'));
