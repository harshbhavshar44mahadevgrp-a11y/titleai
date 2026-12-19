// Generating one report, start to finish, with no React in it — so it can run from the queue
// (lib/generations.ts) while the user moves around the app or starts another report.
import { mergeByKey, entryKey } from './titleLogic'
import { supabase } from './supabase'
import { type DocFacts, READER_VERSION, sha256Hex, storeFile, fetchStored } from './documents'
import { kindOf } from './docKinds'

// One document of a report. pages / sizeBytes / sha256 / path are known once the file has been read
// and stored. facts = what was read from it; cachedReader = the reader that produced those facts.
export interface DocFile {
    name: string; size: string; type: string; kind: string; docType: string; fileRef?: File
    pages?: number; sizeBytes?: number; sha256?: string | null; path?: string | null
    facts?: DocFacts; cachedReader?: string
}
// One rendered page. `file` + `page` let every fact be traced back to its file and page number.
interface PageImg { base64: string; mediaType: string; name: string; file: string; page: number; docType: string; text?: string }

export interface ReportForm {
    bankName: string; applicantName: string; coApplicant: string; currentOwner: string; propertyAddress: string
    boundaryEast: string; boundaryWest: string; boundaryNorth: string; boundarySouth: string
}
export interface ReportInput { caseType: string; form: ReportForm; files: DocFile[]; editId: string | null }
export interface ReportResult { html: string; reportId: string | null; version: number; notes: string[]; files: DocFile[] }

// A failure that carries what was already read, so a retry does not read it again.
export class ReportError extends Error {
    work: DocFile[]; needsPlan: boolean; needsLogin: boolean
    constructor(message: string, o: { work?: DocFile[]; needsPlan?: boolean; needsLogin?: boolean } = {}) {
        super(message); this.work = o.work || []; this.needsPlan = !!o.needsPlan; this.needsLogin = !!o.needsLogin
    }
}

const LOAN_TYPE: Record<string, string> = {
    builder_purchase: 'Builder Purchase', resale: 'Resale Property', bt: 'Balance Transfer',
    seller_bt: 'Seller Balance Transfer', lap: 'LAP (Loan Against Property)',
}

// ================================================================
// READING CONFIG
// ================================================================
// Every page of every file is read. Each file goes to the server in its OWN small requests, so no
// page has to be dropped or shrunk to fit a shared 4.5MB request (Vercel's body limit) any more.
const PAGE_PX = 2576            // long edge in px for a SCANNED page — the most the vision model uses
const PAGE_PX_TEXT = 1568       // a page whose text layer is partly garbled: the picture still has to be read
const PAGE_PX_CLEAN = 1000      // a page whose text layer is clean: the picture shows the layout only (about 40% of the tokens)
const TEXT_MIN = 80             // characters before a page counts as carrying its own text
const TEXT_MAX = 16000          // per page
const PAGE_Q = 0.8              // JPEG quality
const MAX_FILE_PAGES = 150      // safety ceiling per file; anything past it is reported, never silently dropped
const MAX_CHUNK_B64 = 3_400_000 // images per request, as base64 characters — safely under 4.5MB
const SCAN_CONCURRENCY = 6      // scan requests in flight at once — shared by every report being generated

// Split pages into batches of at most `size` pages and MAX_CHUNK_B64 characters. Consecutive
// batches share `overlap` pages, so a row/entry that straddles a page break is whole in one of them.
function makeChunks(pages: PageImg[], size: number, overlap: number): PageImg[][] {
    const chunks: PageImg[][] = []
    let i = 0
    while (i < pages.length) {
        const c: PageImg[] = []
        let bytes = 0, j = i
        while (j < pages.length && c.length < size && (c.length === 0 || bytes + pages[j].base64.length <= MAX_CHUNK_B64)) { c.push(pages[j]); bytes += pages[j].base64.length; j++ }
        chunks.push(c)
        if (j >= pages.length) break
        i = Math.max(i + 1, j - overlap)
    }
    return chunks
}

