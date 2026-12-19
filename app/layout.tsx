import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'

// The website's two faces, kept in the project: Google Fonts sometimes answers a
// build with links next/font cannot read, and the whole deploy fails.
const display = localFont({
  src: './fonts/fraunces.woff2',
  weight: '600 700',
  variable: '--font-display',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
})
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
export const viewport: Viewport = { themeColor: '#0f2629', viewportFit: 'cover' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  )
}
