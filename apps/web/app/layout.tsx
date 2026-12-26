import type { Metadata } from 'next'
import { edition } from '../lib/identity'
import './globals.css'

export const metadata: Metadata = {
  title: edition,
  applicationName: edition,
  description: 'Keep a local graph of your notes, memories, people and interests.',
  icons: { icon: '/mark.svg' },
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
