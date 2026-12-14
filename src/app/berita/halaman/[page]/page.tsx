import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { NewsListing, newsMetadata } from '../../listing'

export const revalidate = 300

/** None at build; each page is rendered on its first visit and then cached (ISR). */
export function generateStaticParams() {
  return []
}

/** Only a plain whole number is a page; `01`, `2.5` or `abc` are not. */
const parse = (raw: string) => (/^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : null)

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const n = parse((await params).page)
  return n ? newsMetadata(n) : {}
}

export default async function NewsPageN({ params }: { params: Promise<{ page: string }> }) {
  const n = parse((await params).page)
  if (!n) notFound()
  if (n === 1) permanentRedirect('/berita')
  return <NewsListing n={n} />
}
