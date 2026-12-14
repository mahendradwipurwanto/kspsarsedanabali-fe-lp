import type { Metadata } from 'next'
import { getSettings, quiet } from '@/lib/api'
import { appSettings } from '@/lib/apps'
import { buildMetadata } from '@/lib/seo'
import { breadcrumbLd } from '@/lib/jsonld'
import { Shell, Band, Breadcrumbs, JsonLd, Label } from '@/components/ui'
import { StoreBadges } from '@/components/AppDownload'
import { AppLinkLead } from '@/components/interactive/AppLinkLead'

/**
 * The smart link: one address for brochures and QR codes.
 *
 * It reads the phone and sends it to its own store; a desktop, a crawler or a
 * device whose store is not set gets a page with every badge instead. The phone
 * is read in the browser (AppLinkLead), so this page is cached like any other
 * rather than rendered per request.
 */
export const revalidate = 600

const TRAIL = [{ name: 'Beranda', path: '/' }, { name: 'Unduh Aplikasi', path: '/aplikasi' }]

export async function generateMetadata(): Promise<Metadata> {
  const apps = appSettings((await quiet(getSettings())) ?? {})
  return buildMetadata({
    title: `Unduh ${apps.appName}`,
    description: `Pasang ${apps.appName} dari App Store atau Google Play: cek saldo, ajukan pinjaman, dan pantau angsuran dari ponsel.`,
    path: '/aplikasi',
  })
}

export default async function AppLinkPage() {
  const apps = appSettings(await getSettings())
  const hasStore = Boolean(apps.appStoreUrl.trim() || apps.playStoreUrl.trim())

  return (
    <>
      <JsonLd data={breadcrumbLd(TRAIL)} />
      <Breadcrumbs trail={TRAIL} />
      <Band>
        <Shell>
          <div className="mx-auto max-w-2xl text-center">
            <div className="flex justify-center"><Label>Aplikasi</Label></div>
            <h1 className="t-h1 mt-3">{apps.appName}</h1>
            <AppLinkLead apps={apps} idle={hasStore ? apps.note : 'Aplikasi sedang disiapkan dan belum tersedia di toko. Silakan kembali lagi nanti.'} />
            {hasStore ? <StoreBadges apps={apps} mode="stores" on="light" className="mt-8 justify-center" /> : null}
          </div>
        </Shell>
      </Band>
    </>
  )
}
