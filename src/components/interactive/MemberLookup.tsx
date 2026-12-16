'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { MEMBER_HINT_MIN_CHARS, type MemberHint } from '@/contracts'

/**
 * The "Nama" box of a form linked to Data Nasabah.
 *
 * As the member types, members with a matching name are offered underneath —
 * each with the member number, group and address, because many members share
 * a name and those are what tell them apart. Picking one hands the record to
 * the form, which fills the other linked questions from it.
 *
 * Written as an ARIA combobox: arrow keys move through the list, Enter picks,
 * Escape closes, and the list is announced as it changes.
 */
export function MemberNameInput({
  id, value, onChange, onPick, picked, search, placeholder, invalid, className, strict, prefix,
}: {
  id: string
  value: string
  /** Typing: the text, and the member chosen before is no longer chosen. */
  onChange: (text: string) => void
  onPick: (m: MemberHint) => void
  picked: MemberHint | null
  /** The hints for what was typed. */
  search: (q: string, signal: AbortSignal) => Promise<MemberHint[]>
  placeholder?: string
  invalid?: boolean
  className: string
  /** Only a name picked from the list is accepted. */
  strict?: boolean
  /** Rendered before the list (a fixed start, say); rarely used on a name. */
  prefix?: ReactNode
}) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [hints, setHints] = useState<MemberHint[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [active, setActive] = useState(-1)
  const [searched, setSearched] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const typed = value.trim()

  // Looked up a moment after the member stops typing, the last request winning.
  useEffect(() => {
    if (picked || typed.length < MEMBER_HINT_MIN_CHARS) { setHints([]); setLoading(false); setSearched(''); return }
    const ctrl = new AbortController()
    setLoading(true)
    const timer = setTimeout(() => {
      search(typed, ctrl.signal)
        .then((list) => { setHints(list); setFailed(false); setSearched(typed); setActive(list.findIndex((h) => !h.used)) })
        .catch((e) => { if ((e as Error).name !== 'AbortError') { setHints([]); setFailed(true); setSearched(typed) } })
        .finally(() => { if (!ctrl.signal.aborted) setLoading(false) })
    }, 250)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [typed, picked, search])

  // A tap anywhere else closes the list.
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const choose = (h: MemberHint) => {
    if (h.used) return
    onPick(h)
    setOpen(false)
    setActive(-1)
  }

  const showList = open && !picked && typed.length >= MEMBER_HINT_MIN_CHARS && (loading || searched === typed)
  const step = (dir: 1 | -1) => {
    if (!hints.length) return
    let i = active
    for (let n = 0; n < hints.length; n++) {
      i = (i + dir + hints.length) % hints.length
      if (!hints[i]!.used) break
    }
    setActive(i)
    document.getElementById(`${listId}-${i}`)?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div ref={box} className="relative">
      <div className="flex items-stretch">
        {prefix}
        <input
          id={id}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          aria-invalid={invalid ? true : undefined}
          autoComplete="off"
          spellCheck={false}
          value={value}
          maxLength={200}
          placeholder={placeholder || 'Ketik nama Anda, lalu pilih dari daftar'}
          onChange={(e) => { onChange(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!showList) { if (e.key === 'ArrowDown') setOpen(true); return }
            if (e.key === 'ArrowDown') { e.preventDefault(); step(1) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1) }
            else if (e.key === 'Enter' && active >= 0 && hints[active]) { e.preventDefault(); choose(hints[active]!) }
            else if (e.key === 'Escape') setOpen(false)
          }}
          className={className}
        />
      </div>

      {showList ? (
        <div
          id={listId}
          role="listbox"
          aria-label="Data nasabah yang cocok"
          className="absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-[min(22rem,60vh)] overflow-y-auto overscroll-contain rounded-[var(--radius-input)] border border-line bg-white p-1 shadow-[0_18px_40px_-18px_rgb(15_27_45/0.35)]"
        >
          {loading && !hints.length ? <p className="px-3.5 py-3 text-[13.5px] text-ink-400">Mencari…</p> : null}
          {!loading && failed ? <p className="px-3.5 py-3 text-[13.5px] text-[#c23b2e]">Daftar nasabah tidak bisa dimuat. Periksa koneksi, lalu ketik lagi.</p> : null}
          {!loading && !failed && !hints.length ? (
            <p className="px-3.5 py-3 text-[13.5px] leading-relaxed text-ink-500">
              Nama tidak ditemukan di data nasabah.{strict ? ' Periksa ejaannya, atau coba ketik nomor anggota Anda.' : ' Anda tetap bisa melanjutkan dengan mengisi sendiri.'}
            </p>
          ) : null}
          {hints.map((h, i) => (
            <div
              key={h.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              aria-disabled={h.used || undefined}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(h)}
              onPointerEnter={() => { if (!h.used) setActive(i) }}
              className={`grid gap-0.5 rounded-[8px] px-3.5 py-2.5 ${h.used ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'} ${i === active ? 'bg-green-50' : ''}`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[14.5px] font-semibold text-ink-900">{h.name}</span>
                {h.used ? <span className="shrink-0 text-[11.5px] font-semibold text-ink-500">Sudah mengisi</span> : null}
              </span>
              <span className="tnum text-[12.5px] text-ink-600">
                No. {h.memberNo}{h.groupCode ? <> · Grup {h.groupCode}</> : null}
              </span>
              {h.address ? <span className="line-clamp-2 text-[12.5px] leading-snug text-ink-400">{h.address}</span> : null}
            </div>
          ))}
        </div>
      ) : null}

      {picked ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-green-800">
          <svg viewBox="0 0 16 16" className="size-3.5" fill="none" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 4.8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
          <span>Data nasabah No. <b className="tnum">{picked.memberNo}</b> dipilih; isian terkait sudah terisi.</span>
          <button type="button" onClick={() => { onChange(''); setOpen(true) }} className="cursor-pointer font-semibold text-green-700 underline underline-offset-4 hover:text-green-900">
            Bukan saya
          </button>
        </p>
      ) : typed.length > 0 && typed.length < MEMBER_HINT_MIN_CHARS ? (
        <p className="mt-2 text-[12.5px] text-ink-400">Ketik paling sedikit {MEMBER_HINT_MIN_CHARS} huruf untuk mencari nama.</p>
      ) : null}
    </div>
  )
}
