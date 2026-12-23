// Read the flat, checked-in reference directory only. No directory listing or user data.
import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../apps/demo/', import.meta.url);
const types = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'], ['.svg', 'image/svg+xml'],
  ['.woff2', 'font/woff2'], ['.txt', 'text/plain; charset=utf-8'],
]);

export function createDemoServer() {
  const files = new Map();
  for (const file of readdirSync(root, { withFileTypes: true })) {
    const type = types.get(extname(file.name));
    if (file.isFile() && type && !file.name.startsWith('.')) {
      files.set('/' + file.name, { type, bytes: readFileSync(new URL(file.name, root)) });
    }
  }
  return createServer((req, res) => {
    const respond = code => { res.writeHead(code); res.end(); };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; connect-src 'none'");
    const host = req.headers.host ?? '';
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return respond(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return respond(405);
    }
    const path = req.url.split('?')[0];
    const item = files.get(path === '/' ? '/index.html' : path);
    if (!item) return respond(404);
    res.writeHead(200, { 'Content-Type': item.type, 'Content-Length': item.bytes.length });
    res.end(req.method === 'HEAD' ? undefined : item.bytes);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('Use a port from 1 to 65535.');
    process.exit(1);
  }
  console.log('Starting Knowledge OS demo');
  const server = createDemoServer();
  server.on('error', err => {
    console.error(err.code === 'EADDRINUSE'
      ? 'Port already in use. Stop the other preview or run npm run demo -- 4174.'
      : err.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    console.log('Knowledge OS ready at http://127.0.0.1:' + port + '/');
    console.log('Press Ctrl+C to stop. Restart to load changes to the reference files.');
  });
}
