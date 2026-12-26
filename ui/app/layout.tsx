import '@fontsource-variable/fraunces'
import '@fontsource-variable/figtree'
import './style.css'
import type { ReactNode } from 'react'
export const metadata = {
  title: 'Encore · Listening room',
  description: 'Your music. Your DJ. A shared listening room with an AI DJ.',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-AU">
      <body>{children}</body>
    </html>
  )
}
