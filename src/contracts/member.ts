import { z } from 'zod'

/**
 * Data Nasabah: the koperasi's own list of members — name, member number,
 * address and group code — kept in the console so a form can look a member up
 * instead of having them type everything.
 *
 * The list is filled by hand, from an Excel/CSV export (the core banking
 * system, USSI, exports to Excel), or pulled on a schedule from an address
 * that serves the same columns as JSON or CSV. The pull only ever reads: the
 * website never writes back to the core system, and a source that is down
 * leaves the last good copy in place, so a form keeps working through it.
 *
 * A form only ever receives a handful of hints for what was typed, never the
 * list itself.
 */

/* ---------------------------------- columns --------------------------------- */

export const MEMBER_ATTRS = ['name', 'memberNo', 'address', 'groupCode'] as const
export type MemberAttr = (typeof MEMBER_ATTRS)[number]

export const MEMBER_ATTR_LABELS: Record<MemberAttr, string> = {
  name: 'Nama',
  memberNo: 'Nomor anggota',
  address: 'Alamat',
  groupCode: 'Kode grup',
}

/** Columns a file or a source must carry; the others may be left unmapped. */
export const MEMBER_REQUIRED_ATTRS: readonly MemberAttr[] = ['name', 'memberNo']

/** Rows taken from one file or one pull: far past the membership, small enough for one request. */
export const MEMBER_IMPORT_MAX_ROWS = 100_000
/** A file the console may send for import; the API runs where a request body stops at 4.5 MB. */
export const MEMBER_IMPORT_MAX_BYTES = 4 * 1024 * 1024
/** Characters typed before a form offers hints: fewer would hand out half the list for "a". */
export const MEMBER_HINT_MIN_CHARS = 3
/** Hints a form receives at once. */
export const MEMBER_HINT_LIMIT = 8

/** A member number as it is compared and stored: trimmed, single-spaced, upper case. */
export const normalizeMemberNo = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().toUpperCase()
/** A name or an address as stored: trimmed and single-spaced, case kept. */
export const tidyText = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim()

export const memberSchema = z.object({
  name: z.string().transform(tidyText).pipe(z.string().min(2, 'Tulis namanya').max(200)),
  memberNo: z.string().transform(normalizeMemberNo).pipe(z.string().min(1, 'Tulis nomor anggotanya').max(40, 'Nomor anggota paling panjang 40 karakter')),
  address: z.string().optional().default('').transform(tidyText).pipe(z.string().max(500)),
  groupCode: z.string().optional().default('').transform(tidyText).pipe(z.string().max(60)),
  isActive: z.boolean().optional().default(true),
})
export type MemberInput = z.input<typeof memberSchema>
export type MemberValues = z.output<typeof memberSchema>

export type MemberSource = 'manual' | 'import' | 'sync'
export const MEMBER_SOURCE_LABELS: Record<MemberSource, string> = { manual: 'Diisi manual', import: 'Impor berkas', sync: 'Sinkronisasi' }

export interface Member {
  id: string
  name: string
  memberNo: string
  address: string
  groupCode: string
  isActive: boolean
  source: MemberSource
  seenAt: string | null
  createdAt: string
  updatedAt: string
}

/* ---------------------------------- mapping --------------------------------- */

/** Which column of a file or a source holds each attribute; empty where none does. */
export type MemberMapping = Record<MemberAttr, string>

export const memberMappingSchema = z.object({
  name: z.string().trim().min(1, 'Pilih kolom nama').max(200),
  memberNo: z.string().trim().min(1, 'Pilih kolom nomor anggota').max(200),
  address: z.string().trim().max(200).optional().default(''),
  groupCode: z.string().trim().max(200).optional().default(''),
})

