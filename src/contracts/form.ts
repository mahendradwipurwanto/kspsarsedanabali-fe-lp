import { z } from 'zod'
import type { ChartData } from './data-source'
import { MEMBER_ATTRS, MEMBER_ATTR_LABELS, type MemberAttr, type MemberHint } from './member'

/**
 * Formulir: forms the koperasi builds in the console and sends out by link.
 *
 * A form is never part of the website's navigation, sitemap or search index.
 * It is reached only through its own address (/formulir/<slug>), handed out on
 * WhatsApp or printed as a QR code, the way a "Survey Pra RAT" or a consent
 * form for the members' meeting is passed around. What it collects stays in
 * the console; the website may show only the tallies of its choice questions,
 * through the "Hasil Formulir" block, never anyone's own answers.
 *
 * Everything here is pure and shared: the console builds and previews with it,
 * the website validates before sending, and the API validates again on arrival.
 */

/* ------------------------------- question kinds ------------------------------ */

export const FORM_FIELD_TYPES = [
  'short_text', 'long_text', 'number', 'email', 'phone', 'date',
  'choice', 'dropdown', 'checkboxes', 'scale',
  'signature', 'image', 'file',
  'section', 'picture',
] as const
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number]

export const FORM_FIELD_TYPE_LABELS: Record<FormFieldType, string> = {
  short_text: 'Jawaban singkat',
  long_text: 'Paragraf',
  number: 'Angka',
  email: 'Email',
  phone: 'Nomor telepon / WhatsApp',
  date: 'Tanggal',
  choice: 'Pilihan ganda (satu jawaban)',
  dropdown: 'Daftar pilihan (dropdown)',
  checkboxes: 'Kotak centang (boleh lebih dari satu)',
  scale: 'Skala nilai (misalnya 1–5)',
  signature: 'Tanda tangan',
  image: 'Unggah foto / gambar',
  file: 'Unggah berkas (PDF, Word, Excel)',
  section: 'Judul bagian (bukan pertanyaan)',
  picture: 'Gambar/File (bukan pertanyaan)',
}

/** Kinds with a list of options to pick from. */
export const OPTION_TYPES: readonly FormFieldType[] = ['choice', 'dropdown', 'checkboxes']
/** Kinds whose answers fall into a fixed set of buckets, so they can be counted and drawn as a chart. */
export const CHARTABLE_TYPES: readonly FormFieldType[] = ['choice', 'dropdown', 'checkboxes', 'scale']
/** Kinds whose answer is a file kept in private storage rather than text. */
export const FILE_TYPES: readonly FormFieldType[] = ['signature', 'image', 'file']
/** Kinds whose answer can be checked against a rule ("Validasi jawaban" in Google Forms). */
export const VALIDATED_TYPES: readonly FormFieldType[] = ['short_text', 'long_text']
/** Kinds that can be marked "tidak boleh sama" (one response per member number, say). */
export const UNIQUE_TYPES: readonly FormFieldType[] = ['short_text', 'number', 'email', 'phone']
/**
 * Kinds that only show something and ask nothing: a heading that starts a
 * part of the form, or a picture (a chart from the annual report, a map to
 * the meeting) placed between the questions, as Google Forms' "Tambahkan
 * gambar" does. They are never answered, counted or exported.
 */
export const DISPLAY_TYPES: readonly FormFieldType[] = ['section', 'picture']
export const isQuestion = (t: FormFieldType) => !DISPLAY_TYPES.includes(t)

export const hasOptions = (t: FormFieldType) => OPTION_TYPES.includes(t)
export const isChartable = (t: FormFieldType) => CHARTABLE_TYPES.includes(t)
export const isFileType = (t: FormFieldType) => FILE_TYPES.includes(t)

export const FORM_MAX_FIELDS = 80
export const FORM_MAX_OPTIONS = 40
/** The most answers one option may be set to aim for. */
export const FORM_OPTION_TARGET_MAX = 1_000_000
/** The most group codes one short answer may carry a target for. */
export const FORM_MAX_VALUE_TARGETS = 500

/**
 * Where a form goes once a section is answered, as Google Forms' "Setelah
 * bagian ini" offers it: on to the next section, straight to the end, or
 * ahead to a named section. A jump only ever goes forward, so a form can
 * never send a respondent round in a circle.
 */
export const SECTION_NEXT = 'next'
export const SECTION_SUBMIT = 'submit'
/**
 * Kinds whose own answer may route the form, as Google Forms' "Buka bagian
 * berdasarkan jawaban" does: one answer, picked from a fixed list. Kotak
 * centang is left out for the same reason Google leaves it out — several
 * answers would name several destinations at once.
 */
export const BRANCH_TYPES: readonly FormFieldType[] = ['choice', 'dropdown']
export const canBranch = (t: FormFieldType) => BRANCH_TYPES.includes(t)
export const FORM_MAX_IMAGES = 5
/** Pictures one "Gambar" item may show, one under the other. */
export const FORM_MAX_PICTURES = 10
/** A photo is shrunk in the browser before upload; this is the cap on what still arrives. */
export const FORM_FILE_MAX_BYTES = 5 * 1024 * 1024
export const FORM_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
/**
 * A document sent with "Unggah berkas" cannot be shrunk on the phone, and the
 * API runs where a request body stops at 4.5 MB, so this is the cap.
 */
export const FORM_DOC_MAX_BYTES = 4 * 1024 * 1024
/** What "Unggah berkas" takes, by extension: the API checks the bytes match. */
export const FORM_DOC_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}
/** For a file input's `accept`. */
export const FORM_DOC_ACCEPT = Object.keys(FORM_DOC_TYPES).map((x) => `.${x}`).join(',')
/** The name a stored file was sent with, without its folder and the ULID that keeps it unique. */
export const storedFileName = (key: string) => (key.split('/').pop() ?? key).replace(/^[0-9A-HJKMNP-TV-Z]{26}-/i, '')

/* ------------------------------ answer validation ---------------------------- */

/**
 * "Validasi jawaban" as Google Forms offers it for text: a rule the answer
 * must pass, and the sentence shown when it does not. Length is set apart
 * (minLength / maxLength), because the box itself enforces the upper bound.
 */
export const VALIDATION_RULES = [
  'contains', 'not_contains', 'email', 'url',
  'regex_match', 'regex_not_match', 'regex_contains', 'regex_not_contains',
] as const
export type ValidationRule = (typeof VALIDATION_RULES)[number]

export const VALIDATION_RULE_LABELS: Record<ValidationRule, string> = {
  contains: 'Berisi teks',
  not_contains: 'Tidak berisi teks',
  email: 'Alamat email',
  url: 'Alamat web (URL)',
  regex_match: 'Cocok dengan pola (regex)',
  regex_not_match: 'Tidak cocok dengan pola (regex)',
  regex_contains: 'Mengandung pola (regex)',
  regex_not_contains: 'Tidak mengandung pola (regex)',
}
/** Rules that need something written next to them: a text, or a pattern. */
export const validationNeedsValue = (r: ValidationRule) => r !== 'email' && r !== 'url'
export const isRegexRule = (r: ValidationRule) => r.startsWith('regex_')

