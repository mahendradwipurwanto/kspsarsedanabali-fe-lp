import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { GoogleAnalytics } from '@next/third-parties/google'
import {
  SITE, NAV_MAIN, DEFAULT_HEADER, DEFAULT_FOOTER, DEFAULT_BRAND, DEFAULT_FOOTER_MENU,
  DEFAULT_ANALYTICS, DEFAULT_SEO_TECH, GA_ID_RULE,
  type MenuItem, type HeaderSettings, type FooterSettings, type BrandSettings,
  type AnalyticsSettings, type SeoTechSettings,
  themeColors, themeCss, themeAreas,
} from '@/contracts'
import { getBranches, getSettings, getLegalPages, getMenu } from '@/lib/api'
import { SITE_URL } from '@/lib/seo'
import { organizationLd, websiteLd, extraLd } from '@/lib/jsonld'
import { JsonLd } from '@/components/ui'
import { TagManager, TagManagerNoScript } from '@/components/TagManager'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'
import { MobileNav } from '@/components/layout/MobileNav'
import { SiteChrome } from '@/components/layout/SiteChrome'
import { PageViewTracker } from '@/components/interactive/PageViewTracker'
import './globals.css'

/**
 * The co-operative's own Google Tag Manager container, loaded when neither
 * the console nor the build sets one. Clearing the field in the console still
 * turns it off; this only keeps the site measured out of the box.
 */
const SITE_GTM_ID = 'GTM-PGQTFWVH'

/**
 * Plus Jakarta Sans — the closest match to the geometric wordmark in the
 * cooperative's logo. One family for everything, headings included; the
 * figures are the same face with tabular numerals turned on.
 */
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-jakarta',
})

/**
 * Site-wide metadata from the CMS: the koperasi's name, description and SEO
 * defaults are editable, so this is generated per request rather than frozen
 * into a constant at build time.
 */
/**
 * The layout's data is supporting: menus, offices, settings. When the API
 * fails it falls back to the shipped defaults so the page itself can still
 * render — unlike page content, which apiGet() refuses to render without.
 */
const soft = <T,>(p: Promise<T>, fallback: T): Promise<T> => p.catch(() => fallback)

export async function generateMetadata(): Promise<Metadata> {
  const settings = await soft(getSettings(), {})
  const site = (settings.site ?? {}) as Record<string, string>
  const seo = (settings.seoDefaults ?? {}) as Record<string, string>
  const seoTech: SeoTechSettings = { ...DEFAULT_SEO_TECH, ...((settings.seoTech ?? {}) as Partial<SeoTechSettings>) }
  const name = site.name || SITE.shortName
  const legalName = site.legalName || SITE.legalName

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: seo.defaultTitle || `${name} — Koperasi Simpan Pinjam di Karangasem`,
      template: seo.titleTemplate || `%s | ${name}`,
    },
    description: seo.defaultDescription || site.description || SITE.description,
    applicationName: name,
    icons: { icon: '/favicon.svg', shortcut: '/favicon.svg', apple: '/favicon.svg' },
    authors: [{ name: legalName }],
    creator: legalName,
    publisher: legalName,
    formatDetection: { telephone: true, address: true, email: true },
    alternates: {
      canonical: '/',
      // Advertised only while the feed is on; a declared feed that answers 410
      // is a crawl error rather than a nicety.
      ...(seoTech.rssEnabled ? { types: { 'application/rss+xml': `${SITE_URL}/rss.xml` } } : {}),
    },
    // One switch in the console closes the whole site: robots.txt refuses the
    // crawl and every page carries noindex, because a page already in the index
    // is only removed by the meta tag, never by robots.txt alone.
    robots: seoTech.indexable
      ? {
          index: true,
          follow: true,
          googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
        }
      : { index: false, follow: false, googleBot: { index: false, follow: false } },
    verification: { google: process.env.NEXT_PUBLIC_GSC_VERIFICATION || undefined },
    category: 'finance',
  }
}

/** The browser's own chrome takes the dark-surface colour, as the footer and banners do. */
export async function generateViewport(): Promise<Viewport> {
  const settings = await soft(getSettings(), {})
  const colors = themeColors((settings.brand as { colors?: Record<string, unknown> } | undefined)?.colors)
  return {
    themeColor: colors.surface,
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
  }
}

