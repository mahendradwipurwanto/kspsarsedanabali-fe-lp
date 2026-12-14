'use client'

import { secureGet, secureSet } from './secure-storage'

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4001'

export async function apiPost<T>(path: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; message: string; fields?: Record<string, string> }> {
  try {
    const res = await fetch(`${API_BASE}/v1${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = (await res.json().catch(() => ({}))) as {
      data?: T
      error?: { message?: string; details?: { field: string; message: string }[] }
    }
    if (!res.ok) {
      const fields = Array.isArray(json.error?.details)
        ? Object.fromEntries(json.error!.details!.map((d) => [d.field, d.message]))
        : undefined
      return { ok: false, message: json.error?.message ?? 'Terjadi kesalahan. Silakan coba lagi.', fields }
    }
    return { ok: true, data: (json.data ?? json) as T }
  } catch {
    return { ok: false, message: 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.' }
  }
}

/**
 * Random per-tab id. No cookie, so no consent banner is required for it, and
 * it sits in sessionStorage as ciphertext like everything the browser keeps.
 * The first call in a tab creates it in memory at once and seals it in the
 * background; later tabs (and reloads) read the sealed copy back.
 */
const SID_KEY = 'ksp_sid'
let sid: string | null = null
let sidReady: Promise<string> | null = null

export function sessionId(): Promise<string> {
  if (typeof window === 'undefined') return Promise.resolve('')
  sidReady ??= (async () => {
    const stored = await secureGet<string>(SID_KEY, 'session')
    if (stored) return (sid = stored)
    sid ??= crypto.randomUUID().replace(/-/g, '').slice(0, 32)
    await secureSet(SID_KEY, sid, 'session')
    return sid
  })()
  return sidReady
}

/**
 * Events wait here and go to the API together, not one request each: every
 * request is a function run on Vercel (plus a CORS preflight), and a visit
 * with a few clicks used to be several of each. The queue is sent when the tab
 * is hidden or closed, once it is full, and after a short quiet spell so a tab
 * left open still reports.
 */
type QueuedEvent = { name: string; path: string; sessionId: string; referrer: string; meta?: Record<string, unknown> }
const queue: QueuedEvent[] = []
const FLUSH_AT = 20 // well under the API's 50-per-batch limit
const FLUSH_AFTER_MS = 10_000
let flushTimer: ReturnType<typeof setTimeout> | null = null
let listening = false

function flush() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null }
  if (!queue.length) return
  const payload = JSON.stringify({ events: queue.splice(0, queue.length) })
  const url = `${API_BASE}/v1/track/batch`
  // sendBeacon survives the page unloading; fetch is the fallback.
  if (navigator.sendBeacon?.(url, new Blob([payload], { type: 'application/json' }))) return
  void fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: payload, keepalive: true }).catch(() => {})
}

function enqueue(event: QueuedEvent) {
  queue.push(event)
  if (!listening) {
    listening = true
    // `pagehide` covers a closing tab where `visibilitychange` may not fire (older Safari).
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
    window.addEventListener('pagehide', flush)
  }
  if (queue.length >= FLUSH_AT) flush()
  else flushTimer ??= setTimeout(flush, FLUSH_AFTER_MS)
}

/** First-party event beacon — this is what lets the CMS join traffic to leads. */
export function track(name: string, meta?: Record<string, unknown>) {
  if (typeof window === 'undefined') return
  const path = window.location.pathname
  const referrer = document.referrer || ''
  void sessionId().then((id) => enqueue({ name, path, sessionId: id, referrer, meta }))

  // Mirror into GA4 when it is present, so both reports agree.
  const w = window as unknown as { gtag?: (...args: unknown[]) => void }
  if (typeof w.gtag === 'function' && name !== 'page_view') w.gtag('event', name, meta ?? {})
}
