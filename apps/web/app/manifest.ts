import type { MetadataRoute } from 'next'
import { edition } from '../lib/identity'
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: edition,
    short_name: edition,
    start_url: '/',
    display: 'standalone',
    background_color: '#fcfcff',
    theme_color: '#6954ed',
    icons: [192, 512].map((n) => ({
      src: '/icon-' + n + '.png',
      sizes: n + 'x' + n,
      type: 'image/png',
    })),
  }
}