export interface FormValidation {
  rule: ValidationRule
  /** The text or the pattern. A pattern is written as in Google Forms, e.g. ^01\.21\d{5}$. */
  value?: string
  /** What the member reads when the answer fails; a plain default when empty. */
  message?: string
}

const URL_RULE = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#]\S*)?$/i

/** Null when the pattern cannot be read, so a bad rule never blocks every answer. */
function compile(pattern: string, whole: boolean): RegExp | null {
  try { return new RegExp(whole ? `^(?:${pattern})$` : pattern, 'u') } catch {
    try { return new RegExp(whole ? `^(?:${pattern})$` : pattern) } catch { return null }
  }
}

/** Whether a pattern can be used at all, for the console to say so before saving. */
export const isValidPattern = (pattern: string) => compile(pattern, false) !== null

/** The sentence for a failed rule; null when the answer passes. */
export function checkValidation(v: FormValidation | null | undefined, s: string): string | null {
  if (!v?.rule) return null
  const value = v.value ?? ''
  const fail = (fallback: string) => v.message?.trim() || fallback
  const lower = s.toLocaleLowerCase('id-ID')
  switch (v.rule) {
    case 'contains': return !value || lower.includes(value.toLocaleLowerCase('id-ID')) ? null : fail(`Jawaban harus berisi “${value}”.`)
    case 'not_contains': return !value || !lower.includes(value.toLocaleLowerCase('id-ID')) ? null : fail(`Jawaban tidak boleh berisi “${value}”.`)
    case 'email': return EMAIL_RULE.test(s) ? null : fail('Isi dengan alamat email yang valid.')
    case 'url': return URL_RULE.test(s) ? null : fail('Isi dengan alamat web yang valid.')
    default: {
      if (!value) return null
      const re = compile(value, v.rule === 'regex_match' || v.rule === 'regex_not_match')
      if (!re) return null
      const hit = re.test(s)
      const ok = v.rule === 'regex_match' || v.rule === 'regex_contains' ? hit : !hit
      return ok ? null : fail('Format jawaban tidak sesuai.')
    }
  }
}
/** The longest side a photo is scaled down to before it leaves the phone. */
export const FORM_IMAGE_MAX_SIDE = 1600
export const FORM_TEXT_MAX = 4000
/** Answers kept per form: far beyond any survey of the membership, and what the console lists at once. */
export const FORM_MAX_RESPONSES = 20000

export interface FormField {
  /** Short and random, fixed for the life of the question: answers are stored under it, so relabelling keeps them. */
  id: string
  type: FormFieldType
  label: string
  help?: string
  required?: boolean
  placeholder?: string
  /** choice, dropdown, checkboxes. */
  options?: string[]
  /** choice and checkboxes: add an "Lainnya: …" option with a text box. */
  allowOther?: boolean
  /**
   * choice and checkboxes: what that last option is called, when "Lainnya"
   * is not what it is asking for — "Tidak setuju, alasannya" on a vote, say.
   * Only the wording changes: the answer is still stored as "Lainnya: …",
   * so a question renamed after the first answers still counts them together.
   */
  otherLabel?: string
  /** scale: the ends of the range. number: the allowed range, when set. */
  min?: number | null
  max?: number | null
  /** scale: what the two ends mean ("Sangat tidak puas" … "Sangat puas"). */
  minLabel?: string
  maxLabel?: string
  /** image, file: how many may be attached. */
  maxFiles?: number
  /** Refuse a second response with the same answer here: one form per member number. */
  unique?: boolean
  /**
   * picture: the first image, a key from the media library (or a full URL).
   * Kept for forms saved before a picture could hold several; read through pictureImages().
   */
  media?: string
  /** picture: every image or PDF, shown one under the other. Shown to everyone who opens the form. */
  images?: string[]
  /**
   * picture: offer an "Unduh" button under each file. On by default, so a
   * report put in a form can be kept; switch it off for something that is
   * only meant to be looked at.
   */
  allowDownload?: boolean
  /**
   * short_text: a fixed start shown beside the box, so the member types only
   * the rest ("01.21" + "12345"). Stored with the answer, so the console and
   * the export read the whole number.
   */
  prefix?: string
  /** short_text: accept digits only, and show the number keypad on a phone. */
  digitsOnly?: boolean
  /** short_text, long_text: length of what the member types (after the prefix). */
  minLength?: number | null
  maxLength?: number | null
  /** short_text, long_text: "Validasi jawaban". */
  validation?: FormValidation | null
  /**
   * choice, dropdown, checkboxes: how many answers each option is after, one
   * entry per option in the same order, null where nothing is set. A regu with
   * a target of 1000 and three answers reads as "3 dari 1.000" in the recap.
   * Only a role holding forms:targets may set them.
   */
  optionTargets?: (number | null)[]
  /**
   * short_text linked to the member's group code: how many answers each group
   * is after, the way optionTargets does it for a question with options. The
   * answer is matched to a code ignoring case and surrounding spaces; answers
   * matching no listed code count as "Kode lain". Only a role holding
   * forms:targets may set them.
   */
  valueTargets?: FormValueTarget[]
  /**
   * choice, dropdown: where the form goes when each option is the answer, one
   * entry per option in the same order. An entry is a later section's id,
   * SECTION_SUBMIT to end the form, or empty to leave the section's own route
   * alone. Picking an option that routes somewhere overrides nextSection for
   * that respondent; "Lainnya" never routes, because it is not a listed
   * option. Only a forward jump is allowed, as for a section.
   */
  optionNext?: (string | null)[]
  /**
   * section: where the form goes once this section is answered — SECTION_NEXT
   * for the section below it, SECTION_SUBMIT to end there, or the id of a
   * later section to skip ahead to. Empty reads as SECTION_NEXT.
   */
  nextSection?: string
  /**
   * Linked to Data Nasabah. The question marked "name" offers members as the
   * respondent types; picking one fills every other linked question — the
   * member number, the address, the group code — from the same record.
   */
  member?: MemberAttr | null
  /** The "name" question only: refuse a name that is not picked from the list. */
  memberStrict?: boolean
}

/* ------------------------------ Data Nasabah link ----------------------------- */

/** Which kinds of question each attribute may fill. */
export const MEMBER_LINK_TYPES: Record<MemberAttr, readonly FormFieldType[]> = {
  name: ['short_text'],
  memberNo: ['short_text'],
  address: ['short_text', 'long_text'],
  groupCode: ['short_text', 'choice', 'dropdown'],
}
export const canLinkMember = (t: FormFieldType, attr: MemberAttr) => MEMBER_LINK_TYPES[attr].includes(t)
/** The attributes a question of this kind may be linked to. */
export const memberAttrsFor = (t: FormFieldType): MemberAttr[] => MEMBER_ATTRS.filter((a) => canLinkMember(t, a))

