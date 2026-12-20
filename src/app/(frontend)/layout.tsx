import type { Metadata, Viewport } from 'next'
import { cookies } from 'next/headers'
import { Fraunces, Geist, Geist_Mono } from 'next/font/google'

import { DemoBanner } from '@/components/store/demo-banner'
import { SiteFooter } from '@/components/store/site-footer'
import { SiteHeader } from '@/components/store/site-header'
import { isDemoMode } from '@/lib/demo'
import { getMessages } from '@/lib/i18n/server'
import { isTheme, THEME_COOKIE, THEME_INIT_SCRIPT } from '@/lib/theme'

import './globals.css'

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] })
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] })
// Serif used for headings and the logo wordmark: warm and bookish.
const fraunces = Fraunces({ variable: '--font-fraunces', subsets: ['latin'] })

const serverURL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#b4502b' },
    { media: '(prefers-color-scheme: dark)', color: '#26201b' },
  ],
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages()
  return {
    metadataBase: new URL(serverURL),
    title: { default: t.siteName, template: `%s | ${t.siteName}` },
    description: t.siteDescription,
    applicationName: t.siteName,
    icons: {
      icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/favicon.ico', sizes: 'any' }],
      apple: '/apple-icon.png',
    },
    ...(isDemoMode() ? { robots: { index: false, follow: false } } : {}),
  }
}

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const { locale, t } = await getMessages()
  const saved = (await cookies()).get(THEME_COOKIE)?.value
  // With an explicit choice the server already renders the right class. Otherwise the script in <head> follows the system setting.
  const dark = isTheme(saved) && saved === 'dark'
  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full antialiased${dark ? ' dark' : ''}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:shadow-lg"
        >
          {t.skipToContent}
        </a>
        <DemoBanner t={t} />
        <SiteHeader locale={locale} t={t} />
        <main id="main" className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-8 sm:px-6 lg:px-10">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  )
}
