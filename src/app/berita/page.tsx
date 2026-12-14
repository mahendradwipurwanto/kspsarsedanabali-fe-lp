import type { Metadata } from 'next'
import { NewsListing, newsMetadata } from './listing'

export const revalidate = 300

export function generateMetadata(): Promise<Metadata> {
  return newsMetadata(1)
}

export default function NewsPage() {
  return <NewsListing n={1} />
}
