import '@fontsource-variable/bricolage-grotesque'
import '@fontsource-variable/figtree'
import './style.css'
import type { ReactNode } from 'react'
export const metadata = {
  title: 'Encore · Listening room',
  description: 'A shared listening room with original browser synth loops.',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-AU">
      <body>{children}</body>
    </html>
  )
}