/** The question that looks members up, when the form has one. */
export const memberLookupField = (fields: FormField[]): FormField | undefined => fields.find((f) => f.member === 'name' && f.type === 'short_text')

/** The member's value for a linked question, as its box holds it; null when it fits none of its options. */
export function memberFillValue(f: FormField, m: Pick<MemberHint, 'name' | 'memberNo' | 'address' | 'groupCode'>): string | null {
  if (!f.member) return null
  const raw = (m[f.member] ?? '').trim()
  if (!raw) return ''
  if (hasOptions(f.type)) {
    const lower = (s: string) => s.trim().toLocaleLowerCase('id-ID')
    const opts = f.options ?? []
    // "G01", or an option written as "G01 - Regu Melati" / "G01: Melati".
    return opts.find((o) => lower(o) === lower(raw)) ?? opts.find((o) => lower(o.split(/\s*[-–:|]\s*|\s+/)[0] ?? '') === lower(raw)) ?? null
  }
  if (f.type === 'short_text') {
    // The box beside a fixed start holds only what follows it.
    let v = raw
    const prefix = f.prefix ?? ''
    if (prefix && v.toUpperCase().startsWith(prefix.toUpperCase())) v = v.slice(prefix.length)
    if (f.digitsOnly) v = v.replace(/\D/g, '')
    return f.maxLength ? v.slice(0, f.maxLength) : v.slice(0, 500)
  }
  return raw.slice(0, FORM_TEXT_MAX)
}

/**
 * Attributes read straight off the member's record rather than from what was
 * typed. The group code carries the targets behind the recap, so an answer of
 * "F" where the record says "FFF" would land in "Kode lain" and skew a group's
 * progress; the member number is checked against the name before this runs, so
 * writing it back only settles its spelling. The address is left alone: a
 * member correcting it is answering the question, not mistyping a code.
 */
export const MEMBER_SNAP_ATTRS: readonly MemberAttr[] = ['groupCode', 'memberNo']

/**
 * Reference answers taken from the member's record instead of from the payload.
 *
 * "Wajib pilih dari Data Nasabah" only decides the name and the member number;
 * a name typed by hand that happens to match a member leaves every other linked
 * box as the respondent filled it. Mutates `answers` and returns the ids it
 * rewrote. Questions carrying an error of their own are left for the respondent
 * to fix, and a group code fitting none of a dropdown's options is left as
 * answered.
 */
export function snapMemberAnswers(
  asked: FormField[],
  answers: FormAnswers,
  member: Pick<MemberHint, 'name' | 'memberNo' | 'address' | 'groupCode'>,
  errors: Record<string, string> = {},
): string[] {
  const rewrote: string[] = []
  for (const f of asked) {
    if (!f.member || !MEMBER_SNAP_ATTRS.includes(f.member) || errors[f.id]) continue
    const v = memberFillValue(f, member)
    if (v === null || answers[f.id] === v) continue
    answers[f.id] = v
    rewrote.push(f.id)
  }
  return rewrote
}

/** How many answers an option is after, by its position; null when none is set. */
export const optionTarget = (f: Pick<FormField, 'optionTargets'>, i: number): number | null => f.optionTargets?.[i] ?? null

/** Whether any option of a question carries a target at all. */
export const hasOptionTargets = (f: Pick<FormField, 'optionTargets'>): boolean => !!f.optionTargets?.some((t) => t != null)

/* ------------------------- targets per group code ------------------------- */

/** One group code and how many answers it is after. */
export interface FormValueTarget { value: string; target: number }

/** Whether a question may carry targets per answer: a short answer filled with the member's group code. */
export const canValueTarget = (f: Pick<FormField, 'type' | 'member'>): boolean => f.type === 'short_text' && f.member === 'groupCode'

/** Whether a question carries targets per answer that apply to it. */
export const hasValueTargets = (f: Pick<FormField, 'type' | 'member' | 'valueTargets'>): boolean => canValueTarget(f) && !!f.valueTargets?.length

/** A group code as answers are matched against it: "g01 " and "G01" are one group. */
export const valueTargetKey = (s: string) => s.trim().toLocaleUpperCase('id-ID')

export interface ValueTargetTally {
  rows: { value: string; count: number; target: number }[]
  /** Answers matching none of the listed codes. */
  other: number
  /** Distinct codes among those other answers, most answered first, at most 10. */
  otherValues: { value: string; count: number }[]
}