/** Headings people give these columns, in an export from USSI or a spreadsheet of their own. */
const ALIASES: Record<MemberAttr, string[]> = {
  name: ['nama', 'nama anggota', 'nama nasabah', 'nama lengkap', 'nm anggota', 'nm nasabah', 'name', 'full name', 'nama_anggota', 'nama_nasabah', 'nasabah'],
  memberNo: [
    'no anggota', 'nomor anggota', 'no. anggota', 'no_anggota', 'noanggota', 'nomor_anggota', 'no induk', 'nomor induk', 'no rekening', 'no rek', 'norek',
    'no nasabah', 'nomor nasabah', 'no_nasabah', 'nasabah id', 'nasabah_id', 'id anggota', 'id nasabah', 'kode anggota', 'kode nasabah', 'cif', 'no cif', 'member no', 'member number', 'member_no', 'memberno',
  ],
  address: ['alamat', 'alamat anggota', 'alamat nasabah', 'alamat lengkap', 'alamat rumah', 'address', 'alamat_anggota', 'alamat_nasabah'],
  groupCode: ['kode grup', 'kode group', 'kode grub', 'kode_grup', 'kode_group', 'kode kelompok', 'kode regu', 'grup', 'group', 'grub', 'kelompok', 'regu', 'group code', 'group_code', 'kd grup', 'kd group', 'kd kelompok'],
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The column each attribute most likely sits in, by its heading; empty where none fits. */
export function suggestMemberMapping(headers: string[]): MemberMapping {
  const out: MemberMapping = { name: '', memberNo: '', address: '', groupCode: '' }
  const taken = new Set<string>()
  // Exact headings first across every attribute, then headings that merely contain an alias,
  // so "Nama" is never claimed by a looser match before "Nama Anggota" is considered.
  for (const loose of [false, true]) {
    for (const attr of MEMBER_ATTRS) {
      if (out[attr]) continue
      const aliases = ALIASES[attr].map(squash)
      const hit = headers.find((h) => {
        if (taken.has(h)) return false
        const k = squash(h)
        return loose ? aliases.some((a) => k.includes(a) && !(attr === 'name' && /^(no|nomor|kode|kd|id)\b/.test(k))) : aliases.includes(k)
      })
      if (hit) { out[attr] = hit; taken.add(hit) }
    }
  }
  return out
}

/** What is wrong with a mapping against the headings available; null when it can be used. */
export function memberMappingProblem(headers: string[], mapping: Partial<MemberMapping>): string | null {
  for (const attr of MEMBER_REQUIRED_ATTRS) {
    if (!mapping[attr]) return `Pilih kolom untuk ${MEMBER_ATTR_LABELS[attr].toLowerCase()}.`
  }
  for (const attr of MEMBER_ATTRS) {
    const col = mapping[attr]
    if (col && !headers.includes(col)) return `Kolom “${col}” untuk ${MEMBER_ATTR_LABELS[attr].toLowerCase()} tidak ada di data.`
  }
  return null
}

export type MemberCell = string | number | boolean | null | undefined

export interface MemberTable {
  headers: string[]
  rows: MemberCell[][]
}

export interface MemberRowsResult {
  members: MemberValues[]
  /** One line per row left out, with its row number as the file counts it (heading = 1). */
  skipped: { row: number; reason: string }[]
  /** Member numbers that appeared more than once; the last row of each wins. */
  duplicates: number
}

const cellText = (v: MemberCell) => (v === null || v === undefined ? '' : typeof v === 'number' && Number.isInteger(v) ? String(v) : String(v))

/** A table read from a file or a source, as members: blank rows ignored, bad rows reported, last duplicate kept. */
export function rowsToMembers(table: MemberTable, mapping: MemberMapping): MemberRowsResult {
  const col = (attr: MemberAttr) => (mapping[attr] ? table.headers.indexOf(mapping[attr]) : -1)
  const at = { name: col('name'), memberNo: col('memberNo'), address: col('address'), groupCode: col('groupCode') }
  const byNo = new Map<string, MemberValues>()
  const skipped: MemberRowsResult['skipped'] = []
  let duplicates = 0
  table.rows.forEach((cells, i) => {
    const get = (j: number) => (j < 0 ? '' : cellText(cells[j]))
    const raw = { name: get(at.name), memberNo: get(at.memberNo), address: get(at.address), groupCode: get(at.groupCode) }
    if (!raw.name.trim() && !raw.memberNo.trim()) return
    const parsed = memberSchema.safeParse(raw)
    if (!parsed.success) {
      if (skipped.length < 200) skipped.push({ row: i + 2, reason: parsed.error.issues[0]?.message ?? 'Baris tidak valid' })
      return
    }
    if (byNo.has(parsed.data.memberNo)) duplicates++
    byNo.set(parsed.data.memberNo, parsed.data)
  })
  return { members: [...byNo.values()], skipped, duplicates }
}

/**
 * JSON from a source as a table: an array of objects, or one wrapped in
 * `data`, `items`, `rows`, `result(s)` or `records`. Keys become headings in
 * the order they are first seen, nested one level ("anggota.nama") included.
 */
export function jsonToMemberTable(json: unknown): MemberTable {
  let list: unknown = json
  for (let depth = 0; depth < 3 && list && !Array.isArray(list) && typeof list === 'object'; depth++) {
    const o = list as Record<string, unknown>
    const key = ['data', 'items', 'rows', 'results', 'result', 'records', 'anggota', 'nasabah', 'members'].find((k) => k in o)
    if (!key) break
    list = o[key]
  }
  if (!Array.isArray(list)) throw new Error('Data dari sumber bukan daftar. Harus berupa daftar (array) anggota.')
  const headers: string[] = []
  const seen = new Set<string>()
  const flat = list.map((item) => {
    const out: Record<string, MemberCell> = {}
    if (!item || typeof item !== 'object') return out
    for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) out[`${k}.${k2}`] = typeof v2 === 'object' ? null : (v2 as MemberCell)
      } else out[k] = Array.isArray(v) ? null : (v as MemberCell)
    }
    for (const k of Object.keys(out)) if (!seen.has(k)) { seen.add(k); headers.push(k) }
    return out
  })
  return { headers, rows: flat.map((o) => headers.map((h) => o[h] ?? null)) }
}

/**
 * CSV as a table, the way Excel and USSI write it: comma or semicolon
 * (whichever the heading line uses more), quoted cells with doubled quotes,
 * CRLF or LF, and a byte-order mark at the start.
 */
