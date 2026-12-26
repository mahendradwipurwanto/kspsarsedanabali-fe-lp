import { ImageResponse } from 'next/og'
import { THEME_FAMILIES, buildRamp, themeColors } from '@/contracts'
import { getSettings } from '@/lib/api'

export const alt = 'KSP Sari Sedana Bali — Koperasi Simpan Pinjam di Karangasem'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

/**
 * What Satori can draw. A logo saved as WebP or AVIF would throw while the
 * card is composed, and a thrown card is no card at all on WhatsApp, so an
 * unsupported file falls back to the built-in mark instead.
 */
const DRAWABLE = ['image/png', 'image/jpeg', 'image/gif', 'image/svg+xml']

/**
 * The built-in mark, drawn when no logo is set under Identitas or the one
 * that is cannot be fetched. The same leaf as the site's favicon, written out
 * here rather than read from `public/`: a file read is one more thing that can
 * fail while a card is composed, and this card has to come out every time.
 * It used to be a plant emoji, which is not the koperasi's own mark.
 */
const MARK = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">' +
    '<rect width="64" height="64" rx="16" fill="#fff"/>' +
    '<path d="M51 8C51 28 36 36 13 45c0-20 15-29 38-37Z" fill="#5b9638"/>' +
    '<path d="M13 56c0-20 15-29 38-37 0 20-15 29-38 37Z" fill="#dfae3c"/>' +
    '</svg>',
).toString('base64')}`

/**
 * The logo from Pengaturan → Identitas, inlined.
 *
 * The card is composed away from the website, so `/api/media/…` — a path of
 * the site's own — resolves to nothing here. The object is signed and fetched
 * the way that route does it, then carried into the image as data. Anything
 * that fails along the way returns nothing and the built-in mark is drawn.
 */
async function logoData(value: string): Promise<string> {
  if (!value) return ''
  try {
    const api = process.env.NEXT_PUBLIC_API_URL
    let url = value
    if (!/^https?:\/\//.test(value)) {
      if (!api) return ''
      const key = value.replace(/^\/api\/media\//, '')
      const signed = await fetch(`${api}/v1/public/media-url?key=${encodeURIComponent(decodeURIComponent(key))}`, {
        next: { revalidate: 240 },
        signal: AbortSignal.timeout(5000),
      })
      if (!signed.ok) return ''
      url = ((await signed.json()) as { data: { url: string } }).data.url
    }
    const file = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!file.ok) return ''
    const type = (file.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase()
    if (!DRAWABLE.includes(type)) return ''
    return `data:${type};base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`
  } catch {
    return ''
  }
}

/**
 * Default social card, composed at the edge. The old site had no OG image at all,
 * so links shared on WhatsApp — the main channel here — rendered as bare URLs.
 */
export default async function Image() {
  // Painted in the primary colour chosen under Identitas, shade for shade.
  const settings = await getSettings().catch(() => ({} as Record<string, unknown>))
  const brand = (settings.brand ?? {}) as { colors?: Record<string, unknown>; logo?: string; logoLight?: string; name?: string; tagline?: string }
  const colors = themeColors(brand.colors)
  // The white tile behind it is what the dark-background version is for, so
  // the ordinary logo comes first and the light one only stands in for it.
  const logo = await logoData(brand.logo || brand.logoLight || '')
  const green = buildRamp(THEME_FAMILIES.find((f) => f.key === 'primary')!, colors.primary)
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: `linear-gradient(135deg, ${green[900]} 0%, ${green[800]} 55%, ${green[700]} 100%)`,
          padding: '72px',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <div
            style={{
              width: 72, height: 72, borderRadius: 18, background: '#ffffff',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo || MARK} alt="" width={56} height={56} style={{ width: 56, height: 56, objectFit: 'contain' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ color: '#ffffff', fontSize: 34, fontWeight: 700, letterSpacing: -0.5 }}>{brand.name || 'KSP Sari Sedana Bali'}</span>
            <span style={{ color: green[200], fontSize: 20, letterSpacing: 3, textTransform: 'uppercase' }}>{brand.tagline || 'Untuk Kita'}</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <span style={{ color: '#ffffff', fontSize: 62, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1.5, maxWidth: 900 }}>
            Koperasi Simpan Pinjam di Karangasem
          </span>
          <span style={{ color: green[200], fontSize: 28, maxWidth: 820, lineHeight: 1.4 }}>
            Simpanan berjangka, simpanan harian, dan pinjaman modal usaha. Melayani sejak 2002.
          </span>
        </div>

        <div style={{ display: 'flex', gap: 32, color: green[100], fontSize: 22 }}>
          <span>Kantor Pusat Selat</span>
          <span>·</span>
          <span>Cabang Rendang</span>
          <span>·</span>
          <span>Cabang Karangasem</span>
        </div>
      </div>
    ),
    size,
  )
}
