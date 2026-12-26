// Precache only the compiled entry point, its static imports and local assets.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const html = readFileSync('.next/server/app/index.html', 'utf8')
const urls = new Set([
  '/',
  '/manifest.webmanifest',
  '/Inter.woff2',
  '/mark.svg',
  '/icon-192.png',
  '/icon-512.png',
])
for (const [, path] of html.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+)"/g)) urls.add(path)
if (urls.size <= 6) throw Error('No application bundles found')
// A user may choose their first large backup after going offline. Workers
// are not linked by the page HTML, so explicitly cache this local entry.
const workers = readdirSync('.next/static/chunks').filter((file) =>
  /^backup-review[.-].*\.js$/.test(file),
)
if (!workers.length) throw Error('No backup review worker found')
for (const file of workers) urls.add('/_next/static/chunks/' + file)
const version = readFileSync('.next/BUILD_ID', 'utf8').trim()
const source = readFileSync('scripts/worker.js', 'utf8')
writeFileSync(
  'public/sw.js',
  'const version=' +
    JSON.stringify(version) +
    ', assets=' +
    JSON.stringify([...urls]) +
    ';\n' +
    source,
)
