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
  const seen = new Map<string, MemberAttr>()
  for (const attr of MEMBER_ATTRS) {
    const col = mapping[attr]
    if (!col) continue
    if (!headers.includes(col)) return `Kolom “${col}” untuk ${MEMBER_ATTR_LABELS[attr].toLowerCase()} tidak ada di data.`
    const other = seen.get(col)
    if (other) return `Kolom “${col}” dipakai untuk ${MEMBER_ATTR_LABELS[other].toLowerCase()} dan ${MEMBER_ATTR_LABELS[attr].toLowerCase()} sekaligus. Pilih kolom yang berbeda.`
    seen.set(col, attr)
  }
  return null
}

export type MemberCell = string | number | boolean | null | undefined

export interface MemberTable {
  headers: string[]
  rows: MemberCell[][]
  /** The row number each data row has in the file (1 = its first line), so a problem can be found in Excel. */
  rowNumbers?: number[]
}

/* ------------------------------ sheets and headings ------------------------------ */

/** How far down a sheet the heading row is looked for: a USSI report puts a title and a date above it. */
export const MEMBER_HEADER_SCAN_ROWS = 30

const cellIsBlank = (c: MemberCell) => c === null || c === undefined || String(c).trim() === ''
const rowIsBlank = (r: MemberCell[] | undefined) => !r || r.every(cellIsBlank)

/**
 * Which row of a sheet holds the column headings (0-based): the one among the
 * first rows whose cells read most like the headings this list knows, so a
 * report's title lines above it are skipped. The first non-empty row when
 * nothing reads like a heading.
 */
export function detectHeaderRow(rows: MemberCell[][]): number {
  const known = MEMBER_ATTRS.flatMap((a) => ALIASES[a].map(squash))
  let best = -1, bestScore = 0
  for (let i = 0; i < Math.min(rows.length, MEMBER_HEADER_SCAN_ROWS); i++) {
    const cells = (rows[i] ?? []).filter((c) => !cellIsBlank(c)).map((c) => squash(String(c)))
    const score = cells.filter((c) => known.includes(c)).length * 2 + cells.filter((c) => !known.includes(c) && known.some((k) => c.includes(k))).length
    if (score > bestScore) { best = i; bestScore = score }
  }
  if (best >= 0 && bestScore >= 2) return best
  const first = rows.findIndex((r) => !rowIsBlank(r))
  return first < 0 ? 0 : first
}

/** A sheet's rows as a table, its headings at `headerIndex` (0-based); empty rows dropped, their numbers kept. */
export function sheetToTable(rows: MemberCell[][], headerIndex: number): MemberTable {
  const head = rows[headerIndex] ?? []
  const body: MemberCell[][] = []
  const rowNumbers: number[] = []
  for (let i = headerIndex + 1; i < rows.length; i++) {
    if (rowIsBlank(rows[i])) continue
    body.push(rows[i]!)
    rowNumbers.push(i + 1)
  }
  let width = head.length
  for (const r of body.slice(0, 500)) width = Math.max(width, r.length)
  while (width > 0 && cellIsBlank(head[width - 1]) && body.slice(0, 500).every((r) => cellIsBlank(r[width - 1]))) width--
  const headers = uniqueHeaders(Array.from({ length: width }, (_, i) => String(head[i] ?? '').trim() || `Kolom ${columnLetter(i)}`))
  return { headers, rows: body.map((r) => headers.map((_, j) => r[j] ?? null)), rowNumbers }
}

/** "A", "B", … "AA": the way Excel names a column. */
export function columnLetter(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

export interface MemberRowsResult {
  members: MemberValues[]
  /** One line per row left out, with its row number as the file counts it (heading = 1). */
  skipped: { row: number; reason: string }[]
  /** Member numbers that appeared more than once; the last row of each wins. */
  duplicates: number
}

const cellText = (v: MemberCell) => (v === null || v === undefined ? '' : typeof v === 'number' && Number.isInteger(v) ? String(v) : String(v))

/** One data row as read against the chosen columns. */
export interface MemberRowCheck {
  /** Its row number in the file. */
  row: number
  raw: { name: string; memberNo: string; address: string; groupCode: string }
  /** Set when the row can be saved. */
  value?: MemberValues
  /** Why it cannot be. */
  reason?: string
  /** A later row carries the same member number, and that one is used. */
  superseded?: boolean
}

/** Every non-empty row checked, in file order; a member number seen again marks the earlier row superseded. */
export function analyzeMemberRows(table: MemberTable, mapping: MemberMapping): MemberRowCheck[] {
  const col = (attr: MemberAttr) => (mapping[attr] ? table.headers.indexOf(mapping[attr]) : -1)
  const at = { name: col('name'), memberNo: col('memberNo'), address: col('address'), groupCode: col('groupCode') }
  const out: MemberRowCheck[] = []
  const lastAt = new Map<string, number>()
  table.rows.forEach((cells, i) => {
    const get = (j: number) => (j < 0 ? '' : cellText(cells[j]))
    const raw = { name: get(at.name), memberNo: get(at.memberNo), address: get(at.address), groupCode: get(at.groupCode) }
    if (!raw.name.trim() && !raw.memberNo.trim()) return
    const row = table.rowNumbers?.[i] ?? i + 2
    const parsed = memberSchema.safeParse(raw)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      const field = issue?.path[0] as MemberAttr | undefined
      out.push({ row, raw, reason: `${field && MEMBER_ATTR_LABELS[field] ? `${MEMBER_ATTR_LABELS[field]}: ` : ''}${issue?.message ?? 'Baris tidak valid'}` })
      return
    }
    const prev = lastAt.get(parsed.data.memberNo)
    if (prev !== undefined) out[prev]!.superseded = true
    lastAt.set(parsed.data.memberNo, out.length)
    out.push({ row, raw, value: parsed.data })
  })
  return out
}