// At most `max` requests in flight: a 100-page upload is ~25 requests, and firing them all at once
// only trips rate limits.
function limiter(max: number) {
    let active = 0
    const queue: (() => void)[] = []
    const next = () => { if (active < max && queue.length) { active++; queue.shift()!() } }
    return <T,>(fn: () => Promise<T>): Promise<T> => new Promise<T>((resolve, reject) => {
        queue.push(() => { fn().then(resolve, reject).finally(() => { active--; next() }) })
        next()
    })
}


// ONE limiter for the whole app: two reports generating side by side share the same six request
// slots, because they also share the same AI rate limit.
const run = limiter(SCAN_CONCURRENCY)

// ================================================================
// EVERY PAGE -> JPEG at reading resolution (supersampled from a higher render scale)
// ================================================================
// The text stored in a PDF page, in reading order: one line per text line, a space wherever two
// runs on a line are visibly apart (so neighbouring table cells never fuse into one number).
// '' when the page has no usable text (a scan).
async function pageText(page: any): Promise<string> {
    try {
        const tc = await page.getTextContent()
        let out = '', prev: any = null
        for (const it of tc.items as any[]) {
            if (typeof it.str !== 'string') continue
            if (prev && it.str) {
                const h = Math.abs(it.height || prev.height || 8)
                const sameLine = !prev.hasEOL && Math.abs(it.transform[5] - prev.transform[5]) < Math.max(2, h * 0.5)
                if (!sameLine) out += '\n'
                else {
                    const gap = it.transform[4] - (prev.transform[4] + (prev.width || 0))
                    if (gap > Math.max(1, h * 0.15) || gap < -h) out += ' '
                }
            }
            out += it.str
            if (it.str || it.hasEOL) prev = it
        }
        out = out.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim()
        return out.replace(/\s/g, '').length >= TEXT_MIN ? out.slice(0, TEXT_MAX) : ''
    } catch { return '' }
}

// Is a page's text layer clean enough to be relied on by itself? Government PDFs often store Gujarati
// in a private font, which comes out as characters from unrelated scripts. Clean = almost everything
// is plain Latin, digits, punctuation, Gujarati or Devanagari.
function cleanText(t: string): boolean {
    const body = t.replace(/\s/g, '')
    if (!body) return false
    const ok = body.match(/[\u0020-\u007E\u0A80-\u0AFF\u0900-\u097F\u2010-\u2027\u20B9\u00A0-\u00BF\u00D7]/g)?.length || 0
    return ok / body.length >= 0.985
}

async function renderPDF(file: File, docType: string, runNotes: string[]): Promise<PageImg[]> {
    const out: PageImg[] = []
    try {
        const pdfjsLib = await import('pdfjs-dist')
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
        const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise
        const n = Math.min(pdf.numPages, MAX_FILE_PAGES)
        if (pdf.numPages > MAX_FILE_PAGES)
            runNotes.push(file.name + ': only the first ' + MAX_FILE_PAGES + ' of ' + pdf.numPages + ' pages were read. Split the file and upload the remaining pages as a second file to include them.')
        for (let p = 1; p <= n; p++) {
            const page = await pdf.getPage(p)
            const base = page.getViewport({ scale: 1.0 })
            // A digitally generated PDF holds its exact characters: they go to the reader with the
            // picture, so numbers are taken from the file itself and not re-read off a picture.
            const text = await pageText(page)
            const px = !text ? PAGE_PX : cleanText(text) ? PAGE_PX_CLEAN : PAGE_PX_TEXT
            const vp = page.getViewport({ scale: Math.min(3.2, px / Math.max(base.width, base.height)) })
            const cv = document.createElement('canvas')
            cv.width = vp.width; cv.height = vp.height
            await page.render({ canvas: cv, canvasContext: cv.getContext('2d')!, viewport: vp }).promise
            out.push({ base64: cv.toDataURL('image/jpeg', PAGE_Q).split(',')[1], mediaType: 'image/jpeg', name: file.name + '_p' + p, file: file.name, page: p, docType, text: text || undefined })
            cv.width = 0; cv.height = 0
        }
    } catch { runNotes.push(file.name + ' could not be opened and was left out of the report.') }
    return out
}

