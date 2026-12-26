import { AI_CRAWLERS, DEFAULT_SEO_TECH, type SeoTechSettings } from '@/contracts'
import { getSettings } from '@/lib/api'
import { absoluteUrl } from '@/lib/seo'

export const revalidate = 600

/**
 * robots.txt, assembled from Pengaturan → SEO.
 *
 * Written by hand rather than through Next's `robots.ts` helper because that
 * helper models only the directives it knows about, and this file has to carry
 * whatever the koperasi's own SEO consultant asks for — the "baris tambahan"
 * box goes through verbatim.
 *
 * The three built-in Disallow rules stay whatever the console says: result
 * pages carry a visitor's own answers, /pratinjau serves unpublished drafts by
 * token, and neither is an editor's decision to reverse from a settings form.
 */
export async function GET() {
  const settings = await getSettings()
  const seo: SeoTechSettings = { ...DEFAULT_SEO_TECH, ...((settings.seoTech ?? {}) as Partial<SeoTechSettings>) }

  const lines: string[] = []

  if (!seo.indexable) {
    // Closed to everyone, and nothing else in the file matters: announcing a
    // sitemap of pages nobody may fetch would only be contradictory.
    lines.push('User-agent: *', 'Disallow: /')
  } else {
    const clean = (list: unknown) =>
      (Array.isArray(list) ? list : [])
        .map((p) => String(p ?? '').trim())
        .filter((p) => p.startsWith('/') || p.startsWith('*'))

    lines.push('User-agent: *')
    // `/api/` stays closed, but every picture on the site is served through
    // `/api/media/`, and a crawler follows the longest matching rule, so this
    // Allow outlives the Disallow below it. Without it Googlebot renders the
    // page with no images at all.
    const allow = ['/', '/api/media/', ...clean(seo.robotsAllow)]
    for (const path of [...new Set(allow)]) lines.push(`Allow: ${path}`)
    // `/_next/` is deliberately NOT closed. It holds every stylesheet, script
    // and font of the build, and closing it left Googlebot rendering the site
    // as raw unstyled HTML. Nothing under it is a page anyone could land on,
    // so there is nothing to keep out of the index either.
    for (const path of ['/profiling/hasil', '/pratinjau/', '/api/', '/*?utm_*', ...clean(seo.robotsDisallow)]) {
      lines.push(`Disallow: ${path}`)
    }
    if (seo.crawlDelay > 0) lines.push(`Crawl-delay: ${Math.round(seo.crawlDelay)}`)

    // The model trainers and answer engines, named one agent per group: a
    // wildcard rule does not reach them, and several read only their own
    // section.
    const blocked =
      seo.aiCrawlers === 'block'
        ? AI_CRAWLERS.map((c) => c.agent)
        : seo.aiCrawlers === 'custom'
          ? AI_CRAWLERS.map((c) => c.agent).filter((a) => (seo.aiCrawlersBlocked ?? []).includes(a))
          : []

    for (const agent of blocked) lines.push('', `User-agent: ${agent}`, 'Disallow: /')

    if (seo.sitemapEnabled && seo.sitemapInRobots) lines.push('', `Sitemap: ${absoluteUrl('/sitemap.xml')}`)
  }

  const extra = String(seo.robotsExtra ?? '').trim()
  if (extra) lines.push('', extra)

  return new Response(`${lines.join('\n')}\n`, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      // Short: a day of stale-while-revalidate meant an edited robots.txt went
      // on being served from the old copy long after it changed, which is how
      // a fix here looked like it had not deployed at all.
      'cache-control': 'public, s-maxage=600, stale-while-revalidate=600',
    },
  })
}
