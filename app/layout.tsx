import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'

// Kept in the project: Google Fonts sometimes answers a build with links next/font
// cannot read, and the whole deploy fails.
const body = localFont({
  src: './fonts/red-hat-display.woff2',
  weight: '400 700',
  variable: '--font-body',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Misale desk',
  description: 'A tutoring agency that runs itself.',
}

// viewportFit lets the bottom bar clear the home indicator on an iPhone.
export const viewport: Viewport = { themeColor: '#ffffff', viewportFit: 'cover' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={body.variable}>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  )
}