// Photos and image scans are brought to the same reading resolution (a phone photo is several MB,
// and one request must stay under 4.5MB).
async function renderImage(file: File, docType: string, runNotes: string[]): Promise<PageImg[]> {
    try {
        const bmp = await createImageBitmap(file)
        const s = Math.min(1, PAGE_PX / Math.max(bmp.width, bmp.height))
        const cv = document.createElement('canvas')
        cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s)
        const ctx = cv.getContext('2d')!
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height)
        ctx.drawImage(bmp, 0, 0, cv.width, cv.height)
        bmp.close()
        return [{ base64: cv.toDataURL('image/jpeg', PAGE_Q).split(',')[1], mediaType: 'image/jpeg', name: file.name, file: file.name, page: 1, docType }]
    } catch { runNotes.push(file.name + ' could not be opened and was left out of the report.'); return [] }
}


// A document whose reading is already saved, and whose reader has not changed, is not read again.
export const reusable = (f: DocFile) => !!f.facts && f.cachedReader === f.docType && f.facts._v === READER_VERSION

// Generates one report. `on.step`: 0 preparing pages · 1 reading · 2 writing. Throws ReportError.
export async function runReport(input: ReportInput, on: { step: (n: number) => void; progress: (text: string) => void }): Promise<ReportResult> {
    // A report "run" is opened first. The server checks the plan here — before any page is read —
    // and every request of this report then carries the run id. Revising an existing report is free.
    const started = await fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'start', reportId: input.editId || undefined }) })
        .then(async r => ({ status: r.status, body: await r.json().catch(() => null) })).catch(() => ({ status: 0, body: null as any }))
    if (started.status === 401) throw new ReportError('Your session has ended. Please sign in again.', { needsLogin: true, work: input.files })
    if (started.body?.needsPlan) throw new ReportError(started.body.error, { needsPlan: true, work: input.files })
    if (!started.body?.success) throw new ReportError(started.body?.error || 'The report could not be started.', { work: input.files })
    const runId: string = started.body.runId

    const runNotes: string[] = []
    on.step(0)
    // Working copies of the documents. Each one is filled in as it is read (facts) and stored (path).
    let work: DocFile[] = input.files.map(f => ({ ...f }))
    try {
        const { data: { user } } = await supabase.auth.getUser()
        const uid = user?.id || ''

        // ── 0. A file already read for an EARLIER report is not read again ──
        // The same land records, NA orders and builder's deeds are uploaded for every flat in a scheme.
        // An identical file (same bytes), added under the same type, has the same reading: it is taken
        // from the user's own earlier report and costs nothing. Only that user's rows are visible here.
        const fromEarlier: string[] = []
        if (uid) await Promise.all(work.filter(x => !reusable(x) && x.fileRef).map(async f => {
            try {
                f.sha256 = f.sha256 || await sha256Hex(f.fileRef!)
                const { data } = await supabase.from('report_documents').select('facts, pages, storage_path')
                    .eq('sha256', f.sha256).eq('reader', f.docType).eq('kind', f.kind).not('facts', 'is', null)
                    .order('created_at', { ascending: false }).limit(5)
                const hit = (data || []).find((d: any) => d.facts?._v === READER_VERSION)
                if (!hit) return
                f.facts = hit.facts; f.cachedReader = f.docType
                f.pages = hit.pages || f.pages; f.sizeBytes = f.fileRef!.size; f.path = hit.storage_path || f.path
                fromEarlier.push(f.name)
            } catch { /* not found or not reachable: the file is simply read */ }
        }))
        if (fromEarlier.length) runNotes.push(fromEarlier.length + ' document(s) are identical to files read for an earlier report of yours and were not read again: ' + fromEarlier.join(', ') + '. To force a fresh reading of a file, add it under a different document type.')

        // ── 1. Render EVERY page of every document that has to be read ──
        const pagesOf = new Map<DocFile, PageImg[]>()
        for (const f of work.filter(x => !reusable(x))) {
            if (!f.fileRef && f.path) {
                // its type was changed, so it must be read again: fetch the stored original
                on.progress('Fetching the stored file: ' + f.name)
                f.fileRef = await fetchStored(f.path, f.name) || undefined
            }
            if (!f.fileRef) throw new Error(f.name + ' has to be read again, but its original file is not stored. Remove it from the list and add the file again.')
            on.progress('Preparing pages: ' + f.name)
            const file = f.fileRef
            const pages = file.type === 'application/pdf' ? await renderPDF(file, f.docType, runNotes)
                : file.type.startsWith('image/') ? await renderImage(file, f.docType, runNotes)
                    : (runNotes.push(f.name + ' is not a PDF or an image and was left out of the report.'), [])
            if (pages.length) { pagesOf.set(f, pages); f.pages = pages.length; f.sizeBytes = file.size; f.facts = undefined }
        }
        // a file that could not be opened is left out (a note says so)
        work = work.filter(f => reusable(f) || pagesOf.has(f))
        if (work.length === 0) throw new Error('None of the files could be opened.')
        const toRead = work.filter(f => pagesOf.has(f))
        const reused = work.length - toRead.length

        // ── 2. Read them, each file in its own small requests ──
        on.step(1)
        const scanUsage = { input: 0, output: 0, calls: 0, cached: 0, usd: 0 }
        let done = 0, total = 0
        const tick = () => { done++; on.progress('Reading every page: ' + done + ' / ' + total + ' page-batches done' + (reused ? ' · ' + reused + ' document(s) reused, not read again' : '') + '...') }
        const post = (payload: any) => fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, runId }) }).then(r => r.json()).catch(() => null)
        const toImgs = (c: PageImg[]) => c.map(p => ({ data: p.base64, mediaType: p.mediaType, name: p.name, docType: p.docType, text: p.text }))
        // One request, retried once. A batch that still fails stops the run: a report is never
        // generated from a partly-read document.
        const scan = async (label: string, payload: any, ok: (r: any) => boolean): Promise<any> => {
            let res = await run(() => post(payload))
            if (!res?.success || !ok(res)) res = await run(() => post(payload))
            if (!res?.success || !ok(res)) throw new Error(label + ' could not be read' + (res?.error ? ' (' + res.error + ')' : '') + '. No report was generated — please click Generate again.')
            if (res.usage) { scanUsage.input += res.usage.input || 0; scanUsage.output += res.usage.output || 0; scanUsage.calls += res.usage.calls || 0; scanUsage.cached += res.usage.cached || 0; scanUsage.usd += res.usage.usd || 0 }
            tick()
            return res
        }

        // Deeds and every other document: all pages, 5 at a time. A batch whose transcription hit
        // the output limit is read again in halves rather than lose its tail.
        const deedScan = async (f: DocFile, c: PageImg[], totalPages: number): Promise<{ text: string; rev: PageImg[] }> => {
            const res = await scan(f.name, { mode: 'deed-scan', fileName: f.name, docKind: kindOf(f.kind).label, pageFrom: c[0].page, pageTo: c[c.length - 1].page, totalPages, images: toImgs(c) }, r => typeof r.deedFacts === 'string')
            if (res.truncated && c.length > 1) {
                const mid = Math.ceil(c.length / 2)
                total += 2
                const [a, b] = await Promise.all([deedScan(f, c.slice(0, mid), totalPages), deedScan(f, c.slice(mid), totalPages)])
                return { text: a.text + '\n' + b.text, rev: [...a.rev, ...b.rev] }
            }
            if (res.truncated) runNotes.push(f.name + ', page ' + c[0].page + ': the page holds more text than one read can return — the end of that page may be missing from the report.')
            const revPages: number[] = Array.isArray(res.revenuePages) ? res.revenuePages : []
            return { text: res.deedFacts, rev: c.filter(p => revPages.includes(p.page)) }
        }
        const revScan = (chunks: PageImg[][]) => Promise.all(chunks.map((c, idx) =>
            scan('Revenue Record', { mode: 'revenue-scan', continuation: idx > 0, images: toImgs(c) }, r => !!r.revData).then(r => r.revData)))
        // The EC: ONLY files added as the EC, each file on its own. The first batch carries the EC's
        // header — if it is not an EC, nothing in that file is used as one. Later batches that are
        // plainly not EC table pages (a 7/12 bound into the same PDF) are left out too.
        const ecScanFile = async (f: DocFile, chunks: PageImg[][]): Promise<any[] | null> => {
            const parts = await Promise.all(chunks.map((c, idx) =>
                scan('Encumbrance Certificate (' + f.name + ')', { mode: 'ec-scan', continuation: idx > 0, images: toImgs(c) }, r => !!r.ecData).then(r => r.ecData)))
            if (parts[0]?.is_ec === false) { runNotes.push(f.name + ' was added as the EC but is not an Encumbrance Certificate — it was not used as the EC.'); return null }
            const used = parts.filter(p => p && p.is_ec !== false)
            if (used.length < parts.length) runNotes.push(f.name + ': ' + (parts.length - used.length) + ' batch(es) of pages are not EC table pages and were not read as EC rows.')
            return used
        }

        // One document, read by the reader its type calls for. The result is that document's facts.
        const foundRevIn: string[] = []
        const readDoc = async (f: DocFile, pages: PageImg[]): Promise<DocFacts> => {
            if (f.docType === 'ec') { const used = await ecScanFile(f, makeChunks(pages, 5, 1)); return used ? { ec: used } : { ec: [], notEc: true } }
            if (f.docType === 'revenue') return { rev: (await revScan(makeChunks(pages, 5, 1))).filter(Boolean) }
            // a deed, an order, a permission — and a release deed, which is a title document too
            const [rs, rel] = await Promise.all([
                Promise.all(makeChunks(pages, 5, 0).map(c => deedScan(f, c, pages.length))),
                f.docType === 'release'
                    ? Promise.all(makeChunks(pages, 5, 0).map(c => scan('Release deed (' + f.name + ')', { mode: 'release-scan', images: toImgs(c) }, r => Array.isArray(r.releases)).then(r => r.releases)))
                    : Promise.resolve(null),
            ])
            // Saved with the reading: the writer must know which files were read off pictures, so a
            // doubtful spelling in a scan is never reported as a defect in the document itself.
            const scanned = pages.filter(p => !p.text).length
            const source = scanned === 0 ? 'SOURCE: DIGITAL — all ' + pages.length + ' page(s) carry the exact text of the file.'
                : 'SOURCE: SCANNED — ' + (scanned === pages.length ? 'every page' : scanned + ' of ' + pages.length + ' pages') + ' read from page pictures; names, firm names and digits from those pages may be misread.'
            const facts: DocFacts = { deed: source + '\n' + rs.map(r => r.text).join('\n') }
            if (rel) facts.releases = rel.flat().filter(Boolean)
            // Revenue Record pages found inside this file go to the Revenue Record reader as well,
            // so their mutation entries reach the chain even though the file was added as something else.
            const found = rs.flatMap(r => r.rev)
            if (found.length > 0) {
                const c2 = makeChunks(found, 5, 1)
                total += c2.length
                facts.rev = (await revScan(c2)).filter(Boolean)
                foundRevIn.push(f.name)
            }
            return facts
        }

        total = toRead.reduce((n, f) => { const p = pagesOf.get(f)!; return n + makeChunks(p, 5, f.docType === 'ec' || f.docType === 'revenue' ? 1 : 0).length * (f.docType === 'release' ? 2 : 1) }, 0)
        on.progress(toRead.length
            ? 'Reading every page of ' + toRead.length + ' document(s) (' + toRead.reduce((n, f) => n + (f.pages || 0), 0) + ' pages)' + (reused ? ' · ' + reused + ' reused' : '') + '...'
            : 'No document changed — reusing what was already read...')
        await Promise.all(toRead.map(async f => { f.facts = { ...(await readDoc(f, pagesOf.get(f)!)), _v: READER_VERSION }; f.cachedReader = f.docType }))
        pagesOf.clear()   // the page images are no longer needed — let the browser free them
        if (foundRevIn.length) runNotes.push('Revenue Record pages were found inside ' + foundRevIn.join(', ') + ' and were read by the Revenue Record reader. Adding such files under "Revenue record" is more reliable.')

        // ── keep the original files (new ones only; an identical file is stored once) ──
        const notKept: string[] = []
        let notKeptWhy = ''
        if (uid) for (const f of toRead) {
            if (!f.fileRef || f.path) continue
            on.progress('Saving the file: ' + f.name)
            f.sha256 = await sha256Hex(f.fileRef)
            const st = await storeFile(uid, f.fileRef, f.sha256)
            f.path = st.path
            if (!st.path) { notKept.push(f.name); notKeptWhy = st.reason || notKeptWhy }
            // storage that is not set up fails the same way for every file — do not try the rest
            if (!st.path && /bucket not found/i.test(st.reason || '')) { notKept.push(...toRead.filter(x => x !== f && x.fileRef && !x.path && !notKept.includes(x.name)).map(x => x.name)); break }
        }
        if (notKept.length) runNotes.push(/bucket not found/i.test(notKeptWhy)
            ? 'The ' + notKept.length + ' uploaded file(s) were read but not kept, because document storage is not set up on this database yet (the "cases, documents and versions" database update has not been run). The report itself is not affected.'
            : notKept.length + ' file(s) were read but could not be kept (' + notKeptWhy + '): ' + notKept.join(', ') + '. The report is not affected.')

        // ── assemble everything from the documents' facts (newly read and reused alike) ──
        const revParts = work.flatMap(f => f.facts?.rev || []).filter(Boolean)
        let precomputedRevData: any = null
        if (revParts.length > 0) {
            const pick = (k: string) => { for (const p of revParts) if (p[k]) return p[k]; return '' }
            // Several parcels (or several extracts) each have their own header: keep every distinct
            // value, so the second parcel's owners, charges and case notes are not dropped.
            const all = (k: string) => [...new Set(revParts.map((p: any) => String(p[k] || '').trim()).filter(Boolean))].join(' || ')
            precomputedRevData = {
                document_type_found: pick('document_type_found'),
                village: pick('village'), taluka: pick('taluka'), district: pick('district'),
                survey_block_no: all('survey_block_no'), total_area: all('total_area'),
                land_use: pick('land_use'), tenure: pick('tenure'),
                ownership_column: all('ownership_column'), boja_column: all('boja_column'),
                ganot_column: all('ganot_column'), na_order: all('na_order'),
                record_date: all('record_date'), other_notes: all('other_notes'),
                // The same Nondh read in two batches is merged field by field — never lost, never doubled.
                entries: mergeByKey(revParts.flatMap((p: any) => p.mutation_entries || p.entries || []), entryKey),
            }
        }

        let precomputedEcData: any = null
        const ecDocs = work.filter(f => f.docType === 'ec')
        if (ecDocs.length > 0) {
            const accepted = ecDocs.filter(f => !f.facts?.notEc && (f.facts?.ec || []).length > 0)
            const parts = accepted.flatMap(f => f.facts!.ec!)
            precomputedEcData = {
                is_ec: accepted.length > 0,
                metas: parts.filter((p: any) => p.ec_app_number).map((p: any) => ({ ec_app_number: p.ec_app_number, ec_date: p.ec_date, ec_from: p.ec_from, ec_to: p.ec_to })),
                rows: parts.flatMap((p: any) => p.rows || []),
                pre_screen_releases: parts.flatMap((p: any) => p.pre_screen_releases || []),
            }
        }
        const releases = work.flatMap(f => f.facts?.releases || []).filter(Boolean)

        // Every file's transcription, labelled with the file name, page count and chosen type.
        const deedDocs = work.filter(f => typeof f.facts?.deed === 'string')
        const deedFacts = deedDocs.map(f => '===== FILE: ' + f.name + ' (' + (f.pages || 1) + ' page' + ((f.pages || 1) > 1 ? 's' : '') + ')' + ' [uploaded as: ' + kindOf(f.kind).label + ']' + ' =====\n' + (f.facts!.deed || '').trim()).join('\n\n')
        const docList = work.map(f => ({ name: f.name, docType: kindOf(f.kind).label, pages: f.pages || 1 }))

        on.progress([precomputedRevData && 'Revenue Record: ' + precomputedRevData.entries.length + ' mutation entries ✓', precomputedEcData && 'EC: ' + precomputedEcData.rows.length + ' rows ✓', deedDocs.length + ' other document(s) ✓'].filter(Boolean).join(' · ') + ' — writing the report...')

        // ── 3. Write the report from what was read (no page images in this request) ──
        on.step(2)
        const res = await fetch('/api/analyze', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                images: [], runId,
                deedFacts, releases, revData: precomputedRevData, revSource: work.some(f => f.docType === 'revenue') ? 'tagged' : 'untagged',
                ecData: precomputedEcData, docList,
                // saved with the report: each document, the type chosen for it, where its file is, what was read
                documents: work.map(f => ({ name: f.name, kind: f.kind, reader: f.docType, pages: f.pages || 0, size: f.sizeBytes || 0, sha256: f.sha256 || null, path: f.path || null, facts: f.facts || null })),
                scanUsage, reusedDocuments: reused,
                caseType: input.caseType, appId: 'AUTO-' + Date.now().toString().slice(-6),
                loanType: LOAN_TYPE[input.caseType] || 'LAP', ...input.form,
            })
        })

        if (res.status === 413) {
            throw new Error('The request was too large. Please try again with fewer documents.')
        }
        if (!res.ok) {
            const errText = await res.text()
            // Try to parse as JSON and pull the clean error field; fall back to raw text.
            // No truncation — full message needed to diagnose actual API errors.
            let cleanMsg = errText
            try {
                const parsed = JSON.parse(errText)
                if (parsed?.error) cleanMsg = typeof parsed.error === 'string' ? parsed.error : JSON.stringify(parsed.error)
            } catch { }
            throw new Error('Server error ' + res.status + ': ' + cleanMsg)
        }
        const data = await res.json()
        if (!data.success) throw new Error(data.error || 'Analysis failed')
        on.step(3)
        if (!data.saved) runNotes.push(/schema cache|does not exist|relation .* not/i.test(data.saveError || '')
            ? 'This report was generated but could NOT be saved to My reports, because the "cases, documents and versions" database update has not been run on this database yet. Print or save it as a PDF now.'
            : 'This report was generated but could NOT be saved to My reports' + (data.saveError ? ' (' + data.saveError + ')' : '') + '. Print or save it as a PDF now.')
        // the documents keep their readings, without the File objects (they are stored, or no longer needed)
        return { html: data.report, reportId: data.saved ? data.reportId : null, version: data.version || 1, notes: runNotes, files: work.map(f => ({ ...f, fileRef: undefined })) }
    } catch (err: any) {
        // hand back whatever was already read, so the next attempt only reads what is still missing
        throw err instanceof ReportError ? err : new ReportError(err?.message || 'Unknown error', { work })
    }
}
