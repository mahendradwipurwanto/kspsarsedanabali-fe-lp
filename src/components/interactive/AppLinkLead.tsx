'use client'

import { useEffect, useState } from 'react'
import type { AppSettings } from '@/contracts'
import { isCrawler, platformOf, storeFor } from '@/lib/apps'
import { DeepLinkOpener } from './DeepLinkOpener'

/**
 * The smart link's decision, made in the browser.
 *
 * `/aplikasi` used to read the user agent on the server, which forced it to
 * render on every request. Here the page itself is static and cached, and this
 * picks the phone's store once it loads: a phone with a store set is sent on
 * (deep link first, when there is one); a desktop, a crawler or a device whose
 * store is not set stays on the page with every badge.
 */
export function AppLinkLead({ apps, idle }: { apps: AppSettings; idle: string }) {
  const [opening, setOpening] = useState<{ deepLink: string; store: string } | null>(null)

  useEffect(() => {
    const ua = navigator.userAgent
    const store = storeFor(platformOf(ua), apps)
    if (!apps.autoRedirect || !store || isCrawler(ua)) return
    const deepLink = apps.deepLink.trim()
    // Without a deep link there is nothing for the browser to try first.
    if (!deepLink) { window.location.replace(store); return }
    setOpening({ deepLink, store })
  }, [apps])

  return (
    <>
      {opening ? <DeepLinkOpener deepLink={opening.deepLink} fallback={opening.store} /> : null}
      <p className="t-lead mt-4">
        {opening ? 'Membuka aplikasi… Bila tidak terbuka dalam beberapa detik, pilih toko di bawah.' : idle}
      </p>
    </>
  )
}
