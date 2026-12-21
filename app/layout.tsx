import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import './globals.css'
import './portal.css'
import RouteLoader from '@/components/route-loader'
import PwaRegister from '@/components/pwa-register'

export const metadata: Metadata = {
  title: 'Spatial Planning | Applications Portal',
  description: 'Spatial Planning Department applications, review, and monitoring portal.',
  generator: 'v0.app',
  applicationName: 'Spatial Planning',
  appleWebApp: { capable: true, title: 'Spatial Planning', statusBarStyle: 'default' },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: [{ url: '/pwa/apple-touch-icon.png', sizes: '180x180' }],
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: '#1478e8', // the portal blue: colours the phone status bar and the installed app's title bar
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <RouteLoader />
        {children}
        <PwaRegister />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
