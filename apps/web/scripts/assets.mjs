import { copyFileSync } from 'node:fs'
import sharp from 'sharp'

// The demo and the web app use the same local font and layered mark.
copyFileSync('../demo/Inter.woff2', 'public/Inter.woff2')
for (const size of [192, 512]) {
  await sharp('public/mark.svg', { density: 1200 })
    .resize(size, size)
    .png()
    .toFile('public/icon-' + size + '.png')
}
