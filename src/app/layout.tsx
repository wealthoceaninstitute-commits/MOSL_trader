import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'WOI AutoTrader',
  description: 'Wealth Ocean Institute — multi-account trading on Motilal Oswal',
}

export const viewport: Viewport = { themeColor: '#0A1430' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  )
}
