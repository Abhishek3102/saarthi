import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Schibsted_Grotesk, Instrument_Sans, DM_Mono } from 'next/font/google'
import { AuthProvider } from '@/lib/auth'
import './globals.css'

const schibsted = Schibsted_Grotesk({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-schibsted',
  display: 'swap',
})

const instrument = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-instrument',
  display: 'swap',
})

const dmMono = DM_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-dm-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Saarthi — From admission to the last EMI, no money surprises',
  description:
    'Saarthi is an AI money companion for hospital stays: estimate costs before admission, cut the bill, fund the gap cheapest-first, and recover what insurers owe you.',
  generator: 'v0.app',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#faf8f5',
  userScalable: true,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${schibsted.variable} ${instrument.variable} ${dmMono.variable}`}>
      <body className="antialiased min-h-screen">
        <AuthProvider>{children}</AuthProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
