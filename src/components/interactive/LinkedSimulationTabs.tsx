'use client'

import type { ComponentProps } from 'react'
import { useSearchParams } from 'next/navigation'
import { SimulationTabs } from './SimulationTabs'

type Tab = 'pinjaman' | 'simpanan'

type Props = Omit<ComponentProps<typeof SimulationTabs>, 'initialTab' | 'initialSimulationId' | 'initialAmount' | 'initialTenor'> & {
  defaultTab: Tab
}

/**
 * The simulation tabs, preselected from the link that opened the page
 * (`?produk=sigemas&nominal=…&tenor=…` or `?jenis=simpanan`).
 *
 * The query is read here in the browser rather than by the route: a route that
 * reads `searchParams` renders on every request, so `/simulasi` could not be
 * cached. Render it inside a <Suspense> whose fallback is the plain tabs.
 */
export function LinkedSimulationTabs({ defaultTab, ...props }: Props) {
  const q = useSearchParams()
  const produk = q.get('produk')
  const linked = produk ? [...props.loans, ...props.savings].find((x) => x.product?.slug === produk) : undefined
  const tab: Tab = linked
    ? (linked.kind === 'installment' ? 'pinjaman' : 'simpanan')
    : q.get('jenis') === 'simpanan' ? 'simpanan' : defaultTab
  const num = (v: string | null) => (v && Number.isFinite(Number(v)) ? Number(v) : undefined)

  return (
    <SimulationTabs
      {...props}
      initialTab={tab}
      initialSimulationId={linked?.id}
      initialAmount={num(q.get('nominal'))}
      initialTenor={num(q.get('tenor'))}
    />
  )
}