/** A short answer's answers counted per group code, in the order the codes were listed. */
export function valueTargetTally(f: Pick<FormField, 'valueTargets'>, values: unknown[]): ValueTargetTally {
  const listed = f.valueTargets ?? []
  const counts = new Map<string, number>()
  for (const v of values) {
    if (typeof v !== 'string' || !v.trim()) continue
    const k = valueTargetKey(v)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const keys = new Set(listed.map((t) => valueTargetKey(t.value)))
  const rest = [...counts].filter(([k]) => !keys.has(k)).sort((a, b) => b[1] - a[1])
  return {
    rows: listed.map((t) => ({ value: t.value, count: counts.get(valueTargetKey(t.value)) ?? 0, target: t.target })),
    other: rest.reduce((n, [, c]) => n + c, 0),
    otherValues: rest.slice(0, 10).map(([value, count]) => ({ value, count })),
  }
}

/**
 * Targets as one entry per option, padded with nulls and trimmed to fit.
 * The two arrays are kept side by side so that moving, adding or removing an
 * option carries its own target with it rather than shifting every other one.
 */
export const alignOptionTargets = (targets: (number | null)[] | undefined, count: number): (number | null)[] =>
  Array.from({ length: count }, (_, i) => targets?.[i] ?? null)

/** Where picking the option at `i` sends the form, or '' when it changes nothing. */
export const optionNextSection = (f: Pick<FormField, 'optionNext'>, i: number): string => f.optionNext?.[i] || ''

/** Whether any option of a question routes the form somewhere of its own. */
export const hasOptionNext = (f: Pick<FormField, 'optionNext'>): boolean => !!f.optionNext?.some((t) => !!t)

/** Destinations as one entry per option, padded and trimmed the way targets are. */
export const alignOptionNext = (next: (string | null)[] | undefined, count: number): string[] =>
  Array.from({ length: count }, (_, i) => next?.[i] ?? '')

/** The images of a "Gambar" item, old single-image items included. */
export const pictureImages = (f: Pick<FormField, 'media' | 'images'>): string[] =>
  f.images?.length ? f.images.filter(Boolean) : f.media ? [f.media] : []

/** Whether a stored media key is a PDF, which a form shows in a reader rather than as a picture. */
export const isPdfKey = (key: string): boolean => /\.pdf(?:$|[?#])/i.test(key)

/** Whether a stored media key is a picture, so a form can draw it rather than offer it as a file. */
export const isImageKey = (key: string): boolean => /\.(?:jpe?g|png|webp|gif|avif|svg)(?:$|[?#])/i.test(key)

/** Whether the files of a "Gambar" item may be saved by whoever opens the form; on unless turned off. */
export const pictureCanDownload = (f: Pick<FormField, 'allowDownload'>): boolean => f.allowDownload !== false

/** One answer as stored: text, a number, several picks, or file keys. Absent when left empty. */
export type FormAnswer = string | number | string[]
export type FormAnswers = Record<string, FormAnswer>

/** The prefix an "Lainnya" answer is stored with, so it counts apart from the listed options. */
export const OTHER_PREFIX = 'Lainnya: '
export const OTHER_LABEL = 'Lainnya'

/** What the "Lainnya" option is called on this question: its own wording, or "Lainnya". */
export const otherLabelOf = (f: Pick<FormField, 'otherLabel'>): string => f.otherLabel?.trim() || OTHER_LABEL

/** Whether an answer was written in the "Lainnya" box at all, the empty box included ("Lainnya:" after trimming). */
export const isOtherAnswer = (s: string): boolean => s.startsWith(OTHER_PREFIX) || s === OTHER_PREFIX.trimEnd()

/** An answer stored as "Lainnya: …" read back under the question's own wording. */
export const otherAnswerText = (f: Pick<FormField, 'otherLabel'>, s: string): string =>
  s.startsWith(OTHER_PREFIX) ? `${otherLabelOf(f)}: ${s.slice(OTHER_PREFIX.length)}` : s

/** A fresh question id: eight characters, enough that two never collide on one form. */
export function newFieldId(): string {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789'
  let s = ''
  const bytes = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(8)) : null
  for (let i = 0; i < 8; i++) s += abc[(bytes ? bytes[i]! : Math.floor(Math.random() * 256)) % abc.length]
  return s
}

/** A new question of a kind, filled in enough to be saved as it is. */
export function blankField(type: FormFieldType): FormField {
  const base: FormField = { id: newFieldId(), type, label: '', required: false }
  if (hasOptions(type)) return { ...base, options: ['Pilihan 1', 'Pilihan 2'] }
  if (type === 'scale') return { ...base, min: 1, max: 5, minLabel: '', maxLabel: '' }
  if (type === 'image' || type === 'file') return { ...base, maxFiles: 1 }
  if (type === 'picture') return { ...base, images: [] }
  if (type === 'signature') return { ...base, label: 'Tanda tangan', required: true }
  if (type === 'section') return { ...base, nextSection: SECTION_NEXT }
  return base
}

/* ---------------------------------- schemas --------------------------------- */

export const FORM_SLUG_RULE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** A title as an address: "Survey Pra RAT 2027" → "survey-pra-rat-2027". */
export const slugifyForm = (title: string) =>
  title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '')

export const formFieldSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]{4,16}$/, 'ID pertanyaan tidak valid'),
    type: z.enum(FORM_FIELD_TYPES),
    label: z.string().trim().max(300),
    help: z.string().trim().max(1000).optional().default(''),
    required: z.boolean().optional().default(false),
    placeholder: z.string().trim().max(120).optional().default(''),
    options: z.array(z.string().trim().min(1, 'Pilihan tidak boleh kosong').max(200)).max(FORM_MAX_OPTIONS).optional(),
    allowOther: z.boolean().optional().default(false),
    otherLabel: z.string().trim().max(60).optional().default(''),
    allowDownload: z.boolean().optional().default(true),
    min: z.number().finite().nullable().optional(),
    max: z.number().finite().nullable().optional(),
    minLabel: z.string().trim().max(60).optional().default(''),
    maxLabel: z.string().trim().max(60).optional().default(''),
    maxFiles: z.number().int().min(1).max(FORM_MAX_IMAGES).optional(),
    unique: z.boolean().optional().default(false),
    media: z.string().trim().max(600).optional().default(''),
    images: z.array(z.string().trim().min(1).max(600)).max(FORM_MAX_PICTURES, `Paling banyak ${FORM_MAX_PICTURES} gambar`).optional(),
    optionTargets: z.array(z.number().int().min(1).max(FORM_OPTION_TARGET_MAX).nullable()).max(FORM_MAX_OPTIONS).optional(),
    optionNext: z.array(z.string().trim().max(16).nullable()).max(FORM_MAX_OPTIONS).optional(),
    valueTargets: z
      .array(z.object({
        value: z.string().trim().min(1, 'Kode grup tidak boleh kosong').max(60),
        target: z.number().int().min(1, 'Isi target tiap kode grup').max(FORM_OPTION_TARGET_MAX),
      }))
      .max(FORM_MAX_VALUE_TARGETS, `Paling banyak ${FORM_MAX_VALUE_TARGETS} kode grup`)
      .optional(),
    nextSection: z.string().trim().max(16).optional().default(''),
    member: z.enum(MEMBER_ATTRS).nullable().optional(),
    memberStrict: z.boolean().optional().default(false),
    prefix: z.string().max(40).optional().default(''),
    digitsOnly: z.boolean().optional().default(false),
    minLength: z.number().int().min(1).max(FORM_TEXT_MAX).nullable().optional(),
    maxLength: z.number().int().min(1).max(FORM_TEXT_MAX).nullable().optional(),
    validation: z
      .object({
        rule: z.enum(VALIDATION_RULES),
        value: z.string().max(300).optional().default(''),
        message: z.string().trim().max(200).optional().default(''),
      })
      .nullable()
      .optional(),
  })
  .superRefine((f, ctx) => {
    if (isQuestion(f.type) && !f.label) ctx.addIssue({ code: 'custom', path: ['label'], message: 'Tulis pertanyaannya' })
    if (f.type === 'picture' && !pictureImages(f).length) ctx.addIssue({ code: 'custom', path: ['media'], message: 'Pilih gambar atau PDF-nya' })
    if (f.minLength != null && f.maxLength != null && f.minLength > f.maxLength) {
      ctx.addIssue({ code: 'custom', path: ['maxLength'], message: 'Jumlah karakter paling banyak lebih kecil dari paling sedikit' })
    }
    if (f.type === 'short_text' && f.maxLength != null && f.maxLength > 500) {
      ctx.addIssue({ code: 'custom', path: ['maxLength'], message: 'Jawaban singkat paling banyak 500 karakter' })
    }
    if (f.validation && VALIDATED_TYPES.includes(f.type)) {
      const v = f.validation
      if (validationNeedsValue(v.rule) && !v.value) ctx.addIssue({ code: 'custom', path: ['validation'], message: isRegexRule(v.rule) ? 'Tulis polanya' : 'Tulis teksnya' })
      else if (isRegexRule(v.rule) && !isValidPattern(v.value)) ctx.addIssue({ code: 'custom', path: ['validation'], message: 'Pola regex tidak bisa dibaca. Periksa tanda kurung dan garis miringnya.' })
    }
    if (f.type === 'section' && !f.label && !f.help) ctx.addIssue({ code: 'custom', path: ['label'], message: 'Tulis judul bagiannya' })
    if (hasOptions(f.type)) {
      const opts = f.options ?? []
      if (opts.length < 1) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Beri paling sedikit satu pilihan' })
      const seen = new Set<string>()
      for (const o of opts) {
        const k = o.toLocaleLowerCase('id-ID')
        if (seen.has(k)) ctx.addIssue({ code: 'custom', path: ['options'], message: `Pilihan "${o}" tertulis dua kali` })
        seen.add(k)
      }
    }
    if (f.type === 'scale') {
      const lo = f.min ?? 1, hi = f.max ?? 5
      if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 0 || lo > 1 || hi < 2 || hi > 10) {
        ctx.addIssue({ code: 'custom', path: ['max'], message: 'Skala mulai dari 0 atau 1 sampai 2–10' })
      }
    }
    if (f.optionTargets?.length) {
      if (!hasOptions(f.type)) ctx.addIssue({ code: 'custom', path: ['optionTargets'], message: 'Target pilihan hanya untuk pertanyaan berpilihan' })
      else if (f.optionTargets.length > (f.options?.length ?? 0)) ctx.addIssue({ code: 'custom', path: ['optionTargets'], message: 'Target pilihan tidak cocok dengan jumlah pilihannya' })
    }
    if (f.valueTargets?.length) {
      if (!canValueTarget(f)) ctx.addIssue({ code: 'custom', path: ['valueTargets'], message: 'Target per kode grup hanya untuk jawaban singkat yang diisi kode grup dari Data Nasabah' })
      const seen = new Set<string>()
      for (const t of f.valueTargets) {
        const k = valueTargetKey(t.value)
        if (seen.has(k)) ctx.addIssue({ code: 'custom', path: ['valueTargets'], message: `Kode grup "${t.value}" tertulis dua kali` })
        seen.add(k)
      }
    }
    if (f.optionNext?.some((x) => !!x)) {
      if (!canBranch(f.type)) ctx.addIssue({ code: 'custom', path: ['optionNext'], message: 'Hanya pilihan ganda dan dropdown yang bisa membuka bagian berdasarkan jawaban' })
      else if (f.optionNext.length > (f.options?.length ?? 0)) ctx.addIssue({ code: 'custom', path: ['optionNext'], message: 'Tujuan pilihan tidak cocok dengan jumlah pilihannya' })
    }
    if (f.member && !canLinkMember(f.type, f.member)) {
      ctx.addIssue({ code: 'custom', path: ['member'], message: `Pertanyaan jenis ini tidak bisa diisi ${MEMBER_ATTR_LABELS[f.member].toLowerCase()} dari Data Nasabah` })
    }
    if (f.type === 'number' && f.min != null && f.max != null && f.min > f.max) {
      ctx.addIssue({ code: 'custom', path: ['max'], message: 'Batas atas lebih kecil dari batas bawah' })
    }
  })

