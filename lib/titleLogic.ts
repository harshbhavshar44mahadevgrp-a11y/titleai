// Pure decision logic for the analyze pipeline — no I/O, no AI calls. Everything here decides
// something a bank relies on (is this a mortgage, was it released, what is the verdict), so it
// lives apart from the route and is exercised by lib/titleLogic.check.mjs:
//     node lib/titleLogic.check.mjs

export interface ECRow { row_number: number; col1_type: string; col2_property?: string; col3_aapnar: string; col4_lenar: string; col5_date: string; col6_deed_no: string; raw_type?: string; match_conf?: string }
// m_row / r_row = row_number of the mortgage row and of the release row (0 = no such row in the EC).
export interface Charge { lender: string; deed_no: string; date: string; release_deed_no: string; release_date: string; m_row: number; r_row: number }
// unmatched = a release whose mortgage is not in the EC (usually created before the search period).
export interface LC { active: Charge[]; released: Charge[]; unmatched: Charge[]; status: string; summary: string }

// ── digits, numbers, dates ──────────────────────────────────────────────────────────────
export const toArabic = (s: any): string => String(s == null ? '' : s)
    .replace(/[૦-૯]/g, d => String(d.charCodeAt(0) - 0x0AE6))
    .replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966))

// "No. ૨૩૦૨" / "2302." / " 2302" are all the same mutation entry: 2302.
export const normNo = (s: any): string => toArabic(s).replace(/[^0-9/\-]/g, '').replace(/^[/\-]+|[/\-]+$/g, '')

// DD/MM/YYYY, DD-MM-YYYY or DD.MM.YYYY (Indian order) -> sortable number. Unreadable -> 0.
export function dateKey(d: any): number {
    const m = toArabic(d).match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/)
    if (!m) return 0
    const yy = Number(m[3])
    const y = m[3].length === 2 ? (yy <= 30 ? 2000 + yy : 1900 + yy) : yy
    return y * 10000 + Number(m[2]) * 100 + Number(m[1])
}

// ── lenders ─────────────────────────────────────────────────────────────────────────────
const clean = (n: any) => String(n == null ? '' : n).toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim()
// Words that by themselves mean "this party lends money".
const STRONG = /\b(bank|banking|financ\w*|finserv|fincorp|nbfc|hfc|lichfl|credit|home loans?|life insurance)\b/
// Lender brand names — whole words only ("lic" must not match "Republic", "bob" not "Bobby").
const NAMED = /\b(hdfc|sbi|icici|axis|kotak|pnb|bob|boi|canara|bajaj|lic|gruh|aavas|piramal|idbi|idfc|indusind|dhfl|indiabulls|capital)\b/
// A brand name next to one of these is a builder or a society, not a lender ("Axis Developers").
const NOT_LENDER = /\b(society|developers?|infrastructure|infra|realty|builders?|constructions?|estates?)\b/
const GUJ_LENDER = /બેંક|બેન્ક|બૅંક|ફાઇનાન્સ|ફાયનાન્સ|ફાઈનાન્સ/

// "Limited", "Ltd" and "Housing" are deliberately NOT lender signals: every developer is a
// "Pvt. Ltd." and every scheme is sold through a "Co. Op. Housing Society Limited", and treating
// those as banks turned ordinary sales into phantom mortgages.
export function isBank(n: any): boolean {
    const t = clean(n)
    if (t.length < 2) return false
    return STRONG.test(t) || GUJ_LENDER.test(t) || (NAMED.test(t) && !NOT_LENDER.test(t))
}

