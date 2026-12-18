"use client"
import { useState, useRef, useEffect } from 'react'
import Sidebar from '@/components/Sidebar'
import { mergeByKey, entryKey } from '@/lib/titleLogic'

const DOC_TYPES = ['Sale Deed', 'Encumbrance Certificate (EC)', 'Revenue Record 7/12', 'NA Order', 'Development Permission', 'Draft Sale Deed', 'Property Card', 'Layout Approval', 'Mutation Entry', 'Completion Certificate', 'Mortgage Document', 'Other']

const FILE_TAGS = [
    { id: 'auto', label: 'Auto', color: '#475569' },
    { id: 'ec', label: '📋 EC', color: '#6366f1' },
    // Revenue tag — lets the user mark the 7/12 / FERFAR so it gets the same
    // full-quality, all-pages priority scan as EC (drives the Part IV chain).
    { id: 'revenue', label: '📜 Revenue 7/12', color: '#a16207' },
    // A standalone Mortgage Release / Reconveyance deed or lender's No-Dues letter (e.g. one
    // executed after the EC was issued). It is read together with the EC and closes the matching charge.
    { id: 'release', label: '🔓 Release Deed / NOC', color: '#16a34a' },
]

// First guess of a file's tag from its name — the user can always change it. Untagged files are
// read at reduced quality and an untagged EC is not read as an EC at all, so a good default matters.
const guessTag = (name: string) =>
    /(^|[^a-z])ec([^a-z]|$)|encumbrance|બોજા/i.test(name) ? 'ec'
        : /(^|[^0-9])7[\s_\-\/.]?12([^0-9]|$)|ferfar|satbara|nondh|mutation|hakk|namuna|revenue|નોંધ|ફેરફાર/i.test(name) ? 'revenue'
            : /release|reconvey|mukti|no[\s_\-]?due/i.test(name) ? 'release'
                : 'auto'

const CASE_TYPES = [
    { id: 'builder_purchase', label: 'Builder Purchase', icon: '🏗️', desc: 'New flat/plot from developer', color: '#f59e0b' },
    { id: 'resale', label: 'Resale', icon: '🔑', desc: 'Resale property purchase', color: '#6366f1' },
    { id: 'bt', label: 'Balance Transfer', icon: '🔄', desc: 'BT from another bank', color: '#3b82f6' },
    { id: 'seller_bt', label: 'Seller BT', icon: '💼', desc: 'Seller side Balance Transfer', color: '#8b5cf6' },
    { id: 'lap', label: 'LAP / Mortgage', icon: '🏦', desc: 'Loan Against Property', color: '#10b981' },
]

const loanTypeMap: Record<string, string> = {
    builder_purchase: 'Builder Purchase',
    resale: 'Resale Property',
    bt: 'Balance Transfer',
    seller_bt: 'Seller Balance Transfer',
    lap: 'LAP (Loan Against Property)',
}

interface DocFile { name: string; size: string; type: string; docType: string; fileRef?: File }

// ================================================================
// PAYLOAD BUDGET CONFIG — prevents 413 Request Entity Too Large
// Vercel hard limit = 4.5MB per request body
// Base64 adds ~33% overhead, so target raw image bytes well under that
// ================================================================
const TARGET_TOTAL_BYTES = 3_200_000   // ~3.2MB raw -> ~4.3MB after base64, safe under 4.5MB
const MIN_QUALITY = 0.35
const MIN_MAXPX = 650