const isoOrNull = z.union([z.string().datetime({ offset: true }), z.literal(''), z.null()]).optional().transform((v) => v || null)

export const formSchema = z
  .object({
    title: z.string().trim().min(3, 'Beri judul minimal 3 huruf').max(200),
    slug: z.string().trim().toLowerCase().min(3, 'Alamat minimal 3 huruf').max(80).regex(FORM_SLUG_RULE, 'Alamat hanya huruf kecil, angka, dan tanda hubung'),
    description: z.string().max(5000).optional().default(''),
    fields: z.array(formFieldSchema).max(FORM_MAX_FIELDS, `Paling banyak ${FORM_MAX_FIELDS} pertanyaan`),
    isActive: z.boolean().default(true),
    opensAt: isoOrNull,
    closesAt: isoOrNull,
    targetResponses: z.number().int().min(1).max(1_000_000).nullable().optional().default(null),
    closeAtTarget: z.boolean().default(false),
    showProgress: z.boolean().default(true),
    successMessage: z.string().trim().max(1000).optional().default(''),
    submitLabel: z.string().trim().max(40).optional().default(''),
    allowAnother: z.boolean().default(false),
  })
  .superRefine((f, ctx) => {
    if (!f.fields.some((x) => isQuestion(x.type))) ctx.addIssue({ code: 'custom', path: ['fields'], message: 'Tambahkan paling sedikit satu pertanyaan' })
    const ids = new Set<string>()
    f.fields.forEach((x, i) => {
      if (ids.has(x.id)) ctx.addIssue({ code: 'custom', path: ['fields', i, 'id'], message: 'ID pertanyaan kembar' })
      ids.add(x.id)
    })
    if (f.opensAt && f.closesAt && new Date(f.opensAt) >= new Date(f.closesAt)) {
      ctx.addIssue({ code: 'custom', path: ['closesAt'], message: 'Waktu tutup harus setelah waktu buka' })
    }
    // Data Nasabah: one question per attribute, and something to look the member up by.
    const linked = new Map<MemberAttr, number>()
    f.fields.forEach((x, i) => {
      if (!x.member) return
      if (linked.has(x.member)) ctx.addIssue({ code: 'custom', path: ['fields', i, 'member'], message: `${MEMBER_ATTR_LABELS[x.member]} dari Data Nasabah sudah dipakai pertanyaan lain` })
      else linked.set(x.member, i)
    })
    if (linked.size && !linked.has('name')) {
      const [first] = [...linked.values()]
      ctx.addIssue({ code: 'custom', path: ['fields', first!, 'member'], message: 'Hubungkan juga satu pertanyaan “Nama” ke Data Nasabah: dari situ anggota dicari dan dipilih' })
    }
    if (f.closeAtTarget && !f.targetResponses) ctx.addIssue({ code: 'custom', path: ['targetResponses'], message: 'Isi target responden dulu' })
    // A jump only ever goes forward: that alone is what keeps a form from
    // looping back on itself and trapping whoever is filling it in.
    const sectionAt = new Map<string, number>()
    f.fields.forEach((x, i) => { if (x.type === 'section') sectionAt.set(x.id, i) })
    const checkJump = (to: string, i: number, path: (string | number)[]) => {
      if (!to || to === SECTION_NEXT || to === SECTION_SUBMIT) return
      const at = sectionAt.get(to)
      if (at === undefined) ctx.addIssue({ code: 'custom', path, message: 'Bagian tujuan sudah tidak ada. Pilih lagi.' })
      else if (at <= i) ctx.addIssue({ code: 'custom', path, message: 'Hanya bisa melompat ke bagian di bawahnya' })
    }
    f.fields.forEach((x, i) => {
      if (x.type === 'section') checkJump(x.nextSection ?? '', i, ['fields', i, 'nextSection'])
      // A per-option jump is measured from the question's own place, not its
      // section's: a question may sit anywhere inside the page it belongs to.
      if (canBranch(x.type)) x.optionNext?.forEach((to, oi) => checkJump(to ?? '', i, ['fields', i, 'optionNext', oi]))
    })
  })