const ALIAS: Record<string, string> = {
    sbi: 'state bank of india', bob: 'bank of baroda', boi: 'bank of india', pnb: 'punjab national bank',
    lichfl: 'lic housing finance', cbi: 'central bank of india', ubi: 'union bank of india',
}
const NOISE = new Set(['the', 'ltd', 'limited', 'pvt', 'private', 'co', 'company', 'corp', 'corporation', 'branch', 'and', 'm', 's', 'ms'])
const GENERIC = new Set(['bank', 'of', 'india', 'finance', 'financial', 'housing', 'national', 'home', 'loans', 'services'])
function lenderTokens(n: any): Set<string> {
    return new Set(clean(n).split(/[^a-z0-9]+/).flatMap(w => (ALIAS[w] || w).split(' ')).filter(w => w && !NOISE.has(w)))
}
// Same lender when one name's words are all inside the other's ("HDFC Bank" ⊂ "HDFC Bank Ltd,
// Navrangpura Branch") AND the shared part is distinctive. "Bank of India" is NOT "State Bank of
// India": its words are a subset but all generic, so only an exact word-set match counts there.
export function sameLender(a: any, b: any): boolean {
    const A = lenderTokens(a), B = lenderTokens(b)
    if (!A.size || !B.size) return false
    const [small, big] = A.size <= B.size ? [A, B] : [B, A]
    if (![...small].every(t => big.has(t))) return false
    return small.size === big.size || [...small].some(t => !GENERIC.has(t))
}

// ── mortgage lifecycle ──────────────────────────────────────────────────────────────────
const REL_TYPE = /release|reconveyance|discharge|satisfaction|no due|mukeli|mukti|giro fer|ga\.\s?(f|mu|o)|મુક્તિ|મુકેલી/
const MORT_TYPE = /mortgage|giro|deposit of title|ગીરો/

export function buildLC(active: Charge[], released: Charge[], unmatched: Charge[] = []): LC {
    const status = active.length > 0 ? 'ENCUMBERED' : (released.length + unmatched.length) > 0 ? 'CLEAR WITH PRIOR RELEASE' : 'CLEAR'
    const summary = active.length > 0
        ? 'ACTIVE: ' + active.map(x => x.lender + ' Deed:' + x.deed_no).join(' | ')
        : (released.length + unmatched.length) === 0 ? 'NIL encumbrance'
            : 'DISCHARGED: ' + [...released, ...unmatched].map(x => x.lender + ' released vide Deed No.' + x.release_deed_no + ' dated ' + x.release_date).join(' | ')
    return { active, released, unmatched, status, summary }
}

// Close the earliest active charge of `lender` that was created on or before `relDate`.
// Returns false (and changes nothing) when no active charge of that lender qualifies.
export function applyRelease(active: Charge[], released: Charge[], lender: string, relDeed: string, relDate: string, rRow = 0): boolean {
    const rk = dateKey(relDate)
    const i = active.findIndex(a => sameLender(a.lender, lender) && (!rk || !dateKey(a.date) || dateKey(a.date) <= rk))
    if (i < 0) return false
    const m = active.splice(i, 1)[0]
    m.release_deed_no = relDeed || ''; m.release_date = relDate || ''; m.r_row = rRow
    released.push(m)
    return true
}

// The document TYPE decides first, the column a lender sits in decides second:
//   release  = a lender is the executing party (col 3), or the type itself says mortgage-release
//   mortgage = the type says mortgage, or a lender is the claimant (col 4)
// A plain "Release Deed" between family members (no lender on either side) is a title document.
export function runLC(rows: ECRow[]): LC {
    const sorted = [...rows].sort((a, b) => (dateKey(a.col5_date) || 99999999) - (dateKey(b.col5_date) || 99999999))
    const active: Charge[] = [], released: Charge[] = [], unmatched: Charge[] = []
    const releases: ECRow[] = []
    for (const r of sorted) {
        const t = ((r.col1_type || '') + ' ' + (r.raw_type || '')).toLowerCase()
        const b3 = isBank(r.col3_aapnar), b4 = isBank(r.col4_lenar)
        const relType = REL_TYPE.test(t)
        if ((b3 && !b4) || (relType && (b3 || b4 || MORT_TYPE.test(t) || /reconvey/.test(t)))) releases.push(r)
        else if ((b4 && !b3) || (MORT_TYPE.test(t) && !relType))
            active.push({ lender: b4 ? r.col4_lenar : (r.col4_lenar || r.col3_aapnar), deed_no: r.col6_deed_no || '', date: r.col5_date || '', release_deed_no: '', release_date: '', m_row: r.row_number, r_row: 0 })
    }
    for (const r of releases) {
        const lender = isBank(r.col3_aapnar) ? r.col3_aapnar : isBank(r.col4_lenar) ? r.col4_lenar : r.col3_aapnar
        if (!lender) continue
        if (!applyRelease(active, released, lender, r.col6_deed_no, r.col5_date, r.row_number))
            unmatched.push({ lender, deed_no: '', date: '', release_deed_no: r.col6_deed_no || '', release_date: r.col5_date || '', m_row: 0, r_row: r.row_number })
    }
    return buildLC(active, released, unmatched)
}