export default function UploadPage() {
    const [dragging, setDragging] = useState(false)
    const [files, setFiles] = useState<DocFile[]>([])
    const [selectedType, setSelectedType] = useState('')
    const [caseType, setCaseType] = useState('')
    const [caseSelected, setCaseSelected] = useState(false)
    const [errorMsg, setErrorMsg] = useState('')
    const [generating, setGenerating] = useState(false)
    const [reportData, setReportData] = useState<any>(null)
    const [step, setStep] = useState(0)
    const [progress, setProgress] = useState('')
    // Things the user must know about this run: pages left out, files that could not be read.
    const [notes, setNotes] = useState<string[]>([])

    const [bankName, setBankName] = useState('')
    const [applicantName, setApplicantName] = useState('')
    const [coApplicant, setCoApplicant] = useState('')
    const [currentOwner, setCurrentOwner] = useState('')
    const [propertyAddress, setPropertyAddress] = useState('')
    const [boundaryEast, setBoundaryEast] = useState('')
    const [boundaryWest, setBoundaryWest] = useState('')
    const [boundaryNorth, setBoundaryNorth] = useState('')
    const [boundarySouth, setBoundarySouth] = useState('')

    const inputRef = useRef<HTMLInputElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)

    const steps = [
        { step: '01', title: 'Reading documents...', desc: 'Extracting from PDFs' },
        { step: '02', title: 'EC extraction...', desc: '3-pass EC header + rows' },
        { step: '03', title: 'Title chain analysis...', desc: 'Deep legal verification' },
        { step: '04', title: 'Checking EC and 7/12...', desc: 'Cross-verifying documents' },
        { step: '05', title: 'Writing legal opinion...', desc: 'Generating final report' },
    ]

    const selectedCase = CASE_TYPES.find(c => c.id === caseType) || CASE_TYPES[0]

    useEffect(() => {
        const canvas = canvasRef.current; if (!canvas) return
        const ctx = canvas.getContext('2d'); if (!ctx) return
        canvas.width = window.innerWidth; canvas.height = window.innerHeight
        const words = ['TITLEAI', 'SALEDEED', 'EC', '7/12', 'NAORDER', 'RISK', 'SURVEY', 'MUTATION', 'LEGAL', 'BANK']
        const fontSize = 13; const cols = Math.floor(canvas.width / fontSize)
        const drops: number[] = Array(cols).fill(1)
        const speeds: number[] = Array(cols).fill(0).map(() => Math.random() * 0.4 + 0.2)
        const draw = () => {
            ctx.fillStyle = 'rgba(2,2,8,0.05)'; ctx.fillRect(0, 0, canvas.width, canvas.height)
            for (let i = 0; i < drops.length; i++) {
                const word = words[Math.floor(Math.random() * words.length)]
                ctx.fillStyle = 'rgba(99,102,241,' + (Math.random() * 0.5 + 0.3) + ')'
                ctx.font = 'bold ' + fontSize + 'px monospace'
                ctx.fillText(word[Math.floor(Math.random() * word.length)], i * fontSize, drops[i] * fontSize)
                if (drops[i] * fontSize > canvas.height && Math.random() > 0.975) drops[i] = 0
                drops[i] += speeds[i]
            }
        }
        const interval = setInterval(draw, 40)
        return () => clearInterval(interval)
    }, [])

    const addFiles = (newFiles: File[]) => {
        setFiles(prev => {
            const existing = new Set(prev.map(f => f.name + f.size))
            const toAdd = newFiles.filter(f => !existing.has(f.name + f.size))
            return [...prev, ...toAdd.map(f => ({
                name: f.name, size: (f.size / 1024).toFixed(1) + ' KB',
                type: selectedType || 'Auto Detect',
                docType: guessTag(f.name),
                fileRef: f
            }))]
        })
        setErrorMsg(''); setReportData(null)
    }

    const updateFileTag = (idx: number, tag: string) =>
        setFiles(prev => prev.map((f, i) => i === idx ? { ...f, docType: tag } : f))

    // ================================================================
    // PDF -> IMAGES with ADAPTIVE compression (fixes 413 error)
    // pageBudget = how many pages THIS file is allowed (priority-based)
    // quality/maxPx shrink automatically when many files are uploaded
    // ================================================================
    const extractTextFromPDF = async (
        file: File,
        imgArr: any[],
        docType: string,
        pageBudget: number,
        quality: number,
        maxPx: number,
        runNotes: string[]
    ): Promise<string> => {
        try {
            const pdfjsLib = await import('pdfjs-dist')
            pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
            const arrayBuffer = await file.arrayBuffer()
            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise

            const pagesToProcess = Math.min(pdf.numPages, pageBudget)
            if (pdf.numPages > pageBudget && (docType === 'revenue' || docType === 'ec'))
                runNotes.push(file.name + ': only the first ' + pageBudget + ' of ' + pdf.numPages + ' pages were read. Split the file and upload the remaining pages as a second file to include them.')
            let fullText = '\n===== DOCUMENT: ' + file.name + ' =====\n'

            for (let pageNum = 1; pageNum <= pagesToProcess; pageNum++) {
                const page = await pdf.getPage(pageNum)
                const textContent = await page.getTextContent()
                const pageText = textContent.items.map((item: any) => item.str).join(' ').trim()
                fullText += '\n--- Page ' + pageNum + ' ---\n' + pageText + '\n'

                // Revenue (FERFAR / 7-12 / Mutation register) carries a dense Gujarati
                // narrative column. The generic 1.6x cap (~115 DPI on A4) reads the big bold
                // Nondh NUMBERS but NOT the fine per-entry date / parties / narrative — which
                // is why the chain showed Nondh numbers with "date not stated in extract".
                // KEY LIMIT: Claude's vision API internally downscales any image to ~1568px on
                // the long edge, so rendering beyond ~1550px gains NOTHING it can see while
                // tripling the payload + processing time (that is what caused the 504 timeout).
                // So target ~1550px — Claude's useful ceiling — but SUPERSAMPLE it from a higher
                // render scale so the downscaled image is crisper than a direct low-res render.
                // Slightly smaller + lighter for long registers so many pages still fit in time.
                // Revenue is sent in its OWN chunked requests (≤8 pages each), so it never has to
                // share the 4.5MB budget with other docs — we can therefore keep EVERY revenue
                // page at full OCR-grade quality regardless of how long the register is.
                let scaleCap = 1.6, pxCap = maxPx, q = quality
                if (docType === 'revenue' || docType === 'ec') { scaleCap = 2.5; pxCap = 1550; q = 0.80 }
                const baseVp = page.getViewport({ scale: 1.0 })
                const scale = Math.min(scaleCap, pxCap / Math.max(baseVp.width, baseVp.height))
                const vp = page.getViewport({ scale })
                const cv = document.createElement('canvas')
                cv.width = vp.width; cv.height = vp.height
                await page.render({ canvas: cv, canvasContext: cv.getContext('2d')!, viewport: vp }).promise
                imgArr.push({
                    base64: cv.toDataURL('image/jpeg', q).split(',')[1],
                    mediaType: 'image/jpeg',
                    name: file.name + '_p' + pageNum,
                    docType
                })
            }
            return fullText
        } catch (e) { runNotes.push(file.name + ' could not be opened and was left out of the report.'); return '' }
    }

    // ================================================================
    // Estimate base64 payload size (approx) from raw image byte count
    // ================================================================
    const estimateBase64Bytes = (rawBytes: number) => Math.ceil(rawBytes * 1.37)

    const handleGenerate = async () => {
        if (files.length === 0) { setErrorMsg('Pehle documents upload karo!'); return }
        if (!applicantName.trim()) { setErrorMsg('Applicant Name bharo!'); return }
        if (!bankName.trim()) { setErrorMsg('Bank Name bharo!'); return }
        if (!currentOwner.trim()) { setErrorMsg('Current Owner / Mortgagor bharo!'); return }

        const missing = [!files.some(f => f.docType === 'ec') && 'EC', !files.some(f => f.docType === 'revenue') && 'Revenue 7/12'].filter(Boolean)
        if (missing.length > 0 && !window.confirm('No file is tagged as ' + missing.join(' or ') + '.\n\nThe Encumbrance Certificate is read ONLY from files tagged "EC" — without that tag the report will say the EC was not provided. The title chain is built from files tagged "Revenue 7/12" — untagged, they are read at reduced quality and older entries are lost.\n\nPress Cancel to go back and tag the files, or OK to generate anyway.')) return

        const runNotes: string[] = []
        setGenerating(true); setReportData(null); setStep(0); setErrorMsg(''); setProgress(''); setNotes([])
        let s = 0
        const iv = setInterval(() => { s++; setStep(s); if (s >= steps.length) clearInterval(iv) }, 8000)

        try {
            const pdfFiles = files.filter(f => f.fileRef)
            const fileCount = pdfFiles.length

            // ── SMART PAGE BUDGET ──
            // EC + Release + Mortgage tagged files = priority, get up to 3 pages
            // "auto"/untagged files = fewer pages when file count is high
            // This prevents 14 files x 3 pages = 42 huge images crashing the request
            // Revenue Record (7/12 / FERFAR) MUST be priority too — it is the source of the
            // entire Part IV title chain. Previously only 'ec' was priority, so the FERFAR
            // register got compressed to low quality and trimmed to 2 pages, cutting off most
            // of its 15-25 Nondh entries. That starvation is why the chain fell back to EC/deed
            // data. Give revenue (and release/mortgage) the same full-quality, all-pages
            // treatment as EC.
            const priorityTags = new Set(['ec', 'revenue', 'release', 'mortgage'])
            const priorityCount = pdfFiles.filter(f => priorityTags.has(f.docType)).length
            const normalCount = fileCount - priorityCount

            let normalPageBudget = 3
            if (fileCount > 10) normalPageBudget = 2  // min 2 pages — Revenue Record may be on page 2
            else if (fileCount > 6) normalPageBudget = 2

            // ── ADAPTIVE COMPRESSION ──
            // More files = more aggressive shrink, but EC files always get best quality
            let normalQuality = 0.85, normalMaxPx = 1200
            let priorityQuality = 0.85, priorityMaxPx = 1200
            // Priority files (EC, Revenue, Release, Mortgage) ALWAYS get full quality
            // regardless of file count — these are the critical documents. Only normal
            // files get compressed aggressively when many files are uploaded.
            if (fileCount > 14) { normalQuality = 0.40; normalMaxPx = 700; priorityQuality = 0.85; priorityMaxPx = 1200 }
            else if (fileCount > 10) { normalQuality = 0.45; normalMaxPx = 780; priorityQuality = 0.85; priorityMaxPx = 1200 }
            else if (fileCount > 6) { normalQuality = 0.65; normalMaxPx = 950; priorityQuality = 0.85; priorityMaxPx = 1200 }

            setProgress('Optimizing ' + fileCount + ' files for upload...')

            let allText = ''; const imageFiles: any[] = []

            for (const f of pdfFiles) {
                const file = f.fileRef!
                const isPriority = priorityTags.has(f.docType)
                // Revenue Record: read up to 8 pages — the FERFAR / Mutation register commonly
                // runs 5-6 pages and every Nondh entry matters for the Part IV chain. EC and
                // other priority docs: 3 pages. Untagged/auto: normal budget.
                // Revenue detail register (Gam Namuna 6 / Hakkpatrak) can run many pages — each
                // Nondh's date/parties/narrative lives on its own detail page. Allow up to 24
                // pages so a long register's LATER detail pages are not cut off (a Nondh whose
                // detail page falls beyond the budget would otherwise show only its number).
                // Because revenue is scanned in its OWN chunked requests (not sharing the main
                // 4.5MB budget), these pages always reach the deep-scan regardless of other files.
                // The EC is scanned in its own requests too, so it gets all its pages — release deeds sit on
                // the LATER pages of an EC, and cutting it at 3 pages left mortgages looking unreleased.
                const pageBudget = f.docType === 'revenue' ? 24 : f.docType === 'ec' ? 20 : isPriority ? 3 : normalPageBudget
                const quality = isPriority ? priorityQuality : normalQuality
                const maxPx = isPriority ? priorityMaxPx : normalMaxPx

                setProgress('Processing: ' + file.name + ' [' + (f.docType === 'ec' ? 'EC DEEP SCAN' : f.docType === 'revenue' ? 'REVENUE DEEP SCAN' : isPriority ? 'PRIORITY' : 'AUTO') + ']')

                if (file.type === 'application/pdf') {
                    allText += await extractTextFromPDF(file, imageFiles, f.docType, pageBudget, quality, maxPx, runNotes)
                } else if (file.type.startsWith('image/')) {
                    const base64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve((reader.result as string).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file) })
                    imageFiles.push({ base64, mediaType: file.type || 'image/jpeg', name: file.name, docType: f.docType })
                }
            }

            if (imageFiles.length === 0) throw new Error('PDF process nahi hua.')

            // ── DEDICATED SCANS: Revenue Record and EC, each in its OWN requests ──
            // Clients upload everything they have. If the Revenue register or the EC shared one
            // 4.5MB request with 10+ other files their pages were squeezed out, so both are sent
            // separately, in small page-chunks scanned in parallel, and the main request carries
            // only the already-read data.
            const scanDoc = async (mode: 'revenue-scan' | 'ec-scan', pages: any[], extra: any[] = []) => {
                // 5-page chunks overlapping by one page: small enough that a reply is never cut off
                // mid-list, and an entry that straddles a page break sits whole inside one chunk.
                const SIZE = 5, STEP = 4
                const chunks: any[][] = []
                for (let i = 0; i < pages.length; i += STEP) { chunks.push(pages.slice(i, i + SIZE)); if (i + SIZE >= pages.length) break }
                if (extra.length) chunks[0] = [...chunks[0], ...extra]
                const label = mode === 'revenue-scan' ? 'Revenue Record' : 'Encumbrance Certificate'
                const once = (chunk: any[], idx: number) => fetch('/api/analyze', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ mode, continuation: idx > 0, images: chunk.map((img: any) => ({ data: img.base64, mediaType: img.mediaType, name: img.name, docType: img.docType })) })
                }).then(r => r.json()).catch(() => null)
                const parts = await Promise.all(chunks.map(async (chunk, idx) => {
                    const data = (r: any) => r?.revData || r?.ecData || null
                    let res = await once(chunk, idx)
                    if (!res?.success || !data(res)) res = await once(chunk, idx)   // one retry
                    // A chunk that still fails would silently remove 4-5 pages from the report —
                    // stop instead, so a report is never generated from a partly-read document.
                    if (!res?.success) throw new Error(label + ' scan failed' + (res?.error ? ' (' + res.error + ')' : '') + '. No report was generated — please click Generate again.')
                    return data(res)
                }))
                return parts.filter(Boolean)
            }

            const revImages = imageFiles.filter(i => i.docType === 'revenue')
            const ecImages = imageFiles.filter(i => i.docType === 'ec')
            const releaseImages = imageFiles.filter(i => i.docType === 'release')
            let precomputedRevData: any = null, precomputedEcData: any = null

            if (revImages.length > 0 || ecImages.length > 0)
                setProgress('Deep-scanning ' + [revImages.length > 0 && 'Revenue Record (' + revImages.length + ' pages)', ecImages.length > 0 && 'EC (' + ecImages.length + ' pages)'].filter(Boolean).join(' and ') + ' separately...')
            const [revParts, ecParts] = await Promise.all([
                revImages.length > 0 ? scanDoc('revenue-scan', revImages) : Promise.resolve(null),
                // A tagged release deed is read alongside the EC so it can close the matching charge.
                ecImages.length > 0 ? scanDoc('ec-scan', ecImages, releaseImages) : Promise.resolve(null),
            ])
            if (revParts) {
                const pick = (k: string) => { for (const p of revParts) if (p[k]) return p[k]; return '' }
                precomputedRevData = {
                    document_type_found: pick('document_type_found'),
                    village: pick('village'), taluka: pick('taluka'), district: pick('district'),
                    survey_block_no: pick('survey_block_no'), total_area: pick('total_area'),
                    land_use: pick('land_use'), tenure: pick('tenure'),
                    ownership_column: pick('ownership_column'), boja_column: pick('boja_column'),
                    ganot_column: pick('ganot_column'), na_order: pick('na_order'),
                    // The same Nondh read in two chunks is merged field by field — never lost, never doubled.
                    entries: mergeByKey(revParts.flatMap((p: any) => p.mutation_entries || p.entries || []), entryKey),
                }
            }
            if (ecParts) {
                if (ecParts.length === 0) throw new Error('The Encumbrance Certificate could not be read. No report was generated — please click Generate again.')
                precomputedEcData = {
                    is_ec: ecParts.some((p: any) => p.is_ec !== false),
                    metas: ecParts.filter((p: any) => p.ec_app_number).map((p: any) => ({ ec_app_number: p.ec_app_number, ec_date: p.ec_date, ec_from: p.ec_from, ec_to: p.ec_to })),
                    rows: ecParts.flatMap((p: any) => p.rows || []),
                    pre_screen_releases: ecParts.flatMap((p: any) => p.pre_screen_releases || []),
                }
            }
            if (precomputedRevData || precomputedEcData)
                setProgress([precomputedRevData && 'Revenue Record: ' + precomputedRevData.entries.length + ' mutation entries ✓', precomputedEcData && 'EC: ' + precomputedEcData.rows.length + ' rows ✓'].filter(Boolean).join(' · '))

            // The main request carries only the pages that were NOT already read above.
            let mainImages = imageFiles.filter(i => !(i.docType === 'revenue' && precomputedRevData) && !(i.docType === 'ec' && precomputedEcData))
            // Every uploaded file, so the report's document list still includes the EC and the
            // Revenue Record even though their pages are not in the main request.
            const docList = pdfFiles.map(f => ({ name: f.name, docType: f.docType, pages: imageFiles.filter(i => i.name === f.name || i.name.startsWith(f.name + '_p')).length }))

            // ── FINAL SIZE CHECK on the MAIN request images (revenue handled separately above) ──
            let totalRawBytes = mainImages.reduce((sum, img) => sum + (img.base64.length * 0.75), 0)
            let estBase64 = estimateBase64Bytes(totalRawBytes)
            if (estBase64 > TARGET_TOTAL_BYTES * 1.4) {
                // Drop extra pages from non-priority files first (keep page 1 of each)
                const seen = new Set<string>()
                mainImages = mainImages.filter(img => {
                    if (priorityTags.has(img.docType)) return true
                    const baseName = img.name.replace(/_p\d+$/, '')
                    if (seen.has(baseName)) return false
                    seen.add(baseName)
                    return true
                })
                totalRawBytes = mainImages.reduce((sum, img) => sum + (img.base64.length * 0.75), 0)
                estBase64 = estimateBase64Bytes(totalRawBytes)
                setProgress('Large upload — trimmed to ' + mainImages.length + ' pages to fit limit...')
            }

            setProgress('AI analysis: ' + (precomputedRevData ? 'Revenue ✓ + ' : '') + (precomputedEcData ? 'EC ✓ + ' : '') + mainImages.length + ' pages...')

            const res = await fetch('/api/analyze', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    images: mainImages.map((img: any) => ({
                        data: img.base64, mediaType: img.mediaType,
                        name: img.name, docType: img.docType
                    })),
                    revData: precomputedRevData, ecData: precomputedEcData, docList,
                    caseType, appId: 'AUTO-' + Date.now().toString().slice(-6),
                    bankName: bankName.trim(), loanType: loanTypeMap[caseType] || 'LAP',
                    applicantName: applicantName.trim(), coApplicant: coApplicant.trim(),
                    currentOwner: currentOwner.trim(), propertyAddress: propertyAddress.trim(),
                    boundaryEast: boundaryEast.trim(), boundaryWest: boundaryWest.trim(),
                    boundaryNorth: boundaryNorth.trim(), boundarySouth: boundarySouth.trim(),
                    userId: null,
                })
            })

            if (res.status === 413) {
                throw new Error('Files bahut zyada hain ya bade hain. Kam files upload karo (max 8-10 ek baar mein), ya kam pages wale documents use karo.')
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
            clearInterval(iv); setStep(steps.length)
            if (data.success) {
                setTimeout(() => { setReportData({ htmlReport: data.report }); setNotes(runNotes); setGenerating(false); setProgress('') }, 300)
            } else throw new Error(data.error || 'Analysis failed')
        } catch (err: any) {
            clearInterval(iv); setErrorMsg('Error: ' + (err.message || 'Unknown error')); setGenerating(false); setProgress('')
        }
    }

    const handlePrint = () => {
        if (!reportData?.htmlReport) return
        const w = window.open('', '_blank'); if (w) { w.document.write(reportData.htmlReport); w.document.close(); setTimeout(() => w.print(), 800) }
    }
    const handleOpenTab = () => {
        if (!reportData?.htmlReport) return
        const w = window.open('', '_blank'); if (w) { w.document.write(reportData.htmlReport); w.document.close() }
    }

    const inp: React.CSSProperties = { width: '100%', background: 'rgba(10,10,20,0.8)', border: '1px solid rgba(99,102,241,0.25)', borderRadius: '10px', padding: '10px 14px', color: '#e2e8f0', fontSize: '13px', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }
    const lbl: React.CSSProperties = { fontSize: '11px', color: '#475569', fontWeight: '700', letterSpacing: '1px', textTransform: 'uppercase', display: 'block', marginBottom: '6px' }

    return (
        <div style={{ minHeight: '100vh', background: '#020208', fontFamily: 'Inter, system-ui, sans-serif', display: 'flex', position: 'relative', overflow: 'hidden' }}>
            <canvas ref={canvasRef} style={{ position: 'fixed', top: 0, left: 0, zIndex: 0, opacity: 0.4, pointerEvents: 'none' }} />
            <Sidebar />
            <div style={{ flex: 1, marginLeft: '225px', overflow: 'auto', position: 'relative', zIndex: 10 }}>

                <div style={{ padding: '18px 32px', borderBottom: '1px solid rgba(99,102,241,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(2,2,8,0.9)', backdropFilter: 'blur(30px)' }}>
                    <div>
                        <div style={{ fontSize: '22px', fontWeight: '900', color: '#fff' }}>Document <span style={{ color: '#6366f1' }}>Upload & Report</span></div>
                        <div style={{ fontSize: '10px', color: '#334155', marginTop: '3px', letterSpacing: '2px', fontWeight: '600' }}>UPLOAD — AI ANALYSE — LEGAL SCRUTINY REPORT</div>
                    </div>
                    {caseSelected && (
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                            <div onClick={() => { setCaseSelected(false); setCaseType(''); setFiles([]); setReportData(null) }} style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.4)', borderRadius: '100px', padding: '8px 16px', cursor: 'pointer' }}>
                                <span>{selectedCase.icon}</span>
                                <span style={{ fontSize: '11px', color: '#6366f1', fontWeight: '700' }}>{selectedCase.label}</span>
                                <span style={{ fontSize: '10px', color: '#6366f1' }}>✎ Change</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.4)', borderRadius: '100px', padding: '8px 18px' }}>
                                <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#10b981', boxShadow: '0 0 10px #10b981' }}></div>
                                <span style={{ fontSize: '11px', color: '#10b981', fontWeight: '700' }}>AI ENGINE READY</span>
                            </div>
                        </div>
                    )}
                </div>

                <div style={{ padding: '32px' }}>

                    {!caseSelected && !generating && !reportData && (
                        <div style={{ maxWidth: '680px', margin: '0 auto' }}>
                            <div style={{ textAlign: 'center', marginBottom: '40px' }}>
                                <div style={{ fontSize: '13px', color: '#6366f1', letterSpacing: '3px', fontWeight: '700', marginBottom: '12px' }}>STEP 1 OF 2</div>
                                <div style={{ fontSize: '28px', fontWeight: '900', color: '#fff', marginBottom: '10px' }}>Kaunsa Case Hai?</div>
                                <div style={{ fontSize: '13px', color: '#475569' }}>Case type select karo — AI us hisaab se deep legal thinking karega</div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                {CASE_TYPES.map(ct => (
                                    <div key={ct.id} onClick={() => { setCaseType(ct.id); setCaseSelected(true) }}
                                        style={{ display: 'flex', alignItems: 'center', gap: '20px', padding: '20px 24px', borderRadius: '16px', cursor: 'pointer', background: 'rgba(10,10,20,0.8)', border: '1px solid rgba(99,102,241,0.15)', transition: 'all 0.2s' }}
                                        onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.border = `1px solid ${ct.color}`; (e.currentTarget as HTMLDivElement).style.background = 'rgba(99,102,241,0.08)' }}
                                        onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.border = '1px solid rgba(99,102,241,0.15)'; (e.currentTarget as HTMLDivElement).style.background = 'rgba(10,10,20,0.8)' }}
                                    >
                                        <div style={{ width: '52px', height: '52px', borderRadius: '14px', background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '26px', flexShrink: 0 }}>{ct.icon}</div>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontSize: '16px', fontWeight: '800', color: '#fff', marginBottom: '3px' }}>{ct.label}</div>
                                            <div style={{ fontSize: '12px', color: '#475569' }}>{ct.desc}</div>
                                        </div>
                                        <div style={{ fontSize: '18px', color: '#334155' }}>→</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {caseSelected && !generating && !reportData && (
                        <>
                            <div style={{ textAlign: 'center', marginBottom: '28px' }}>
                                <div style={{ fontSize: '13px', color: '#6366f1', letterSpacing: '3px', fontWeight: '700', marginBottom: '8px' }}>STEP 2 OF 2</div>
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.3)', borderRadius: '100px', padding: '8px 20px' }}>
                                    <span style={{ fontSize: '20px' }}>{selectedCase.icon}</span>
                                    <span style={{ fontSize: '14px', fontWeight: '800', color: '#fff' }}>{selectedCase.label}</span>
                                    <span style={{ fontSize: '11px', color: '#6366f1', cursor: 'pointer', marginLeft: '4px' }} onClick={() => { setCaseSelected(false); setCaseType('') }}>← Change</span>
                                </div>
                            </div>

                            {errorMsg && (
                                <div style={{ marginBottom: '20px', padding: '14px 20px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: '12px', color: '#fca5a5', fontSize: '13px', fontWeight: '600', wordBreak: 'break-word', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
                                    <div style={{ marginBottom: '8px' }}>✗ Error occurred — full details below (copy this if asking for help):</div>
                                    <div style={{ fontFamily: 'monospace', fontSize: '11px', fontWeight: '400', color: '#fca5a5', background: 'rgba(0,0,0,0.25)', padding: '10px', borderRadius: '8px', userSelect: 'text' }}>{errorMsg}</div>
                                </div>
                            )}

                            {files.length >= 10 && (
                                <div style={{ marginBottom: '20px', padding: '12px 18px', background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.25)', borderRadius: '10px', color: '#a5b4fc', fontSize: '12px' }}>
                                    ℹ️ {files.length} files uploaded — system automatically EC/Release files ko priority dega aur baki files compress karega taaki upload fail na ho.
                                </div>
                            )}

                            <div style={{ marginBottom: '20px' }}>
                                <div style={{ fontSize: '11px', color: '#334155', letterSpacing: '2px', fontWeight: '700', marginBottom: '12px' }}>SELECT DOCUMENT TYPE (for next upload)</div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                    {DOC_TYPES.map(type => (
                                        <button key={type} onClick={() => setSelectedType(type === selectedType ? '' : type)}
                                            style={{ padding: '7px 14px', borderRadius: '8px', fontSize: '12px', fontWeight: '600', cursor: 'pointer', border: selectedType === type ? '1px solid #6366f1' : '1px solid rgba(99,102,241,0.2)', background: selectedType === type ? 'rgba(99,102,241,0.2)' : 'rgba(2,2,8,0.8)', color: selectedType === type ? '#fff' : '#475569' }}>
                                            {type}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div
                                onDragOver={e => { e.preventDefault(); setDragging(true) }}
                                onDragLeave={() => setDragging(false)}
                                onDrop={e => { e.preventDefault(); setDragging(false); addFiles(Array.from(e.dataTransfer.files)) }}
                                style={{ border: dragging ? '2px solid #6366f1' : '2px dashed rgba(99,102,241,0.3)', borderRadius: '20px', padding: '50px 40px', textAlign: 'center', background: dragging ? 'rgba(99,102,241,0.08)' : 'rgba(2,2,8,0.6)', marginBottom: '20px', position: 'relative', cursor: 'pointer' }}
                                onClick={() => inputRef.current?.click()}
                            >
                                <div style={{ position: 'absolute', top: '12px', left: '12px', width: '20px', height: '20px', borderTop: '2px solid rgba(99,102,241,0.6)', borderLeft: '2px solid rgba(99,102,241,0.6)' }} />
                                <div style={{ position: 'absolute', top: '12px', right: '12px', width: '20px', height: '20px', borderTop: '2px solid rgba(99,102,241,0.6)', borderRight: '2px solid rgba(99,102,241,0.6)' }} />
                                <div style={{ position: 'absolute', bottom: '12px', left: '12px', width: '20px', height: '20px', borderBottom: '2px solid rgba(99,102,241,0.6)', borderLeft: '2px solid rgba(99,102,241,0.6)' }} />
                                <div style={{ position: 'absolute', bottom: '12px', right: '12px', width: '20px', height: '20px', borderBottom: '2px solid rgba(99,102,241,0.6)', borderRight: '2px solid rgba(99,102,241,0.6)' }} />
                                <div style={{ fontSize: '40px', marginBottom: '12px' }}>📄</div>
                                <div style={{ fontSize: '16px', fontWeight: '800', color: '#fff', marginBottom: '8px' }}>Drop property documents here</div>
                                <div style={{ fontSize: '12px', color: '#334155', marginBottom: '20px' }}>PDF · Sale Deed, EC, 7/12, NA Order — multiple files allowed</div>
                                <button onClick={e => { e.stopPropagation(); inputRef.current?.click() }} style={{ background: 'linear-gradient(135deg,#6366f1,#3b82f6)', color: '#fff', border: 'none', borderRadius: '10px', padding: '10px 28px', fontSize: '13px', fontWeight: '800', cursor: 'pointer' }}>
                                    + SELECT FILES
                                </button>
                                <input ref={inputRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={e => e.target.files && addFiles(Array.from(e.target.files))} style={{ display: 'none' }} />
                            </div>

                            {files.length > 0 && (
                                <div style={{ background: 'rgba(2,2,8,0.9)', border: '1px solid rgba(99,102,241,0.25)', borderRadius: '20px', padding: '24px', marginBottom: '24px' }}>
                                    <div style={{ fontSize: '13px', fontWeight: '800', color: '#fff', marginBottom: '6px' }}>
                                        ▣ DOCUMENTS — <span style={{ color: '#6366f1' }}>{files.length} files</span>
                                        <span style={{ fontSize: '11px', color: '#475569', marginLeft: '12px', fontWeight: '400' }}>(Tagged Revenue is deep-scanned separately — upload as many docs as you need)</span>
                                    </div>
                                    <div style={{ fontSize: '11px', color: '#a16207', marginBottom: '16px', padding: '8px 12px', background: 'rgba(161,98,7,0.08)', borderRadius: '8px', border: '1px solid rgba(161,98,7,0.25)' }}>
                                        💡 <strong>Zaroori:</strong> EC file pe <strong>"📋 EC"</strong> aur har 7/12 / FERFAR / Nondh / nakal / mutation page pe <strong>"📜 Revenue 7/12"</strong> tag karo. <strong style={{ color: '#d97706' }}>Har Nondh ki detail (date, naam, sauda) us Nondh ke apne detail-page (Hakkpatrak / Gam Namuna 6 nakal) par hoti hai — jitne zyada Nondh ke detail-pages upload karoge, utni zyada entries ki full detail aayegi</strong>. Jis Nondh ka sirf number list me hai par detail-page nahi diya, uski sirf number aayega. <strong style={{ color: '#16a34a' }}>Jitni bhi files daalo chalega</strong> — Revenue Record apne alag deep-scan me padha jaata hai (24 pages tak, full quality).
                                    </div>

                                    {files.map((f, i) => (
                                        <div key={i} style={{ padding: '14px 16px', borderRadius: '12px', background: 'rgba(99,102,241,0.04)', border: `1px solid ${f.docType === 'ec' ? 'rgba(99,102,241,0.5)' : f.docType === 'revenue' ? 'rgba(161,98,7,0.5)' : 'rgba(99,102,241,0.1)'}`, marginBottom: '10px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
                                                <div style={{ fontSize: '20px' }}>📄</div>
                                                <div style={{ flex: 1 }}>
                                                    <div style={{ fontSize: '13px', fontWeight: '600', color: '#e2e8f0' }}>{f.name}</div>
                                                    <div style={{ fontSize: '11px', color: '#334155' }}>{f.size} · {f.type}</div>
                                                </div>
                                                <div onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))} style={{ fontSize: '16px', color: '#ef4444', cursor: 'pointer', padding: '4px 8px', borderRadius: '6px' }}>✕</div>
                                            </div>

                                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                                {FILE_TAGS.map(tag => (
                                                    <button key={tag.id} onClick={() => updateFileTag(i, tag.id)}
                                                        style={{
                                                            padding: '4px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: '700', cursor: 'pointer',
                                                            border: f.docType === tag.id ? `2px solid ${tag.color}` : '1px solid rgba(255,255,255,0.1)',
                                                            background: f.docType === tag.id ? tag.color + '22' : 'rgba(2,2,8,0.6)',
                                                            color: f.docType === tag.id ? tag.color : '#475569',
                                                            transition: 'all 0.15s'
                                                        }}>
                                                        {f.docType === tag.id && '✓ '}{tag.label}
                                                    </button>
                                                ))}
                                            </div>

                                            {f.docType === 'ec' && (
                                                <div style={{ marginTop: '8px', fontSize: '11px', color: '#6366f1', fontWeight: '600' }}>
                                                    🔍 EC Deep Scan ON — App No, Date, Period, Mortgage, Release sab detect hoga (priority quality)
                                                </div>
                                            )}

                                            {f.docType === 'revenue' && (
                                                <div style={{ marginTop: '8px', fontSize: '11px', color: '#a16207', fontWeight: '600' }}>
                                                    📜 Revenue Deep Scan ON — apne alag dedicated scan me (24 pages tak, full OCR quality). Jis Nondh ka detail-page is file me hoga uski poori detail aayegi; jiska sirf number list me hai uska number.
                                                </div>
                                            )}

                                        </div>
                                    ))}
                                </div>
                            )}

                            <div style={{ background: 'rgba(2,2,8,0.9)', border: '1px solid rgba(99,102,241,0.25)', borderRadius: '20px', padding: '28px', marginBottom: '24px' }}>
                                <div style={{ fontSize: '13px', fontWeight: '800', color: '#fff', marginBottom: '20px', letterSpacing: '1px' }}>
                                    📋 CASE DETAILS SHEET
                                    <span style={{ fontSize: '11px', color: '#475569', fontWeight: '400', marginLeft: '10px' }}>Yeh sab report mein print hoga — sahi bharo</span>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                                    <div><label style={lbl}>Bank Name *</label><input value={bankName} onChange={e => setBankName(e.target.value)} placeholder="e.g. Axis Bank Ltd." style={inp} /></div>
                                    <div><label style={lbl}>Applicant Name *</label><input value={applicantName} onChange={e => setApplicantName(e.target.value)} placeholder="Full name as in documents" style={inp} /></div>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                                    <div><label style={lbl}>Co-Applicant (if any)</label><input value={coApplicant} onChange={e => setCoApplicant(e.target.value)} placeholder="Optional" style={inp} /></div>
                                    <div><label style={lbl}>Current Owner / Mortgagor *</label><input value={currentOwner} onChange={e => setCurrentOwner(e.target.value)} placeholder="Owner name as in documents" style={inp} /></div>
                                </div>
                                <div style={{ marginBottom: '16px' }}>
                                    <label style={lbl}>Property Address / Description</label>
                                    <textarea value={propertyAddress} onChange={e => setPropertyAddress(e.target.value)} placeholder="e.g. Flat No. 404, Radhe Infinity, Kudasan, Gandhinagar" rows={2} style={{ ...inp, resize: 'vertical' }} />
                                </div>
                                <div>
                                    <label style={{ ...lbl, marginBottom: '10px' }}>Property Boundaries (4 Dishayen) — Optional</label>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                        {[
                                            { label: '↑ East (Purva)', val: boundaryEast, set: setBoundaryEast },
                                            { label: '↑ West (Pashchim)', val: boundaryWest, set: setBoundaryWest },
                                            { label: '↑ North (Uttar)', val: boundaryNorth, set: setBoundaryNorth },
                                            { label: '↓ South (Dakshin)', val: boundarySouth, set: setBoundarySouth },
                                        ].map(b => (
                                            <div key={b.label}>
                                                <label style={{ fontSize: '11px', color: '#475569', display: 'block', marginBottom: '4px' }}>{b.label}</label>
                                                <input value={b.val} onChange={e => b.set(e.target.value)} placeholder="As per documents" style={inp} />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {files.length > 0 && (
                                <button onClick={handleGenerate} style={{ width: '100%', background: 'linear-gradient(135deg,#f59e0b,#d97706)', color: '#000', border: 'none', borderRadius: '12px', padding: '18px', fontSize: '15px', fontWeight: '900', cursor: 'pointer', letterSpacing: '0.5px' }}>
                                    📋 GENERATE REPORT — {selectedCase.icon} {selectedCase.label}
                                </button>
                            )}
                        </>
                    )}

                    {generating && (
                        <div style={{ background: 'rgba(2,2,8,0.9)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: '20px', padding: '48px 32px', textAlign: 'center' }}>
                            <div style={{ fontSize: '16px', fontWeight: '700', color: '#f59e0b', marginBottom: '8px', letterSpacing: '2px' }}>⚡ GENERATING LEGAL SCRUTINY REPORT...</div>
                            <div style={{ fontSize: '12px', color: '#475569', marginBottom: '8px' }}>{selectedCase.icon} {selectedCase.label} — Deep legal analysis in progress</div>
                            {progress && <div style={{ fontSize: '12px', color: '#6366f1', marginBottom: '24px', fontWeight: '600' }}>{progress}</div>}
                            <div style={{ maxWidth: '500px', margin: '0 auto' }}>
                                {steps.map((s, i) => (
                                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px', marginBottom: '10px', background: i < step ? 'rgba(245,158,11,0.08)' : 'rgba(10,10,20,0.5)', border: `1px solid ${i < step ? 'rgba(245,158,11,0.4)' : 'rgba(255,255,255,0.04)'}`, borderRadius: '12px', transition: 'all 0.3s' }}>
                                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: i < step ? '#f59e0b' : 'rgba(245,158,11,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', color: i < step ? '#000' : '#6b7280', fontWeight: '900', flexShrink: 0 }}>
                                            {i < step ? '✓' : s.step}
                                        </div>
                                        <div style={{ textAlign: 'left' }}>
                                            <div style={{ fontSize: '13px', fontWeight: '700', color: i < step ? '#f59e0b' : '#4b5563' }}>{s.title}</div>
                                            <div style={{ fontSize: '11px', color: '#334155' }}>{s.desc}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <div style={{ marginTop: '24px', fontSize: '11px', color: '#334155' }}>This may take 3-5 minutes — deep legal analysis in progress...</div>
                        </div>
                    )}

                    {reportData && !generating && (
                        <div>
                            <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                                <button onClick={() => { setReportData(null); setFiles([]); setCaseSelected(false); setCaseType('') }} style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: '10px', padding: '10px 20px', color: '#f59e0b', fontSize: '13px', cursor: 'pointer', fontWeight: '700' }}>← NEW REPORT</button>
                                <button onClick={handleOpenTab} style={{ background: 'rgba(99,102,241,0.15)', border: '1px solid rgba(99,102,241,0.4)', borderRadius: '10px', padding: '10px 20px', fontSize: '13px', fontWeight: '800', cursor: 'pointer', color: '#6366f1' }}>🔗 OPEN IN NEW TAB</button>
                                <button onClick={handlePrint} style={{ background: 'linear-gradient(135deg,#10b981,#059669)', color: '#fff', border: 'none', borderRadius: '10px', padding: '10px 24px', fontSize: '13px', fontWeight: '800', cursor: 'pointer' }}>↓ DOWNLOAD PDF</button>
                            </div>
                            {notes.length > 0 && (
                                <div style={{ marginBottom: '16px', padding: '12px 18px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.4)', borderRadius: '10px', color: '#fcd34d', fontSize: '12px' }}>
                                    <strong>Please note — this report does not cover everything you uploaded:</strong>
                                    <ul style={{ margin: '6px 0 0 18px' }}>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                                </div>
                            )}
                            <div style={{ background: '#fff', borderRadius: '16px', overflow: 'hidden', border: '1px solid rgba(99,102,241,0.3)', boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
                                <iframe sandbox="allow-same-origin" srcDoc={reportData.htmlReport} style={{ width: '100%', height: '950px', border: 'none', display: 'block' }} title="Legal Scrutiny Report" />
                            </div>
                        </div>
                    )}

                </div>
            </div>
        </div>
    )
}