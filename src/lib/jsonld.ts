import { SITE, DEFAULT_SEO_TECH, productTerm, type SeoTechSettings, type TermUnit } from '@/contracts'
import { absoluteMedia, absoluteUrl, SITE_URL } from './seo'
import type { Branch, Product, Post, Job } from './api'

/**
 * Structured data builders.
 *
 * Rich results are the cheapest visibility win available to a local financial
 * institution: LocalBusiness puts opening hours in the SERP, JobPosting feeds
 * Google Jobs, FAQPage can win an answer box.
 */

const DAY_SCHEMA = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Pengaturan → SEO, merged over the shipped defaults. */
export const seoTechOf = (settings: Record<string, unknown> = {}): SeoTechSettings =>
  ({ ...DEFAULT_SEO_TECH, ...((settings.seoTech ?? {}) as Partial<SeoTechSettings>) })

export function organizationLd(settings: Record<string, unknown> = {}) {
  const site = (settings.site ?? {}) as Record<string, string>
  const brand = (settings.brand ?? {}) as { logo?: string }
  const seo = seoTechOf(settings)
  // Organization always, plus whatever the koperasi declares itself to be.
  // FinancialService is the default and the one that earns the richer card;
  // the console can say CreditUnion instead, which is nearer the truth in law.
  const types = seo.schemaType === 'Organization' ? ['Organization'] : ['Organization', seo.schemaType]
  return {
    '@context': 'https://schema.org',
    '@type': types,
    '@id': `${SITE_URL}/#organization`,
    name: SITE.shortName,
    legalName: SITE.legalName,
    url: SITE_URL,
    // The logo from Pengaturan → Identitas; the site's own mark until one is uploaded.
    logo: { '@type': 'ImageObject', url: absoluteMedia(brand.logo) ?? absoluteUrl('/favicon.svg') },
    description: site.description ?? SITE.description,
    foundingDate: SITE.foundedAt,
    email: site.email || undefined,
    telephone: site.phone || undefined,
    // The social profiles from Pengaturan → Footer, so Google ties them to the
    // organisation rather than treating each as a stranger.
    sameAs: [
      ...Object.values((settings.social ?? {}) as Record<string, string>),
      ...(Array.isArray(seo.schemaSameAs) ? seo.schemaSameAs : []),
    ].filter((u) => /^https?:\/\//i.test(String(u ?? ''))),
    areaServed: SITE.areaServed.map((name) => ({ '@type': 'AdministrativeArea', name })),
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Jl. Pering Sari, Br. Siladumi, Desa Peringsari',
      addressLocality: 'Selat',
      addressRegion: 'Bali',
      addressCountry: 'ID',
    },
    identifier: SITE.legal.map((l) => ({ '@type': 'PropertyValue', name: l.label, value: l.value })),
    knowsLanguage: ['id-ID'],
  }
}

export function websiteLd(settings: Record<string, unknown> = {}) {
  const seo = seoTechOf(settings)
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    url: SITE_URL,
    name: SITE.shortName,
    inLanguage: 'id-ID',
    publisher: { '@id': `${SITE_URL}/#organization` },
    // Only declared when asked for: Google shows a sitelinks search box for a
    // site it believes has search, and claiming one that does not work is worse
    // than claiming nothing.
    ...(seo.schemaSearchAction
      ? {
          potentialAction: {
            '@type': 'SearchAction',
            target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/berita?cari={search_term_string}` },
            'query-input': 'required name=search_term_string',
          },
        }
      : {}),
  }
}

/**
 * The extra JSON-LD typed into Pengaturan → SEO, if it parses.
 *
 * Invalid JSON is dropped rather than printed: a broken script tag in the head
 * invalidates every other block of structured data on the page, so a typo in
 * this box would cost the koperasi the markup that does work.
 */
export function extraLd(settings: Record<string, unknown> = {}): unknown[] {
  const raw = String(seoTechOf(settings).schemaExtra ?? '').trim()
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : [parsed]
  } catch {
    return []
  }
}

export function localBusinessLd(branch: Branch) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FinancialService',
    '@id': absoluteUrl(`/lokasi/${branch.slug}#business`),
    name: `${SITE.shortName} — ${branch.name}`,
    parentOrganization: { '@id': `${SITE_URL}/#organization` },
    url: absoluteUrl(`/lokasi/${branch.slug}`),
    telephone: branch.phone ?? undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: branch.address,
      addressLocality: branch.district ?? branch.regency,
      addressRegion: branch.province,
      postalCode: (branch as unknown as { postalCode?: string }).postalCode || undefined,
      addressCountry: 'ID',
    },
    geo: { '@type': 'GeoCoordinates', latitude: branch.latitude, longitude: branch.longitude },
    // Written as structured hours, not free text — the audit found opening hours
    // were missing entirely from the old contact page.
    openingHoursSpecification: branch.hours
      .filter((h) => h.opensAt && h.closesAt)
      .map((h) => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: `https://schema.org/${DAY_SCHEMA[h.day]}`,
        opens: h.opensAt,
        closes: h.closesAt,
      })),
    currenciesAccepted: 'IDR',
    priceRange: 'Rp',
    areaServed: { '@type': 'AdministrativeArea', name: branch.regency },
  }
}