export function csvToMemberTable(text: string): MemberTable {
  const src = text.replace(/^﻿/, '')
  const nl = src.search(/\r?\n/)
  const firstLine = nl < 0 ? src : src.slice(0, nl)
  const counts = { ',': (firstLine.match(/,/g) ?? []).length, ';': (firstLine.match(/;/g) ?? []).length, '\t': (firstLine.match(/\t/g) ?? []).length }
  const sep = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ',') as ',' | ';' | '\t'
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += c
      continue
    }
    if (c === '"' && cell === '') quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell); cell = ''
      rows.push(row); row = []
    } else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  const nonEmpty = rows.filter((r) => r.some((x) => x.trim() !== ''))
  const head = (nonEmpty.shift() ?? []).map((h, i) => h.trim() || `Kolom ${i + 1}`)
  return { headers: uniqueHeaders(head), rows: nonEmpty }
}

/** Headings made unique, so two "Alamat" columns can still be told apart: "Alamat", "Alamat (2)". */
export function uniqueHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>()
  return headers.map((h) => {
    const n = (seen.get(h) ?? 0) + 1
    seen.set(h, n)
    return n === 1 ? h : `${h} (${n})`
  })
}

/* ------------------------------- import / sync ------------------------------ */

/**
 * What an import or a pull does with members missing from it. "merge" adds
 * and updates only. "replace" also switches off everyone not in it — for a
 * full export of the membership, so someone who left stops being offered in
 * forms. Switched off, not deleted: a wrong file is undone by importing the
 * right one.
 */
export const MEMBER_IMPORT_MODES = ['merge', 'replace'] as const
export type MemberImportMode = (typeof MEMBER_IMPORT_MODES)[number]
export const MEMBER_IMPORT_MODE_LABELS: Record<MemberImportMode, string> = {
  merge: 'Tambah & perbarui saja',
  replace: 'Data lengkap: nonaktifkan anggota yang tidak ada di data',
}

export interface MemberImportPreview {
  headers: string[]
  mapping: MemberMapping
  /** The first rows as read, for the console to show what each column holds. */
  sample: MemberCell[][]
  totalRows: number
}

export interface MemberImportResult {
  read: number
  created: number
  updated: number
  deactivated: number
  skipped: { row: number; reason: string }[]
  duplicates: number
}

/** The connection to the core system or any other source, as the console edits it. */
export const MEMBER_SYNC_FORMATS = ['auto', 'json', 'csv'] as const
export type MemberSyncFormat = (typeof MEMBER_SYNC_FORMATS)[number]
export const MEMBER_SYNC_INTERVALS = [1, 3, 6, 12, 24, 72, 168] as const

export const memberSyncSchema = z.object({
  enabled: z.boolean().default(false),
  url: z.string().trim().max(1000).url('Alamat sumber data tidak valid').refine((u) => /^https?:\/\//i.test(u), 'Alamat harus diawali https://'),
  format: z.enum(MEMBER_SYNC_FORMATS).default('auto'),
  /** The header the key travels in: "Authorization" (sent as "Bearer …" unless it already names a scheme), "X-API-Key", … */
  authHeader: z.string().trim().max(60).regex(/^[A-Za-z0-9-]*$/, 'Nama header hanya huruf, angka, dan tanda hubung').optional().default('Authorization'),
  /** Left out to keep the stored key; an empty string removes it. */
  token: z.string().max(2000).optional(),
  mapping: memberMappingSchema,
  mode: z.enum(MEMBER_IMPORT_MODES).default('merge'),
  intervalHours: z.number().int().refine((n) => (MEMBER_SYNC_INTERVALS as readonly number[]).includes(n), 'Pilih jarak sinkronisasi').default(24),
})
export type MemberSyncInput = z.input<typeof memberSyncSchema>
export type MemberSyncValues = z.output<typeof memberSyncSchema>

/** What the console reads back: everything but the key itself. */
export interface MemberSyncStatus {
  configured: boolean
  enabled: boolean
  url: string
  format: MemberSyncFormat
  authHeader: string
  hasToken: boolean
  mapping: MemberMapping
  mode: MemberImportMode
  intervalHours: number
  lastSyncAt: string | null
  lastStatus: 'ok' | 'error' | null
  lastMessage: string | null
  lastResult: MemberImportResult | null
  nextSyncAt: string | null
}

/** Whether a scheduled pull is due. */
export function memberSyncDue(s: Pick<MemberSyncStatus, 'enabled' | 'intervalHours' | 'lastSyncAt'>, now = new Date()): boolean {
  if (!s.enabled) return false
  if (!s.lastSyncAt) return true
  return now.getTime() - new Date(s.lastSyncAt).getTime() >= s.intervalHours * 3_600_000 - 5 * 60_000
}

/* --------------------------------- in forms --------------------------------- */

/** A member as a form's hint list shows it. `used` when their number already sent this form. */
export interface MemberHint {
  id: string
  name: string
  memberNo: string
  address: string
  groupCode: string
  used?: boolean
}