export type FormInput = z.input<typeof formSchema>
export type FormValues = z.output<typeof formSchema>

/* --------------------------------- sections --------------------------------- */

/** One page of a form: a "Judul bagian" and everything asked under it. */
export interface FormSection {
  /** The id of the section item that opens it; empty for a form that starts with questions. */
  id: string
  title: string
  help: string
  /** Everything shown on the page. The section item that opens it is not among them. */
  fields: FormField[]
  /** SECTION_NEXT, SECTION_SUBMIT, or the id of a later section. */
  next: string
}

/**
 * The form as the pages a respondent walks through, one per "Judul bagian",
 * with an opening page for anything asked before the first one. A form
 * without a single section item is one page, which is how every form behaved
 * before sections could be jumped between.
 */
export function formSections(fields: FormField[]): FormSection[] {
  const out: FormSection[] = []
  const open = (id: string, title: string, help: string, next: string) => out.push({ id, title, help, fields: [], next })
  for (const f of fields) {
    if (f.type === 'section') open(f.id, f.label, f.help ?? '', f.nextSection || SECTION_NEXT)
    else {
      if (!out.length) open('', '', '', SECTION_NEXT)
      out[out.length - 1]!.fields.push(f)
    }
  }
  if (!out.length) open('', '', '', SECTION_NEXT)
  return out
}

/**
 * The route a page takes once it has been answered: its own, unless an answer
 * given on it says otherwise. When several questions on one page carry
 * per-option routes, the last one answered wins — the same way Google Forms
 * resolves a page with more than one branching question.
 */
export function sectionRoute(section: FormSection, answers?: FormAnswers): string {
  let route = section.next || SECTION_NEXT
  if (!answers) return route
  for (const f of section.fields) {
    if (!canBranch(f.type) || !hasOptionNext(f)) continue
    const a = answers[f.id]
    if (typeof a !== 'string' || !a) continue
    // An "Lainnya: …" answer is not one of the listed options, so it never
    // routes: indexOf gives -1 and the page keeps its own route.
    const to = optionNextSection(f, (f.options ?? []).indexOf(a))
    if (to) route = to
  }
  return route
}

/** A route as a page index. Forward only; null when the form ends here. */
function routeTo(sections: FormSection[], at: number, route: string): number | null {
  if (route === SECTION_SUBMIT) return null
  if (route && route !== SECTION_NEXT) {
    const to = sections.findIndex((s) => s.id === route)
    // A jump whose section has since been deleted or moved up falls back to
    // simply carrying on, rather than ending the form early.
    if (to > at) return to
  }
  return at + 1 < sections.length ? at + 1 : null
}

/**
 * The page shown after the one at `at`, or null when the form ends there.
 * Without `answers` this reads the form's own routes only, which is what the
 * console needs while the form is still being built.
 */
export function sectionAfter(sections: FormSection[], at: number, answers?: FormAnswers): number | null {
  const here = sections[at]
  if (!here) return null
  return routeTo(sections, at, sectionRoute(here, answers))
}

/** Every page a respondent passes through, in order. Sections jumped over never appear. */
export function sectionPath(sections: FormSection[], answers?: FormAnswers): number[] {
  const path: number[] = []
  for (let at: number | null = 0; at !== null && !path.includes(at); at = sectionAfter(sections, at, answers)) path.push(at)
  return path
}

/**
 * The questions actually asked: those on the path the routes lay out. A
 * question in a section nothing leads to is never shown, so it is never
 * required and never validated. Pass the answers and the path follows the
 * branches the respondent actually took.
 */
export function reachableFields(fields: FormField[], answers?: FormAnswers): FormField[] {
  const sections = formSections(fields)
  // The "Judul bagian" items themselves are headings, not questions, so they
  // never come back from here whether the form has one page or ten.
  return sectionPath(sections, answers).flatMap((i) => sections[i]!.fields)
}

/** Every page this one can lead to, over every answer someone might give. */
function sectionTargets(sections: FormSection[], at: number): number[] {
  const here = sections[at]
  if (!here) return []
  // The page's own route stays in the running even when every option of a
  // branching question names a destination: an unanswered question falls back
  // to it, so a section it leads to is not unreachable.
  const routes = [here.next || SECTION_NEXT]
  for (const f of here.fields) {
    if (!canBranch(f.type)) continue
    for (const to of f.optionNext ?? []) if (to) routes.push(to)
  }
  const out = new Set<number>()
  for (const r of routes) {
    const i = routeTo(sections, at, r)
    if (i !== null) out.add(i)
  }
  return [...out]
}

/** Section indexes nothing leads to, for the console to flag while the form is built. */
export function unreachableSections(sections: FormSection[]): number[] {
  const seen = new Set([0])
  for (const queue = [0]; queue.length; ) {
    for (const n of sectionTargets(sections, queue.shift()!)) {
      if (seen.has(n)) continue
      seen.add(n)
      queue.push(n)
    }
  }
  return sections.map((_, i) => i).filter((i) => !seen.has(i))
}

/* ---------------------------------- status ---------------------------------- */

export type FormStatus = 'open' | 'inactive' | 'not_started' | 'ended' | 'full'

export const FORM_STATUS_LABELS: Record<FormStatus, string> = {
  open: 'Menerima jawaban',
  inactive: 'Ditutup',
  not_started: 'Belum dibuka',
  ended: 'Periode berakhir',
  full: 'Target tercapai',
}

interface StatusInput {
  isActive: boolean
  opensAt?: string | Date | null
  closesAt?: string | Date | null
  targetResponses?: number | null
  closeAtTarget?: boolean
}

/** Whether a form takes answers right now, and if not, why. */
export function formStatus(form: StatusInput, responses: number, now: Date = new Date()): FormStatus {
  if (!form.isActive) return 'inactive'
  if (form.opensAt && new Date(form.opensAt).getTime() > now.getTime()) return 'not_started'
  if (form.closesAt && new Date(form.closesAt).getTime() <= now.getTime()) return 'ended'
  if (form.closeAtTarget && form.targetResponses && responses >= form.targetResponses) return 'full'
  return 'open'
}

const longDate = (d: string | Date) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Makassar' }).format(new Date(d))