/** A table read from a file or a source, as members: blank rows ignored, bad rows reported, last duplicate kept. */
export function rowsToMembers(table: MemberTable, mapping: MemberMapping): MemberRowsResult {
  const checks = analyzeMemberRows(table, mapping)
  return {
    members: checks.filter((c) => c.value && !c.superseded).map((c) => c.value!),
    skipped: checks.filter((c) => c.reason).slice(0, 200).map((c) => ({ row: c.row, reason: c.reason! })),
    duplicates: checks.filter((c) => c.superseded).length,
  }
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
 * CSV as rows, the way Excel and USSI write it: comma or semicolon
 * (whichever the heading line uses more), quoted cells with doubled quotes,
 * CRLF or LF, and a byte-order mark at the start.
 */
export function csvRows(text: string): string[][] {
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
  return rows
}

/** CSV as a table, its first non-empty line as the headings. */
export function csvToMemberTable(text: string): MemberTable {
  const rows = csvRows(text)
  const t = sheetToTable(rows, rows.findIndex((r) => r.some((x) => x.trim() !== '')))
  return { headers: t.headers, rows: t.rows.map((r) => r.map((c) => String(c ?? ''))), rowNumbers: t.rowNumbers }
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
  /** Known members whose name, address, group or status changed. */
  updated: number
  /** Known members carried by the file exactly as they already are. */
  unchanged?: number
  deactivated: number
  skipped: { row: number; reason: string }[]
  duplicates: number
}

/** A file as the import wizard first reads it: what it is, its sheets, and the sheet chosen. */
export interface MemberImportInspect {
  kind: 'xlsx' | 'csv' | 'json'
  sheets: { name: string; rows: number }[]
  sheet: string
  /** The heading row, 1-based as Excel counts it. */
  headerRow: number
  /** The first rows of the sheet as text, for choosing the heading row by eye. */
  topRows: string[][]
  headers: string[]
  mapping: MemberMapping
  /** A few non-empty values from each column, to tell the columns apart. */
  columnSamples: Record<string, string[]>
  sample: MemberCell[][]
  totalRows: number
}

export type MemberRowStatus = 'new' | 'update' | 'same' | 'invalid' | 'duplicate'
export const MEMBER_ROW_STATUS_LABELS: Record<MemberRowStatus, string> = {
  new: 'Baru',
  update: 'Diperbarui',
  same: 'Tidak berubah',
  invalid: 'Dilewati',
  duplicate: 'Ganda',
}

export interface MemberPlanRow {
  row: number
  status: MemberRowStatus
  name: string
  memberNo: string
  address: string
  groupCode: string
  reason?: string
  /** For an update: what changes. */
  changed?: (MemberAttr | 'isActive')[]
}

/** What an import would do, worked out against the members already stored, before anything is written. */
export interface MemberImportPlan {
  totalRows: number
  created: number
  updated: number
  unchanged: number
  invalid: number
  duplicates: number
  /** Switched off by "replace": active members the file does not carry. */
  deactivate: number
  /** Inactive members the file carries, switched on again. */
  reactivate: number
  /** Up to MEMBER_PLAN_ROWS rows of each kind, in file order. */
  rows: Record<MemberRowStatus, MemberPlanRow[]>
  warnings: string[]
  /** Set when the import must not go ahead as chosen. */
  blocked: string | null
}
export const MEMBER_PLAN_ROWS = 100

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

/** One group code in Data Nasabah and how many active members carry it: what a form's targets per group start from. */
export interface MemberGroup {
  code: string
  members: number
}

/** A member as a form's hint list shows it. `used` when their number already sent this form. */
export interface MemberHint {
  id: string
  name: string
  memberNo: string
  address: string
  groupCode: string
  used?: boolean
}