/** UN/CEFACT codes schema.org expects for a duration's unit. */
const TERM_UNIT_CODE: Record<TermUnit, string> = { day: 'DAY', week: 'WEE', month: 'MON' }

export function productLd(product: Product) {
  const isLoan = product.category === 'pinjaman'
  const term = productTerm(product)
  return {
    '@context': 'https://schema.org',
    '@type': isLoan ? 'LoanOrCredit' : 'BankAccount',
    '@id': absoluteUrl(`/produk/${product.category}/${product.slug}#product`),
    name: product.name,
    description: product.summary ?? product.tagline ?? undefined,
    url: absoluteUrl(`/produk/${product.category}/${product.slug}`),
    provider: { '@id': `${SITE_URL}/#organization` },
    ...(isLoan && product.ratePercent != null
      ? {
          annualPercentageRate: { '@type': 'QuantitativeValue', value: product.ratePercent, unitText: 'PERCENT' },
          amount: product.minAmount != null && product.maxAmount != null
            ? { '@type': 'MonetaryAmount', currency: 'IDR', minValue: product.minAmount, maxValue: product.maxAmount }
            : undefined,
          loanTerm: term
            ? { '@type': 'QuantitativeValue', minValue: term.min, maxValue: term.max ?? term.min, unitCode: TERM_UNIT_CODE[term.unit] }
            : undefined,
        }
      : {}),
    ...(!isLoan && product.ratePercent != null
      ? { interestRate: { '@type': 'QuantitativeValue', value: product.ratePercent, unitText: 'PERCENT' } }
      : {}),
    areaServed: { '@type': 'AdministrativeArea', name: 'Karangasem' },
  }
}

/** When an article last changed: never earlier than the day it was published. */
export const postModified = (post: Post): string | undefined =>
  post.updatedAt && (!post.publishedAt || new Date(post.updatedAt) > new Date(post.publishedAt)) ? post.updatedAt : post.publishedAt ?? undefined

export function articleLd(post: Post) {
  const image = absoluteMedia(post.coverImage)
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    '@id': absoluteUrl(`/berita/${post.slug}#article`),
    headline: post.title,
    description: post.excerpt ?? undefined,
    image: image ? [image] : undefined,
    datePublished: post.publishedAt ?? undefined,
    dateModified: postModified(post),
    inLanguage: 'id-ID',
    author: { '@id': `${SITE_URL}/#organization` },
    publisher: { '@id': `${SITE_URL}/#organization` },
    mainEntityOfPage: { '@type': 'WebPage', '@id': absoluteUrl(`/berita/${post.slug}`) },
    articleSection: post.categoryName ?? undefined,
  }
}

export function jobPostingLd(job: Job) {
  return {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: job.description ?? `<p>${job.requirements.join('. ')}</p>`,
    datePosted: job.createdAt,
    validThrough: job.closesAt ?? undefined,
    employmentType: job.employmentType.toUpperCase(),
    hiringOrganization: { '@id': `${SITE_URL}/#organization` },
    jobLocation: {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        streetAddress: job.branchAddress ?? job.location ?? 'Karangasem',
        addressLocality: job.location ?? 'Karangasem',
        addressRegion: 'Bali',
        addressCountry: 'ID',
      },
    },
    directApply: true,
  }
}

export function faqLd(items: { question: string; answer: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({
      '@type': 'Question',
      name: i.question,
      acceptedAnswer: { '@type': 'Answer', text: i.answer.replace(/<[^>]*>/g, '') },
    })),
  }
}

export function breadcrumbLd(trail: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  }
}

export function itemListLd(items: { name: string; path: string }[], name: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, url: absoluteUrl(item.path) })),
  }
}