/** What a visitor reads in place of the form when it is not taking answers. */
export function formClosedMessage(status: FormStatus, form: StatusInput): string {
  switch (status) {
    case 'not_started': return `Formulir ini baru bisa diisi mulai ${longDate(form.opensAt!)} WITA.`
    case 'ended': return 'Periode pengisian formulir ini sudah berakhir. Terima kasih atas perhatian Anda.'
    case 'full': return 'Jumlah responden untuk formulir ini sudah mencapai target. Terima kasih atas partisipasi Anda.'
    case 'inactive': return 'Formulir ini sedang tidak menerima jawaban.'
    default: return ''
  }
}

/** Responses against the target, as a whole percentage capped at 100; null without a target. */
export function targetProgress(responses: number, target: number | null | undefined): number | null {
  if (!target || target <= 0) return null
  return Math.min(100, Math.floor((responses / target) * 100))
}

/* --------------------------------- answers ---------------------------------- */

const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
/** Indonesian numbers as people type them: 08…, +62…, 62…; 9–15 digits once the noise is gone. */
const PHONE_RULE = /^(?:\+?62|0)\d{8,13}$/
const DATE_RULE = /^\d{4}-\d{2}-\d{2}$/

const isEmpty = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0)

/** The range a scale question runs over. */
export const scaleRange = (f: Pick<FormField, 'min' | 'max'>) => {
  const lo = f.min ?? 1
  const hi = f.max ?? 5
  return Array.from({ length: Math.max(0, hi - lo + 1) }, (_, i) => lo + i)
}

export interface AnswerCheck {
  answers: FormAnswers
  /** By question id, in words a member can act on. */
  errors: Record<string, string>
}

/**
 * Answers as sent, checked against the questions and tidied for storage.
 *
 * Unknown keys are dropped, text is trimmed, a choice must be one of the
 * options (or "Lainnya: …" when the question allows it), and a number is a
 * number. File answers are only checked for shape here: each is a storage key,
 * and the API checks the keys belong to this form before keeping them.
 */
export function checkAnswers(fields: FormField[], raw: Record<string, unknown>): AnswerCheck {
  const answers: FormAnswers = {}
  const errors: Record<string, string> = {}

  for (const f of fields) {
    if (!isQuestion(f.type)) continue
    let v = raw[f.id]
    if (typeof v === 'string') v = v.trim()
    // The fixed start alone is an empty answer: the member has not typed anything.
    const prefix = f.type === 'short_text' ? (f.prefix ?? '').trim() : ''
    if (prefix && typeof v === 'string' && v === prefix) v = ''
    if (isEmpty(v)) {
      if (f.required) errors[f.id] = f.type === 'signature' ? 'Bubuhkan tanda tangan Anda.' : f.type === 'image' ? 'Unggah foto yang diminta.' : f.type === 'file' ? 'Unggah berkas yang diminta.' : hasOptions(f.type) || f.type === 'scale' ? 'Pilih salah satu jawaban.' : 'Pertanyaan ini wajib diisi.'
      continue
    }

    switch (f.type) {
      case 'short_text':
      case 'long_text': {
        let s = String(v)
        // What the member typed, without the fixed start; sent either way, stored with it.
        const typed = prefix ? (s.startsWith(prefix) ? s.slice(prefix.length) : s).trim() : s
        if (prefix) s = `${prefix}${typed}`
        if (s.length > (f.type === 'short_text' ? 500 : FORM_TEXT_MAX)) { errors[f.id] = 'Jawaban terlalu panjang.'; break }
        const unit = f.digitsOnly ? 'digit' : 'karakter'
        if (f.type === 'short_text' && f.digitsOnly && !/^\d+$/.test(typed)) { errors[f.id] = prefix ? `Isi dengan angka saja setelah “${prefix}”.` : 'Isi dengan angka saja.'; break }
        if (f.minLength != null && f.minLength === f.maxLength && typed.length !== f.minLength) { errors[f.id] = `Harus ${f.minLength} ${unit}${prefix ? ` setelah “${prefix}”` : ''}.`; break }
        if (f.minLength != null && typed.length < f.minLength) { errors[f.id] = `Paling sedikit ${f.minLength} ${unit}.`; break }
        if (f.maxLength != null && typed.length > f.maxLength) { errors[f.id] = `Paling banyak ${f.maxLength} ${unit}.`; break }
        const invalid = checkValidation(f.validation, s)
        if (invalid) { errors[f.id] = invalid; break }
        answers[f.id] = s
        break
      }
      case 'email': {
        const s = String(v).toLowerCase()
        if (!EMAIL_RULE.test(s) || s.length > 200) { errors[f.id] = 'Alamat email tidak valid.'; break }
        answers[f.id] = s
        break
      }
      case 'phone': {
        const s = String(v).replace(/[\s().-]/g, '')
        if (!PHONE_RULE.test(s)) { errors[f.id] = 'Nomor telepon tidak valid. Contoh: 081234567890.'; break }
        answers[f.id] = s
        break
      }
      case 'number': {
        const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.'))
        if (!Number.isFinite(n)) { errors[f.id] = 'Isi dengan angka.'; break }
        if (f.min != null && n < f.min) { errors[f.id] = `Paling kecil ${f.min}.`; break }
        if (f.max != null && n > f.max) { errors[f.id] = `Paling besar ${f.max}.`; break }
        answers[f.id] = n
        break
      }
      case 'date': {
        const s = String(v)
        if (!DATE_RULE.test(s) || Number.isNaN(new Date(`${s}T00:00:00Z`).getTime())) { errors[f.id] = 'Tanggal tidak valid.'; break }
        answers[f.id] = s
        break
      }
      case 'scale': {
        const n = Number(v)
        if (!scaleRange(f).includes(n)) { errors[f.id] = 'Pilih salah satu nilai.'; break }
        answers[f.id] = n
        break
      }
      case 'choice':
      case 'dropdown': {
        const s = String(v)
        const picked = pickOption(f, s)
        if (picked === null) { errors[f.id] = f.allowOther && isOtherAnswer(s) ? `Tuliskan jawaban “${otherLabelOf(f)}”.` : 'Pilihan tidak dikenal.'; break }
        answers[f.id] = picked
        break
      }
      case 'checkboxes': {
        const list = (Array.isArray(v) ? v : [v]).map((x) => String(x).trim()).filter(Boolean)
        const picked: string[] = []
        let bad = false
        for (const s of list) {
          const p = pickOption(f, s)
          if (p === null) { bad = true; break }
          if (!picked.includes(p)) picked.push(p)
        }
        if (bad) { errors[f.id] = 'Pilihan tidak dikenal.'; break }
        if (picked.length) answers[f.id] = picked
        else if (f.required) errors[f.id] = 'Pilih paling sedikit satu jawaban.'
        break
      }
      case 'signature': {
        const s = String(v)
        if (!/^forms\/[\w/.-]{10,300}$/.test(s)) { errors[f.id] = 'Tanda tangan belum terunggah. Coba lagi.'; break }
        answers[f.id] = s
        break
      }
      case 'image':
      case 'file': {
        const what = f.type === 'image' ? 'foto' : 'berkas'
        const list = (Array.isArray(v) ? v : [v]).map(String)
        if (list.length > (f.maxFiles ?? 1)) { errors[f.id] = `Paling banyak ${f.maxFiles ?? 1} ${what}.`; break }
        if (list.some((s) => !/^forms\/[\w/.-]{10,300}$/.test(s))) { errors[f.id] = `${what === 'foto' ? 'Foto' : 'Berkas'} belum terunggah. Coba lagi.`; break }
        answers[f.id] = list
        break
      }
    }
  }
  return { answers, errors }
}

