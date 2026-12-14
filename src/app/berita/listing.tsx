import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPage, quiet } from '@/lib/api'
import { getBlockContext } from '@/lib/blocks-data'
import { buildMetadata, describe } from '@/lib/seo'
import { breadcrumbLd, itemListLd } from '@/lib/jsonld'
import { Shell, Band, Breadcrumbs, JsonLd, Blank, Action } from '@/components/ui'
import { BlockRenderer } from '@/components/blocks'

/**
 * The news index, shared by `/berita` and `/berita/halaman/[page]`.
 *
 * The page number lives in the path, not in `?page=`. Reading `searchParams`
 * made `/berita` render on every request whatever its `revalidate` said; a path
 * segment lets every page of the index be cached like the rest of the site.
 * Old `?page=` links are redirected in next.config.ts.
 */
const SLUG = 'berita'

export const newsPath = (n: number) => (n <= 1 ? '/berita' : `/berita/halaman/${n}`)

export async function newsMetadata(n: number): Promise<Metadata> {
  const page = await quiet(getPage(SLUG))
  const title = page?.seo?.metaTitle || page?.title || 'Berita & Informasi Terbaru KSP Sari Sedana Bali'
  return buildMetadata({
    title: n > 1 ? `${title} – Halaman ${n}` : title,
    description: describe(page?.seo?.metaDescription),
    path: newsPath(n),
  })
}

export async function NewsListing({ n }: { n: number }) {
  const page = await getPage(SLUG)
  if (!page) {
    return (
      <Band>
        <Shell>
          <Blank title="Halaman berita belum tersedia" body="Halaman ini dikelola dari konsol dan akan tampil setelah diterbitkan." action={<Action href="/">Kembali ke beranda</Action>} />
        </Shell>
      </Band>
    )
  }

  const ctx = await getBlockContext(page.blocks, { page: n, basePath: '/berita' })
  // A page past the end would otherwise render an empty list under a real URL.
  if (n > 1 && ctx.postsMeta && n > ctx.postsMeta.totalPages) notFound()

  const trail = [
    { name: 'Beranda', path: '/' },
    { name: 'Berita', path: '/berita' },
    ...(n > 1 ? [{ name: `Halaman ${n}`, path: newsPath(n) }] : []),
  ]

  return (
    <>
      <JsonLd data={[breadcrumbLd(trail), itemListLd(ctx.posts.map((p) => ({ name: p.title, path: `/berita/${p.slug}` })), 'Berita KSP Sari Sedana Bali')]} />
      <Breadcrumbs trail={trail} />
      <BlockRenderer blocks={page.blocks} ctx={ctx} />
    </>
  )
}