// ── verdict ─────────────────────────────────────────────────────────────────────────────
// Reads ONLY the dedicated final line. The old version searched the whole analysis for the words
// "NOT CLEAR", so "boundaries are not clearly stated" rejected an otherwise clear title.
export function parseVerdict(t: any): string {
    const all = [...String(t || '').matchAll(/FINAL[_ ]VERDICT\s*[:\-—]\s*[*_`"'\s]*(NOT CLEAR|CLEAR SUBJECT TO|CLEAR)\b/gi)]
    return all.length ? all[all.length - 1][1].toUpperCase() : ''
}

// ── JSON from a model ───────────────────────────────────────────────────────────────────
// A reply cut off at max_tokens ends mid-array. Rather than lose every row/entry in it, cut back
// to the last complete object and close the brackets.
export function parseJSON(raw: any): any {
    const c = String(raw || '').replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
    const f = c.indexOf('{')
    if (f < 0) return null
    const s = c.slice(f)
    try { return JSON.parse(s.slice(0, s.lastIndexOf('}') + 1)) } catch { }
    for (let i = s.lastIndexOf('}'), n = 0; i > 0 && n < 40; i = s.lastIndexOf('}', i - 1), n++)
        for (const tail of [']}', '}', ']}]}'])
            try { return JSON.parse(s.slice(0, i + 1) + tail) } catch { }
    return null
}

// ── merging chunked scans ───────────────────────────────────────────────────────────────
// The same row/entry read in two overlapping chunks: keep, per field, whichever read is fuller.
const union = (a: any, b: any) => { const o = { ...a }; for (const k in b) if (String(b[k] ?? '').length > String(o[k] ?? '').length) o[k] = b[k]; return o }
export function mergeByKey<T>(items: T[], keyOf: (x: T) => string): T[] {
    const order: string[] = [], by = new Map<string, T>()
    for (const it of items) {
        if (!it) continue
        const k = keyOf(it) || JSON.stringify(it)
        if (by.has(k)) by.set(k, union(by.get(k), it)); else { order.push(k); by.set(k, it) }
    }
    return order.map(k => by.get(k) as T)
}
export const entryKey = (e: any) => normNo(e?.e || e?.entry_no)
// The same mutation entry is often read twice: once from its own row in the register (entry date,
// certification date, status, full narrative) and once from a summary line on a 7/12 extract, which
// shows only the ORDER or DEED date. Field by field the two would mix — the summary's order date
// used to become the entry date. So the date and status are taken together from ONE reading: the
// one that carries a certification date, or else the one with the fuller narrative.
export function mergeEntries<T>(items: T[]): T[] {
    const len = (v: any) => String(v ?? '').trim().length
    const order: string[] = [], by = new Map<string, any>()
    for (const it of items as any[]) {
        if (!it) continue
        const k = entryKey(it) || JSON.stringify(it), a = by.get(k)
        if (!a) { order.push(k); by.set(k, it); continue }
        const main = !!len(a.cd) !== !!len(it.cd) ? (len(a.cd) ? a : it) : (len(a.r) >= len(it.r) ? a : it)
        const o = union(a, it)
        if (len(main.d)) o.d = main.d
        if (len(main.s)) o.s = main.s
        if (len(main.cd)) o.cd = main.cd
        by.set(k, o)
    }
    return order.map(k => by.get(k) as T)
}
export const ecRowKey = (r: any) => {
    const no = normNo(r?.col6_deed_no), d = dateKey(r?.col5_date)
    return no ? no + '|' + (d || '') : ''
}
// EC rows read in overlapping chunks. Deed numbers restart every year at each SRO, so a row is
// "deed no. + date". But when one chunk read the date and the other did not, the two reads got
// different keys and the same row was counted twice — a mortgage read twice and released once
// then showed as still ACTIVE. An undated read is folded into the dated row with the same deed
// number when there is exactly one such row (with two or more it cannot be told which).
export function mergeECRows<T>(rows: T[]): T[] {
    const merged = mergeByKey(rows, ecRowKey)
    const out: T[] = []
    for (const r of merged) {
        const no = normNo((r as any)?.col6_deed_no)
        if (no && !dateKey((r as any)?.col5_date)) {
            const dated = merged.filter(x => x !== r && normNo((x as any)?.col6_deed_no) === no && dateKey((x as any)?.col5_date))
            if (dated.length === 1) { Object.assign(dated[0] as any, union(r, dated[0])); continue }
        }
        out.push(r)
    }
    return out
}

// Mutation entries oldest -> newest. An entry whose date could not be read is placed by its Nondh
// number instead (numbers run in sequence within a village register): it takes the date of the
// nearest lower-numbered dated entry, so it lands right after it rather than at the end.
export function sortEntries(entries: any[]): any[] {
    const num = (e: any) => parseInt(entryKey(e), 10) || 0
    const dated = entries.filter(e => dateKey(e.d || e.entry_date)).sort((a, b) => num(a) - num(b))
    const key = (e: any): number => {
        const d = dateKey(e.d || e.entry_date)
        if (d) return d
        const n = num(e)
        let k = 0
        for (const x of dated) { if (num(x) <= n) k = dateKey(x.d || x.entry_date); else break }
        return k + 0.5
    }
    return entries.map((e, i) => ({ e, i, k: key(e) })).sort((a, b) => a.k - b.k || num(a.e) - num(b.e) || a.i - b.i).map(x => x.e)
}

// ── subject-unit filter ─────────────────────────────────────────────────────────────────
// "Flat No. 401", "Flat No.401", "Flat 401", "Shop No: 4" — the "No." is optional, but the number
// must stand alone ("Flat 4th floor" is not unit 4).
const UNIT_SRC = '\\b(Flat|Unit|Shop|Office|Premises|Villa|Tenement)\\s*(?:No\\.?|Number)?\\s*[:\\-]?\\s*([A-Za-z]?-?\\s?\\d+[A-Za-z]?)\\b'
const unitParts = (s: string) => { const m = String(s || '').replace(/[^0-9a-z]/gi, '').toLowerCase().match(/^([a-z]?)(\d+[a-z]?)$/); return m ? { block: m[1], no: m[2] } : null }
// Kinds that can never be the same unit as each other ("Shop No. 4" is not "Flat No. 4").
// Unit / Premises / Villa / Tenement are generic words and are matched on the number alone.
const DISTINCT_KINDS = new Set(['flat', 'shop', 'office'])
// "D-401" and "401" are the same flat (one side just carries the block letter); "C-401" and
// "D-401" are not, and neither are "401" and "401A".
export function sameUnit(a: string, b: string, kindA = '', kindB = ''): boolean {
    const A = unitParts(a), B = unitParts(b)
    if (!A || !B) return false
    const ka = kindA.toLowerCase(), kb = kindB.toLowerCase()
    if (DISTINCT_KINDS.has(ka) && DISTINCT_KINDS.has(kb) && ka !== kb) return false
    return A.no === B.no && (!A.block || !B.block || A.block === B.block)
}
export function subjectUnit(desc: string): { kind: string; no: string } {
    const m = new RegExp(UNIT_SRC, 'i').exec(String(desc || ''))
    return m ? { kind: m[1].toLowerCase(), no: m[2].replace(/\s+/g, '') } : { kind: '', no: '' }
}
export function subjectUnitNo(desc: string): string { return subjectUnit(desc).no }
// True when a passage names one or more units but NONE of them is the subject unit.
export function aboutAnotherUnit(text: string, subjUnit: string, subjKind = ''): boolean {
    if (!subjUnit) return false
    const re = new RegExp(UNIT_SRC, 'gi')
    let m: RegExpExecArray | null, named = false
    while ((m = re.exec(String(text || ''))) !== null) { named = true; if (sameUnit(m[2], subjUnit, m[1], subjKind)) return false }
    return named
}

// ── mutation-entry numbers in the written chain ─────────────────────────────────────────
// Part IV may cite a "Mutation Entry No." only if the Revenue Record reader actually read that
// entry. The prompt says so; this enforces it. A number that is not on the list is not deleted
// (a deed recital can legitimately cite a Nondh the register copy did not include) — it is
// marked for the advocate to verify, so an invented number can never pass as a verified one.
export function flagUnknownNondh(html: string, valid: Set<string>): { html: string; flagged: string[] } {
    const flagged: string[] = []
    const out = String(html || '').replace(/(Mutation\s+Entry\s+No\.?\s*)([0-9૦-૯][0-9૦-૯\/\-]*)/gi, (all, pre, num) => {
        const n = normNo(num)
        if (!n || valid.has(n)) return all
        flagged.push(n)
        return pre + num + ' [not found in the Revenue Record produced — to be verified]'
    })
    return { html: out, flagged }
}

// ── HTML safety ─────────────────────────────────────────────────────────────────────────
// Form fields and model-extracted values are TEXT: escape them before they enter the report.
export const esc = (s: any): string => String(s == null ? '' : s).replace(/&(?!(?:amp|lt|gt|quot|#\d+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// Model-written sections ARE html, but only formatting tags belong in a report. Anything that can
// run code or load a resource is removed (the report is shown inside the app's own origin).
export const safeHtml = (h: any): string => String(h == null ? '' : h)
    .replace(/<(script|style|iframe|object|embed|svg|math)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(script|style|iframe|object|embed|svg|math|link|meta|base|form|input|button|img|video|audio|source|a)\b[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '')

// ── the five checks behind a verdict ────────────────────────────────────────────────────
// A clear title needs ALL FIVE established (master spec §1). The analysis states each one on its
// own line inside a ---CHECKS--- block; this reads that block. The result is what the report page
// shows as "4 of 5 established" — a count of named checks, never a probability or a score.
export interface TitleCheck { key: string; label: string; ok: boolean | null; reason: string }
export const CHECK_KEYS: [string, string][] = [
    ['OWNERSHIP', 'Ownership'],
    ['CHAIN', 'Chain of title'],
    ['ENCUMBRANCE', 'Encumbrances'],
    ['REVENUE', 'Revenue record'],
    ['MORTGAGEABILITY', 'Mortgageability'],
]
export function parseChecks(text: any): { checks: TitleCheck[]; conditions: string[] } {
    const t = String(text || '')
    const block = t.match(/---\s*CHECKS\s*---([\s\S]*?)(?:---\s*END CHECKS\s*---|FINAL[_ ]VERDICT|$)/i)?.[1] || ''
    const checks = CHECK_KEYS.map(([key, label]) => {
        // "NOT ESTABLISHED" must be tried first: it contains the word "ESTABLISHED".
        const m = block.match(new RegExp('^\\s*[*_-]*\\s*' + key + '\\s*[*_]*\\s*:\\s*[*_]*\\s*(NOT ESTABLISHED|ESTABLISHED)\\b[*_]*\\s*[—–:-]*\\s*(.*)$', 'im'))
        // ok === null: the analysis did not state this check (cut off, or malformed) — "not assessed".
        return { key, label, ok: m ? m[1].toUpperCase() === 'ESTABLISHED' : null, reason: m ? m[2].trim() : '' }
    })
    const c = block.match(/CONDITIONS\s*:\s*([\s\S]*)$/i)?.[1] || ''
    const conditions = c.split('\n').map(l => l.replace(/^\s*[-•*\d.)]+\s*/, '').trim()).filter(l => l && !/^none\.?$/i.test(l))
    return { checks, conditions }
}

// ── report sections that are filtered or re-used after the model writes them ─────────────
// Part III lists the documents produced and nothing else. A list of unproduced documents, and any
// entry that only says a document is missing, is removed; the rest are numbered again from 1.
export function dropPlaceholderDocs(html: string): string {
    let n = 0
    return String(html || '')
        .replace(/<div class="sph">[^<]*not\s+(?:produced|available|provided)[\s\S]*$/i, '')
        .replace(/<div class="dr">[\s\S]*?<\/div>/gi, '')
        .replace(/<div class="di">[\s\S]*?<\/div>/gi, m => /not\s+(?:available|provided|produced|submitted|furnished|found)/i.test(m.replace(/<[^>]+>/g, ' ')) ? '' : m)
        .replace(/(<span class="dn">)\s*\d+\s*\.?\s*(<\/span>)/gi, (_m, a, b) => a + (++n) + '.' + b)
}

// The alerts are shown on the report page of the app, not printed in the report. This turns the
// model's alert blocks into plain data: severity, title, what was found, and the action required.
export interface Alert { severity: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW'; title: string; text: string; direction: string }
export function parseAlerts(html: any): Alert[] {
    const plain = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
    return String(html || '').split(/<div class="ib">/i).slice(1).map(b => {
        const sev = (b.match(/<span class="s[hml]">([^<]*)<\/span>/i)?.[1] || '').toUpperCase().trim()
        const title = plain(b.match(/<div class="it">([\s\S]*?)<\/div>/i)?.[1] || '').replace(/^\d+\s*[.)]\s*/, '')
        const paras = [...b.matchAll(/<p>([\s\S]*?)<\/p>/gi)].map(p => plain(p[1])).filter(Boolean)
        const dir = paras.filter(p => /^Direction\s*:/i.test(p)).map(p => p.replace(/^Direction\s*:\s*/i, '')).join(' ')
        return {
            severity: (['CRITICAL', 'HIGH', 'MODERATE', 'LOW'].includes(sev) ? sev : 'MODERATE') as Alert['severity'],
            title: title.slice(0, 200), text: paras.filter(p => !/^Direction\s*:/i.test(p)).join(' ').slice(0, 1500), direction: dir.slice(0, 800),
        }
    }).filter(a => a.title || a.text).slice(0, 30)
}

// ── a cheaper reader's numbers are checked against the file's own text ───────────────────
// A digital PDF page carries its exact characters. Every number of four or more digits that a
// reader reports from such pages must be found in that text; the ones that are not are returned,
// and the pages are then read again by the stronger reader. A number split across two lines of a
// table cell is accepted when its two halves stand next to each other in the text.
const digitRuns = (t: any, min: number): string[] => {
    let s = toArabic(t), prev = ''
    while (s !== prev) { prev = s; s = s.replace(/(\d)પ/g, '$15').replace(/પ(?=\d)/g, '5') }   // "પ" inside a number is the digit 5
    return s.replace(/(\d)[,\u00A0](?=\d)/g, '$1').match(new RegExp('\\d{' + min + ',}', 'g')) || []
}
// Also accepted, because they are right although not printed that way: a year whose date is printed
// with two digits (09/02/08 -> 2008), an area in H-AA-SS given in sq. m., and a long number (10
// digits or more) that the page breaks into several pieces.
export function unverifiedNumbers(reply: any, layerText: any): string[] {
    const text = toArabic(layerText), runs = digitRuns(layerText, 1), known = new Set(runs), all = runs.join('')
    for (let i = 0; i + 1 < runs.length; i++) known.add(runs[i] + runs[i + 1])
    for (const m of text.matchAll(/(?<!\d)\d{1,2}\s*[./-]\s*\d{1,2}\s*[./-]\s*(\d{2})(?!\d)/g)) { known.add('19' + m[1]); known.add('20' + m[1]) }
    for (const m of text.matchAll(/(?<!\d)((?:19|20)\d{2})\s*[/-]\s*(\d{2})(?!\d)/g)) known.add(m[1].slice(0, 2) + m[2])   // 2012-13
    for (const m of text.matchAll(/(?<!\d)(\d{1,3})-(\d{2})-(\d{2})(?!\d)/g)) known.add(String(+m[1] * 10000 + +m[2] * 100 + +m[3]))
    return [...new Set(digitRuns(reply, 4))].filter(n => !known.has(n) && !known.has(n.replace(/^0+/, '')) && !(n.length >= 10 && all.includes(n)))
}

// The stronger model looked up each unverified number on the page: `printed` is what stands there,
// "derived" means the number is a correct expansion of what is printed, '' means it was not found.
// Returns the reading with the wrong numbers put right, or null when any number is still in doubt
// (the pages are then read again in full).
export function applyNumberChecks(reply: string, bad: string[], checks: any): string | null {
    let out = String(reply)
    for (const n of bad) {
        const c = (Array.isArray(checks) ? checks : []).find((x: any) => String(x?.n ?? '').trim() === n)
        const p = toArabic(c?.printed ?? '').trim()
        if (/^derived$/i.test(p)) continue
        if (!/^\d[\d, ]*$/.test(p)) return null
        const v = p.replace(/\D/g, '')
        if (v === n) continue
        const at = new RegExp('(?<!\\d)' + n + '(?!\\d)', 'g')
        if (Math.abs(v.length - n.length) > 1 || !at.test(out)) return null
        out = out.replace(at, v)
    }
    return out
}

// Is a page's text layer clean enough to be relied on by itself? Government PDFs often store Gujarati
// in a private font, which comes out as characters from unrelated scripts. Clean = almost everything
// is plain Latin, digits, punctuation, Gujarati or Devanagari.
export function cleanText(t: string): boolean {
    const body = t.replace(/\s/g, '')
    if (!body) return false
    const ok = body.match(/[\u0020-\u007E\u0A80-\u0AFF\u0900-\u097F\u2010-\u2027\u20B9\u00A0-\u00BF\u00D7]/g)?.length || 0
    return ok / body.length >= 0.985
}

// ── the EC result and the overall encumbrance position are two different answers ─────────
// The EC result comes from the EC rows alone. The overall position also counts every charge found
// in ANY other document (title deeds deposited with a lender, a project loan). One unreleased
// charge, a subsisting registered charge or an unread EC makes the overall position NOT CLEAR.
// `chargesLine`: the analysis' list, entries separated by ";;", each ending RELEASED or NOT RELEASED.
export function unreleasedCharges(chargesLine: any): string[] {
    return String(chargesLine || '').split(';;').map(x => x.trim().replace(/\s+/g, ' '))
        .filter(x => x && !/^(none|nil|not applicable)\.?$/i.test(x) && !/(?<!\bnot\s)(?<!\bun)\breleased\s*\.?\s*$/i.test(x))
}
export function encumbranceStatus(lc: LC, ecRead: boolean, chargesLine: any): { ecResult: string; overall: string; clear: boolean; unreleased: string[] } {
    const unreleased = unreleasedCharges(chargesLine)
    const ecResult = !ecRead ? 'NOT VERIFIED — no Encumbrance Certificate was read'
        : lc.active.length > 0 ? 'Registered encumbrance subsisting'
            : (lc.released.length + lc.unmatched.length) > 0 ? 'NIL subsisting registered encumbrance (earlier charges released)' : 'NIL registered encumbrance'
    const clear = ecRead && lc.active.length === 0 && unreleased.length === 0
    const overall = clear ? 'CLEAR'
        : !ecRead ? 'NOT CLEAR, the Encumbrance Certificate was not verified' + (unreleased.length ? ' and charges outside EC are pending release' : '')
            : lc.active.length > 0 ? 'NOT CLEAR, registered charge subsisting' + (unreleased.length ? ' and charges outside EC pending release' : '')
                : 'NOT CLEAR, charges outside EC pending release'
    return { ecResult, overall, clear, unreleased }
}

// ── the final review of a drafted report ────────────────────────────────────────────────
// The reviewer does not rewrite the report. It returns corrections, each an exact span of the
// draft and its replacement, and they are applied here. A span that is not found is not applied
// (and is reported), so a correction can never damage text it did not quote. Section headings
// cannot be removed.
export interface ReviewChange { from: string; to: string; why: string; applied: boolean }
export function applyReview(html: string, edits: any): { html: string; changes: ReviewChange[] } {
    let out = String(html || '')
    const changes: ReviewChange[] = []
    for (const e of (Array.isArray(edits) ? edits : []).slice(0, 80)) {
        const from = String(e?.find ?? ''), to = safeHtml(String(e?.replace ?? '')), why = String(e?.why ?? '').slice(0, 300)
        if (from.trim().length < 6 || from.length > 4000 || from === to) continue
        const heads = (s: string) => (s.match(/<div class="ph">[^<]*<\/div>/g) || []).join('|')
        const ok = out.includes(from) && heads(from) === heads(to)
        if (ok) out = out.split(from).join(to)
        changes.push({ from: from.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400), to: to.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400), why, applied: ok })
    }
    return { html: out, changes }
}
// What must never reach a bank (blockers): a missing section, two different overall encumbrance
// statuses, a self-question left in the text, a section that failed to generate. A "..." is only a
// warning — it may be part of a quotation. Each finding names the section and quotes the sentence.
const SECTION_HEADS = Array.from({ length: 25 }, (_, i) => (i + 1) + '. ')
// `heads`: how each required heading of the bank's format begins.
export function reportBlockers(body: any, heads: string[] = SECTION_HEADS): { blockers: string[]; warnings: string[] } {
    const html = String(body || ''), blockers: string[] = [], warnings: string[] = []
    const missing = heads.filter(h => !html.includes('<div class="ph">' + h)).map(h => h.replace(/[.:\s]+$/, ''))
    if (missing.length) blockers.push('Missing section(s): ' + missing.join(', '))
    // the text of each section, so a finding can say where it is. The bank's own questions (td.q) are
    // left out: "…obtained?" followed by the answer "No" is a form, not a self-question.
    const parts = html.replace(/<td class="q"[^>]*>[\s\S]*?<\/td>/g, '').split(/(?=<div class="ph">)/).map(p => ({
        name: (n => n ? 'Section ' + n : p.match(/<div class="ph">(PART\s*–?\s*\w+)/)?.[1] || p.match(/<div class="ph">([^<]*)/)?.[1] || 'Before section 1')(p.match(/<div class="ph">\s*(\d+)\./)?.[1]),
        text: p.replace(/<\/(p|li|div|td|tr|h\d)>/gi, '$& \n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' '),
    }))
    const sentences = (re: RegExp) => parts.flatMap(p => p.text.split(/\n|(?<=[.?!])\s+(?=[A-Z("])/).filter(x => re.test(x)).map(x => p.name + ': "' + x.trim().slice(0, 300) + '"'))
    const overall = new Set(parts.flatMap(p => [...p.text.matchAll(/Overall Encumbrance Status\s*:?\s*(NOT CLEAR|CLEAR)/g)].map(m => m[1])))
    if (overall.size > 1) blockers.push('Two different overall encumbrance statuses are printed — ' + sentences(/Overall Encumbrance Status\s*:?\s*(NOT CLEAR|CLEAR)/).slice(0, 4).join(' | '))
    // "? No" is caught together with its question, even when a sentence break falls between them
    const selfQ = parts.flatMap(p => [...p.text.matchAll(/[^.?!\n]*\?\s+No\b[^.?!\n]*[.?!]?/g)].map(m => p.name + ': "' + m[0].trim().slice(0, 300) + '"'))
    for (const x of selfQ.slice(0, 6)) blockers.push('A self-question is left in the text — ' + x)
    for (const x of sentences(/could not be generated/i).slice(0, 4)) blockers.push('A section could not be generated — ' + x)
    for (const x of sentences(/\.{3,}|…/).slice(0, 12)) warnings.push('"..." in the text; check whether the sentence is finished or a quotation — ' + x)
    return { blockers, warnings }
}