/** A settings group merged over its defaults, so a half-filled form never blanks the site. */
const group = <T extends object>(raw: unknown, defaults: T): T =>
  ({ ...defaults, ...((raw && typeof raw === 'object' ? raw : {}) as Partial<T>) })

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [branches, settings, legalPages, mainMenu, footerMenu] = await Promise.all([
    soft(getBranches(), []),
    soft(getSettings(), {}),
    soft(getLegalPages(), []),
    soft(getMenu('main'), []),
    soft(getMenu('footer'), []),
  ])

  const site = (settings.site ?? {}) as Record<string, string>
  const header = group<HeaderSettings>(settings.header, DEFAULT_HEADER)
  const footer = group<FooterSettings>(settings.footer, DEFAULT_FOOTER)
  const brand = group<BrandSettings>(settings.brand, { ...DEFAULT_BRAND, name: site.name || DEFAULT_BRAND.name, tagline: site.tagline || DEFAULT_BRAND.tagline })
  // The colours chosen under Identitas, as overrides of the shipped ramps.
  // themeColors() admits only six-digit hex, so nothing but a colour reaches the style sheet.
  const brandCss = themeCss(themeColors(brand.colors), themeAreas(brand.areas))
  const legal = (Array.isArray(settings.legal) ? settings.legal : SITE.legal) as { label: string; value: string; date: string }[]
  const social = (settings.social ?? {}) as Record<string, string>
  // Menus fall back to the shipped defaults only when nothing has ever been saved.
  const nav = (mainMenu.length ? mainMenu : NAV_MAIN) as MenuItem[]
  const footerLinks = (footerMenu.length ? footerMenu : DEFAULT_FOOTER_MENU) as MenuItem[]

  const whatsapp = (site.whatsapp ?? '081337168194').replace(/\D/g, '').replace(/^0/, '62')

  const analytics: AnalyticsSettings = { ...DEFAULT_ANALYTICS, ...((settings.analytics ?? {}) as Partial<AnalyticsSettings>) }
  const seoTech: SeoTechSettings = { ...DEFAULT_SEO_TECH, ...((settings.seoTech ?? {}) as Partial<SeoTechSettings>) }
  // The container id from the console wins, then the build-time variable. GA4
  // only loads on its own when no container is set — inside GTM, the container
  // owns it, and both at once double-counts every page view.
  const setGtmId = analytics.gtmId || process.env.NEXT_PUBLIC_GTM_ID || ''
  const setGaId = setGtmId ? '' : analytics.gaId || process.env.NEXT_PUBLIC_GA4_ID || ''
  // Our own container, only when nothing at all is set: a site configured for
  // GA4 alone keeps measuring the way it was configured to.
  const gtmId = setGtmId || (setGaId ? '' : SITE_GTM_ID)
  const rawGaId = setGaId
  // Checked before it reaches a script tag, for the same reason the container
  // id is: it comes from a text box someone else fills in.
  const gaId = GA_ID_RULE.test(rawGaId) ? rawGaId : ''

  return (
    <html lang="id" className={jakarta.variable} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href={process.env.NEXT_PUBLIC_API_URL ?? ''} />
        {brandCss ? <style id="brand-colors" dangerouslySetInnerHTML={{ __html: brandCss }} /> : null}
        {seoTech.schemaEnabled ? (
          <JsonLd
            data={[
              organizationLd(settings),
              ...(seoTech.schemaWebsite ? [websiteLd(settings)] : []),
              ...extraLd(settings),
            ]}
          />
        ) : null}
        <TagManager id={gtmId} consentMode={analytics.consentMode} dataLayer={analytics.dataLayer} />
      </head>
      <body className={`flex min-h-screen flex-col ${header.showBottomNav && header.bottomNav.length >= 2 ? 'pb-14 md:pb-0' : ''}`}>
        <TagManagerNoScript id={gtmId} />
        <a
          href="#konten"
          className="sr-only focus:not-sr-only focus:absolute focus:left-5 focus:top-5 focus:z-[100] focus:bg-green-700 focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-white"
        >
          Langsung ke isi halaman
        </a>
        <SiteChrome>
        <Header
          nav={nav}
          header={header}
          brand={brand}
          whatsapp={whatsapp}
          branches={branches.map((b) => ({ name: b.name, phone: b.phone ?? '' }))}
        />
        </SiteChrome>
        <main id="konten" className="flex-1">{children}</main>
        <SiteChrome>
        <Footer
          branches={branches}
          menu={footerLinks}
          footer={footer}
          brand={brand}
          site={site}
          legal={legal}
          social={social}
          legalPages={legalPages}
        />
        {header.showBottomNav ? <MobileNav items={header.bottomNav} /> : null}
        </SiteChrome>
        <PageViewTracker />
        {gaId ? <GoogleAnalytics gaId={gaId} /> : null}
      </body>
    </html>
  )
}