/** The stored form of a choice: the option as written in the form, or "Lainnya: …"; null when it is neither. */
function pickOption(f: FormField, s: string): string | null {
  const hit = (f.options ?? []).find((o) => o.toLocaleLowerCase('id-ID') === s.toLocaleLowerCase('id-ID'))
  if (hit) return hit
  if (f.allowOther && f.type !== 'dropdown' && isOtherAnswer(s)) {
    const rest = s.slice(OTHER_PREFIX.length).trim().slice(0, 300)
    return rest ? `${OTHER_PREFIX}${rest}` : null
  }
  return null
}

/** The value a "tidak boleh sama" question is compared by: case and spacing ignored. */
export const uniqueKey = (v: FormAnswer | undefined) =>
  v === undefined ? '' : String(Array.isArray(v) ? v.join(',') : v).replace(/\s+/g, ' ').trim().toLocaleLowerCase('id-ID')

/** File keys an answer set refers to, in question order. */
export function answerFiles(fields: FormField[], answers: FormAnswers): string[] {
  const keys: string[] = []
  for (const f of fields) {
    if (!isFileType(f.type)) continue
    const v = answers[f.id]
    if (typeof v === 'string') keys.push(v)
    else if (Array.isArray(v)) keys.push(...v)
  }
  return keys
}

const idNumber = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 6 })

/** An answer as one line of text: for the table, the export and search. Files read as a count. */
export function answerText(f: FormField, v: FormAnswer | undefined): string {
  if (v === undefined || v === null || v === '') return ''
  if (f.type === 'signature') return 'Ada tanda tangan'
  if (f.type === 'image') return `${Array.isArray(v) ? v.length : 1} foto`
  if (f.type === 'file') return (Array.isArray(v) ? v : [String(v)]).map(storedFileName).join(', ')
  if (f.type === 'date' && typeof v === 'string' && DATE_RULE.test(v)) {
    const [y, m, d] = v.split('-')
    return `${d}/${m}/${y}`
  }
  if (typeof v === 'number') return idNumber.format(v)
  if (Array.isArray(v)) return v.map((x) => otherAnswerText(f, String(x))).join(', ')
  return otherAnswerText(f, v)
}

/* ---------------------------------- charts ---------------------------------- */

/**
 * How a choice question was answered, as a chart: one bar per option in the
 * order the form lists them, options nobody picked included (a zero is an
 * answer too), and every "Lainnya: …" folded into one "Lainnya" bar.
 * Checkboxes count each tick, so the bars can add up to more than the number
 * of respondents.
 */
export function questionChart(f: FormField, answers: (FormAnswer | undefined)[]): ChartData {
  if (!isChartable(f.type)) return { labels: [], series: [] }
  const labels: string[] = f.type === 'scale' ? scaleRange(f).map(String) : [...(f.options ?? [])]
  const index = new Map(labels.map((l, i) => [l.toLocaleLowerCase('id-ID'), i]))
  const counts = labels.map(() => 0)
  let other = 0
  for (const v of answers) {
    if (v === undefined || v === null || v === '') continue
    for (const one of Array.isArray(v) ? v : [v]) {
      const at = index.get(String(one).toLocaleLowerCase('id-ID'))
      if (at !== undefined) counts[at]!++
      else if (String(one).startsWith(OTHER_PREFIX)) other++
    }
  }
  if (other || (f.allowOther && f.type !== 'scale')) { labels.push(otherLabelOf(f)); counts.push(other) }
  if (f.type === 'scale') {
    if (f.minLabel) labels[0] = `${labels[0]} · ${f.minLabel}`
    if (f.maxLabel) labels[labels.length - 1] = `${labels[labels.length - 1]} · ${f.maxLabel}`
  }
  return { labels, series: [{ name: 'Jawaban', values: counts }] }
}

/** How many responses answered a question at all. */
export const answeredCount = (fieldId: string, responses: { answers: FormAnswers }[]) =>
  responses.reduce((n, r) => (isEmpty(r.answers[fieldId]) ? n : n + 1), 0)

/** The average of a scale or number question, or null when nobody answered it. */
export function averageOf(fieldId: string, responses: { answers: FormAnswers }[]): number | null {
  let sum = 0, n = 0
  for (const r of responses) {
    const v = r.answers[fieldId]
    if (typeof v === 'number' && Number.isFinite(v)) { sum += v; n++ }
  }
  return n ? Math.round((sum / n) * 100) / 100 : null
}

/* ------------------------- the website's "Hasil Formulir" -------------------- */

/** A "Hasil Formulir" block points at one question of one form, stored as "<formId>:<questionId>". */
export const formQuestionRef = (formId: string, fieldId: string) => `${formId}:${fieldId}`
export function parseFormQuestionRef(ref: string | null | undefined): { formId: string; fieldId: string } | null {
  const m = String(ref ?? '').match(/^([0-9a-f-]{36}):([a-z0-9]{4,16})$/i)
  return m ? { formId: m[1]!, fieldId: m[2]! } : null
}

/** What the website receives for a "Hasil Formulir" block: tallies only, never an answer of anyone's own. */
export interface PublicFormResult {
  formId: string
  formTitle: string
  question: string
  chart: ChartData
  /** Everyone who sent the form. */
  responses: number
  /** Of them, those who answered this question. */
  answered: number
  target: number | null
  updatedAt: string
}

/** What the website receives to draw a form. */
export interface PublicForm {
  id: string
  slug: string
  title: string
  description: string
  fields: FormField[]
  status: FormStatus
  /** Set when the form is not taking answers; what to show instead. */
  closedMessage: string
  submitLabel: string
  /** Shown only when the form asks to show its progress. */
  progress: { responses: number; target: number | null } | null
  closesAt: string | null
  /** After sending, show a link to fill the form again. */
  allowAnother: boolean
}

export const DEFAULT_FORM_SUCCESS = 'Terima kasih, jawaban Anda sudah kami terima.'
export const DEFAULT_FORM_SUBMIT = 'Kirim jawaban'
