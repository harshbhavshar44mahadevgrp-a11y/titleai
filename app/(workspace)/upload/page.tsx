"use client"
import { useState, useRef, useEffect } from 'react'
import { Building2, Building, KeyRound, ShieldCheck, ScrollText, PenLine, LockOpen, Gavel, BadgeCheck, Files, Info, ArrowLeftRight, Handshake, Landmark, Upload, FileText, X, Check, ArrowUpRight, Loader2, RefreshCw, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import AppShell from '@/components/AppShell'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { fmtBytes } from '@/lib/documents'
import { type DocFile, reusable } from '@/lib/generation'
import { generations, useGenerations, runningCount, MAX_RUNNING } from '@/lib/generations'
import { DOC_KINDS, kindOf } from '@/lib/docKinds'
import { type BankType, type FormatId, FORMATS, LETTERHEADS, isBankType, isFormatId } from '@/lib/reportFormat'

const CASE_TYPES: { id: string; label: string; desc: string; category: string; checks: string[]; icon: LucideIcon }[] = [
    { id: 'builder_purchase', label: 'Builder purchase', desc: 'A new flat or plot bought from a developer', category: 'New project', icon: Building2,
        checks: ['Builder’s title to the land', 'Development permission and RERA', 'Release of the unit from the project loan'] },
    { id: 'resale', label: 'Resale', desc: 'A property bought from its present owner', category: 'Secondary sale', icon: KeyRound,
        checks: ['Seller’s acquisition deed', 'Unbroken chain to the seller', 'Discharge of earlier mortgages'] },
    { id: 'bt', label: 'Balance transfer', desc: 'A loan moved from another lender', category: 'Loan takeover', icon: ArrowLeftRight,
        checks: ['Existing lender’s charge', 'Original deeds it holds', 'Release on takeover'] },
    { id: 'seller_bt', label: 'Seller balance transfer', desc: "The seller's loan is cleared out of the sale", category: 'Seller’s loan', icon: Handshake,
        checks: ['Seller’s loan cleared from the sale consideration', 'Release as a pre-disbursement condition'] },
    { id: 'lap', label: 'Loan against property', desc: 'A mortgage by the existing owner', category: 'Mortgage loan', icon: Landmark,
        checks: ['Owner’s title and possession', 'Subsisting charges', 'Enforceability of the security'] },
]

// The icon of each document type (lib/docKinds.ts), used on the type tiles and the file register.
const KIND_ICON: Record<string, LucideIcon> = {
    ec: ShieldCheck, revenue: ScrollText, sale_deed: FileText, agreement: Handshake, draft_deed: PenLine,
    release: LockOpen, order: Gavel, permission: Building, rera: BadgeCheck, other: Files,
}

export default function UploadPage() {
    const [dragging, setDragging] = useState(false)
    const [kind, setKind] = useState('')   // the document type chosen for the next files
    const [editId, setEditId] = useState<string | null>(null)   // set when an existing report is being revised
    const replaceRef = useRef<HTMLInputElement>(null)
    const replaceIdx = useRef(-1)
    const [files, setFiles] = useState<DocFile[]>([])
    const [caseType, setCaseType] = useState('')
    const [caseSelected, setCaseSelected] = useState(false)
    const [errorMsg, setErrorMsg] = useState('')
    // The signed-in account and its plan. Informational only — the server enforces the quota.
    const [account, setAccount] = useState<{ email?: string; is_admin?: boolean; reports_used?: number; can_start?: boolean; remaining?: number; suspended?: boolean; error?: string } | null>(null)
    const [needsPlan, setNeedsPlan] = useState(false)
    const jobs = useGenerations()
    const generatingNow = runningCount(jobs)
    const router = useRouter()
    const loadAccount = () => fetch('/api/account').then(async r => {
        if (r.status === 401) { router.replace('/login?next=/upload'); return }
        const a = await r.json().catch(() => null)
        setAccount(a)
        setNeedsPlan(!!a && a.can_start === false && !a.is_admin)
    }).catch(() => setAccount({ error: 'Could not check your account.' }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => { loadAccount() }, [])

    const [bankType, setBankType] = useState<BankType | ''>('')   // decides the letterhead
    const [format, setFormat] = useState<FormatId | ''>('')       // decides the sections of the report
    const [bankName, setBankName] = useState('')
    const [branch, setBranch] = useState('')
    const [appId, setAppId] = useState('')
    const [refNo, setRefNo] = useState('')
    const [barCode, setBarCode] = useState('')
    const [applicantName, setApplicantName] = useState('')
    const [coApplicant, setCoApplicant] = useState('')
    const [currentOwner, setCurrentOwner] = useState('')
    const [propertyAddress, setPropertyAddress] = useState('')
    const [boundaryEast, setBoundaryEast] = useState('')
    const [boundaryWest, setBoundaryWest] = useState('')
    const [boundaryNorth, setBoundaryNorth] = useState('')
    const [boundarySouth, setBoundarySouth] = useState('')

    // /upload?case=<id> opens an existing report for revision: its details and its documents (with
    // what was already read from each) are loaded, so only what changes is read again.
    useEffect(() => {
        const id = new URLSearchParams(window.location.search).get('case')
        if (!id) return
        ;(async () => {
            const { data: r } = await supabase.from('reports').select('id, case_type, form').eq('id', id).maybeSingle()
            if (!r) { setErrorMsg('That report was not found in your account.'); return }
            const { data: docs } = await supabase.from('report_documents').select('name, kind, reader, pages, size_bytes, sha256, storage_path, facts').eq('report_id', id).order('created_at')
            const f = (r.form || {}) as Record<string, string>
            setEditId(id); setCaseType(r.case_type || 'lap'); setCaseSelected(true)
            setBankType(isBankType(f.bankType) ? f.bankType : ''); setFormat(isFormatId(f.format) ? f.format : ''); setBranch(f.branch || ''); setAppId(f.appId || ''); setRefNo(f.refNo || ''); setBarCode(f.barCode || '')
            setBankName(f.bankName || ''); setApplicantName(f.applicantName || ''); setCoApplicant(f.coApplicant || '')
            setCurrentOwner(f.currentOwner || ''); setPropertyAddress(f.propertyAddress || '')
            setBoundaryEast(f.boundaryEast || ''); setBoundaryWest(f.boundaryWest || ''); setBoundaryNorth(f.boundaryNorth || ''); setBoundarySouth(f.boundarySouth || '')
            setFiles((docs || []).map(d => ({
                name: d.name, size: fmtBytes(d.size_bytes || 0), type: kindOf(d.kind).label, kind: d.kind, docType: kindOf(d.kind).reader,
                pages: d.pages || undefined, sizeBytes: d.size_bytes || undefined, sha256: d.sha256, path: d.storage_path,
                facts: d.facts || undefined, cachedReader: d.reader,
            })))
        })()
    }, [])

    const inputRef = useRef<HTMLInputElement>(null)

    const selectedCase = CASE_TYPES.find(c => c.id === caseType) || CASE_TYPES[0]

    const activeKind = kind ? kindOf(kind) : null

    // Files are added under the type chosen first. With no type chosen nothing is added.
    const addFiles = (newFiles: File[]) => {
        if (!kind) { setErrorMsg('Choose a document type first, then add its files.'); return }
        const k = kindOf(kind)
        setFiles(prev => {
            const existing = new Set(prev.map(f => f.name + f.size))
            const fmt = (n: number) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'
            const toAdd = newFiles.map(f => ({ name: f.name, size: fmt(f.size), type: k.label, kind: k.id, docType: k.reader, fileRef: f }))
                .filter(f => !existing.has(f.name + f.size))
            return [...prev, ...toAdd]
        })
        setErrorMsg('')
    }

    // Replace one document: the new file takes the old one's place and type, and will be read afresh.
    const replaceFile = (idx: number, file: File) =>
        setFiles(prev => prev.map((f, i) => i === idx
            ? { name: file.name, size: fmtBytes(file.size), type: f.type, kind: f.kind, docType: f.docType, fileRef: file }
            : f))

    const updateFileKind = (idx: number, id: string) =>
        setFiles(prev => prev.map((f, i) => i === idx ? { ...f, kind: id, type: kindOf(id).label, docType: kindOf(id).reader } : f))

    // Generate = add this report to the queue. It starts at once if fewer than MAX_RUNNING are being
    // generated, and the form is free again for the next report straight away.
    const handleGenerate = () => {
        if (files.length === 0) { setErrorMsg('Add at least one document first.'); return }
        if (!applicantName.trim()) { setErrorMsg('Enter the applicant name.'); return }
        if (!format) { setErrorMsg('Choose the report format: Axis Bank or Jio Credit.'); return }
        if (!bankType) { setErrorMsg('Choose the type of bank: private or national. It decides the letterhead.'); return }
        if (!bankName.trim()) { setErrorMsg('Enter the bank name.'); return }
        if (!currentOwner.trim()) { setErrorMsg('Enter the current owner or mortgagor.'); return }

        const missing = [!files.some(f => f.docType === 'ec') && 'Encumbrance Certificate (EC)', !files.some(f => f.docType === 'revenue') && 'Revenue record'].filter(Boolean)
        if (missing.length > 0 && !window.confirm('No file was added under ' + missing.join(' or ') + '.\n\nThe Encumbrance Certificate is read ONLY from files added under that type — without one the report will say the EC was not provided. The title chain is built from files added under Revenue record; revenue pages inside other files are still looked for, but adding them under the right type is more reliable.\n\nPress Cancel to go back, or OK to generate anyway.')) return

        generations.enqueue({
            caseType, editId, files,
            form: {
                bankType, format, branch: branch.trim(), appId: appId.trim(), refNo: refNo.trim(), barCode: barCode.trim(),
                bankName: bankName.trim(), applicantName: applicantName.trim(), coApplicant: coApplicant.trim(),
                currentOwner: currentOwner.trim(), propertyAddress: propertyAddress.trim(),
                boundaryEast: boundaryEast.trim(), boundaryWest: boundaryWest.trim(),
                boundaryNorth: boundaryNorth.trim(), boundarySouth: boundarySouth.trim(),
            },
        }, applicantName.trim(), selectedCase.label)

        // A revision has nothing more to add: go and watch it. A new report clears the form so the
        // next one can be started while this one is generated.
        if (editId) { router.push('/generations'); return }
        setFiles([]); setKind(''); setCaseSelected(false); setCaseType(''); setErrorMsg('')
        setBankType(''); setFormat(''); setBranch(''); setAppId(''); setRefNo(''); setBarCode('')
        setBankName(''); setApplicantName(''); setCoApplicant(''); setCurrentOwner(''); setPropertyAddress('')
        setBoundaryEast(''); setBoundaryWest(''); setBoundaryNorth(''); setBoundarySouth('')
        window.scrollTo({ top: 0 })
    }

    const hasEC = files.some(f => f.docType === 'ec')
    const hasRevenue = files.some(f => f.docType === 'revenue')
    // Choosing a format also fills in that bank's name, unless another name was typed.
    const chooseFormat = (id: FormatId) => {
        setFormat(id); setErrorMsg('')
        setBankName(n => !n.trim() || Object.values(FORMATS).some(f => f.bank === n) ? FORMATS[id].bank : n)
    }
    const detailsDone = !!(format && bankType && bankName.trim() && applicantName.trim() && currentOwner.trim())
    const CaseIcon = selectedCase.icon

    // Shown on both steps while anything is generating: the form is free for another report.
    const queueBanner = generatingNow > 0 && (
        <Link href="/generations" className="note note-ok mb-6 flex items-center gap-3 transition-colors duration-150 hover:border-seal">
            <Loader2 size={16} strokeWidth={1.75} className="spin flex-none" />
            <span className="flex-1">{generatingNow === 1 ? '1 report is being generated.' : generatingNow + ' reports are in the queue.'} You can start another one now{generatingNow >= MAX_RUNNING ? '; it will wait its turn' : ''}.</span>
            <span className="flex-none font-medium underline underline-offset-4">View progress</span>
        </Link>
    )

    // ── step 1: which kind of case ──
    if (!caseSelected) return (
        <AppShell title="New report" subtitle="Choose the kind of case. The report applies the checks that case type requires.">
            {queueBanner}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {CASE_TYPES.map((ct, i) => {
                    const Icon = ct.icon
                    return (
                        <button key={ct.id} onClick={() => { setCaseType(ct.id); setCaseSelected(true) }}
                            style={{ animationDelay: i * 60 + 'ms' }}
                            className="rise group relative isolate flex flex-col overflow-hidden rounded-2xl border border-line bg-card text-left shadow-luxury cursor-pointer transition-[transform,box-shadow] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-1 hover:shadow-luxury-hover focus-visible:outline-offset-2">
                            {/* the dark panel that rises on hover */}
                            <span aria-hidden className="absolute inset-0 -z-10 translate-y-[101%] bg-luxury-espresso-dark transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-y-0 group-focus-visible:translate-y-0" />

                            {/* the paper: ruled lines, a seal with the case's mark, the case number */}
                            <span className="relative block h-40 overflow-hidden border-b border-line bg-[#FFFDF8] bg-[repeating-linear-gradient(transparent_0_19px,rgba(140,115,82,0.09)_19px_20px)] transition-colors duration-500 group-hover:border-white/10 group-hover:bg-[#2e251a] group-hover:bg-[repeating-linear-gradient(transparent_0_19px,rgba(201,169,110,0.08)_19px_20px)]">
                                <span className="absolute left-6 top-5 font-mono text-[10px] tracking-[0.3em] text-seal-deep transition-colors duration-500 group-hover:text-luxury-gold-bright">CASE {String(i + 1).padStart(2, '0')}</span>
                                <span className="absolute right-6 top-4 font-serif text-5xl font-semibold leading-none text-seal/25 transition-colors duration-500 group-hover:text-luxury-gold-bright/30">{['I', 'II', 'III', 'IV', 'V'][i]}</span>
                                <span className="absolute left-6 bottom-5 flex items-center gap-3">
                                    <span className="relative grid h-[72px] w-[72px] place-items-center rounded-full border-2 border-seal/40 transition-colors duration-500 group-hover:border-luxury-gold-bright/60">
                                        <span className="absolute inset-[5px] rounded-full border border-dashed border-seal/40 transition-transform duration-[1200ms] ease-out group-hover:rotate-90 group-hover:border-luxury-gold-bright/50" />
                                        <Icon size={26} strokeWidth={1.4} className="text-seal transition-colors duration-500 group-hover:text-luxury-gold-bright" />
                                    </span>
                                    <span className="-rotate-3 rounded-[4px] border-[3px] border-double border-seal/60 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-seal transition-colors duration-500 group-hover:border-luxury-gold-bright/70 group-hover:text-luxury-gold-bright">{ct.category}</span>
                                </span>
                            </span>

                            <span className="flex flex-1 flex-col p-6">
                                <span className="font-serif text-[28px] font-semibold leading-tight text-ink transition-colors duration-500 group-hover:text-luxury-bg">{ct.label}</span>
                                <span className="mt-1.5 text-[14px] leading-[22px] text-ink-2 transition-colors duration-500 group-hover:text-luxury-beige/80">{ct.desc}</span>
                                <span className="mt-5 flex flex-col gap-2 border-t border-line pt-4 transition-colors duration-500 group-hover:border-white/10">
                                    {ct.checks.map(c => (
                                        <span key={c} className="flex items-start gap-2.5 text-[13px] leading-5 text-ink transition-colors duration-500 group-hover:text-luxury-beige">
                                            <Check size={14} strokeWidth={2.5} className="mt-[3px] flex-none text-seal transition-colors duration-500 group-hover:text-luxury-gold-bright" />{c}
                                        </span>
                                    ))}
                                </span>
                                <span className="mt-auto flex items-center justify-between pt-6">
                                    <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-seal-deep transition-colors duration-500 group-hover:text-luxury-gold-bright">Start this report</span>
                                    <span className="grid h-10 w-10 place-items-center rounded-full border border-line text-ink transition-all duration-500 group-hover:rotate-45 group-hover:border-luxury-gold-bright group-hover:bg-luxury-gold-bright group-hover:text-luxury-espresso-dark">
                                        <ArrowUpRight size={16} strokeWidth={1.75} />
                                    </span>
                                </span>
                            </span>
                        </button>
                    )
                })}

            </div>
            <p className="mt-8 max-w-[880px] text-[13px] leading-5 text-ink-3">
                Every report follows the format of the bank you choose: the flow of title from the revenue record, the bank’s questions answered from the documents, the final certificate and the documents required. It is a draft for the advocate to review and sign.
            </p>
        </AppShell>
    )

    // ── step 2: documents and case details ──
    // Laid out like the landing page's form sections: the case, the steps and the button on the left
    // (they stay in view), one white sheet with the documents and the details on the right.
    const caseNo = CASE_TYPES.findIndex(c => c.id === selectedCase.id) + 1
    const STEPS = [
        { n: '01', id: 'docs', title: 'Documents', done: files.length > 0, note: files.length > 0 ? files.length + (files.length === 1 ? ' file' : ' files') + (hasEC ? ' · EC added' : ' · no EC yet') : 'Nothing added yet' },
        { n: '02', id: 'details', title: 'Case details', done: detailsDone, note: detailsDone ? 'Bank, applicant and owner given' : 'Bank, applicant and owner needed' },
    ]
    return (
        <AppShell title={editId ? 'Revise report' : 'New report'} subtitle={editId
            ? 'Replace, remove or add documents, or correct the case details. Only what changed is read again. Revising a report is free.'
            : "Choose each document's type, add its files, and fill in the case details. Every page of every file is read."}>
            {queueBanner}

            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-14 items-start">
                {/* ── left: the case, the steps, the button ── */}
                <aside className="rise lg:col-span-4 lg:sticky lg:top-8">
                    <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-seal-deep">
                        <span className="h-px w-8 bg-seal" />Case {String(caseNo).padStart(2, '0')} · {selectedCase.category}
                    </div>
                    <div className="mt-4 flex items-center gap-4">
                        <span className="relative grid h-14 w-14 flex-none place-items-center rounded-full border-2 border-seal/40">
                            <span className="absolute inset-[4px] rounded-full border border-dashed border-seal/40" />
                            <CaseIcon size={22} strokeWidth={1.4} className="text-seal" />
                        </span>
                        <h2 className="font-serif text-[40px] font-semibold leading-none text-ink">{selectedCase.label}</h2>
                    </div>
                    <p className="mt-4 text-[14px] leading-[22px] text-ink-2">{selectedCase.checks.join(' · ')}</p>
                    <button className="mt-3 font-mono text-[11px] uppercase tracking-[0.18em] text-seal-deep underline decoration-seal/40 underline-offset-4 transition-colors hover:text-ink cursor-pointer"
                        onClick={() => { setCaseSelected(false); setCaseType('') }}>Change case type</button>

                    {/* the steps, with the gold marker on the one still to do */}
                    <ol className="mt-9 border-l border-line">
                        {STEPS.map(st => {
                            const current = STEPS.find(x => !x.done)?.id === st.id
                            return (
                                <li key={st.id} className="relative">
                                    {current && <span className="absolute -left-px top-0 bottom-0 w-[2px] bg-luxury-espresso" />}
                                    <a href={'#' + st.id} className="flex items-start gap-4 py-3 pl-5">
                                        <span className="reg pt-1.5 text-[12px] text-seal-deep">{st.n}</span>
                                        <span className="min-w-0 flex-1">
                                            <span className={`block font-serif text-[24px] font-semibold leading-7 ${current || st.done ? 'text-ink' : 'text-ink-3'}`}>{st.title}</span>
                                            <span className="mt-0.5 block text-[12px] leading-4 text-ink-3">{st.note}</span>
                                        </span>
                                        {st.done && <span className="mt-1.5 grid h-5 w-5 flex-none place-items-center rounded-full bg-ok text-white"><Check size={11} strokeWidth={3} /></span>}
                                    </a>
                                </li>
                            )
                        })}
                    </ol>

                    <ul className="mt-8 flex flex-col gap-3 border-t border-line pt-6 text-[14px] leading-5">
                        <CheckRow ok={hasEC} warn label={hasEC ? 'Encumbrance Certificate added' : 'No EC added'} hint={hasEC ? undefined : 'The report will say the EC was not provided.'} />
                        <CheckRow ok={hasRevenue} warn label={hasRevenue ? 'Revenue record added' : 'No revenue record added'} hint={hasRevenue ? undefined : 'Revenue pages inside other files are still looked for.'} />
                    </ul>

                    <div className="mt-7">
                        {needsPlan && !editId ? (
                            <>
                                <div className="font-serif text-[22px] font-semibold leading-7 text-ink">{account?.suspended ? 'Your account is paused' : 'No reports left'}</div>
                                <p className="mt-1 text-[13px] leading-5 text-ink-2">{account?.suspended ? 'Please contact us to resume generating reports.' : 'Contact us to add a prepaid pack of reports to your account.'}</p>
                                <button className="btn btn-primary btn-lg mt-4 w-full" onClick={() => router.push('/plans')}>View plans <ArrowUpRight size={16} strokeWidth={1.75} /></button>
                            </>
                        ) : (
                            <>
                                <button className="btn btn-primary btn-lg group w-full" onClick={handleGenerate} disabled={files.length === 0}>
                                    {editId ? 'Re-generate report' : 'Generate report'}
                                    <ArrowUpRight size={16} strokeWidth={1.75} className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                                </button>
                                {generatingNow >= MAX_RUNNING && <p className="mt-2 text-[12px] leading-4 text-ink-3">{MAX_RUNNING} reports are generating. This one will wait in the queue.</p>}
                            </>
                        )}
                        {account && !account.error && (
                            <div className="mt-4 flex items-center justify-between gap-3 text-[12px] leading-4 text-ink-3">
                                <span className="truncate" title={account.email}>{account.email}</span>
                                <span className={`tag flex-none ${account.is_admin ? 'tag-ok' : needsPlan ? 'tag-stop' : ''}`}>
                                    {account.is_admin ? 'Admin · unlimited' : editId ? 'Revision · free' : needsPlan ? 'No reports left' : (account.remaining ?? 0) + ((account.remaining ?? 0) === 1 ? ' report left' : ' reports left')}
                                </span>
                            </div>
                        )}
                        {account?.error && <div className="mt-4 text-[13px] leading-5 text-stop">{account.error}</div>}
                    </div>
                </aside>

                {/* ── right: one sheet, documents then details ── */}
                <div className="@container rise-2 min-w-0 lg:col-span-8 rounded-2xl border border-line bg-card p-6 shadow-luxury md:p-10">
                    {errorMsg && (
                        <div className="note note-stop mb-8">
                            <div className="font-medium">The report could not be generated</div>
                            <div className="mt-1 break-words reg text-[13px] leading-5">{errorMsg}</div>
                        </div>
                    )}

                    {/* 01 documents: choose the type first, then add the files of that type */}
                    <section id="docs" className="scroll-mt-8">
                        <SectionHead n="01" eyebrow="Documents" title={<>Add the papers, <em className="font-medium text-seal">one type at a time</em></>} />

                        <StepLabel n={1}>Choose the document type</StepLabel>
                        <div className="mt-3 grid grid-cols-1 border-t border-line @lg:grid-cols-2 @lg:gap-x-8" role="radiogroup" aria-label="Document type">
                            {DOC_KINDS.map(k => {
                                const n = files.filter(f => f.kind === k.id).length
                                const on = kind === k.id
                                const KIcon = KIND_ICON[k.id] || FileText
                                return (
                                    <button key={k.id} type="button" role="radio" aria-checked={on} onClick={() => { setKind(k.id); setErrorMsg('') }}
                                        className={`group -mx-3 flex h-12 cursor-pointer items-center gap-3 rounded-lg border-b border-line px-3 text-left text-[14px] transition-colors duration-200 ${on
                                            ? 'border-transparent bg-luxury-espresso-dark text-luxury-bg'
                                            : 'text-ink hover:bg-paper'}`}>
                                        <KIcon size={17} strokeWidth={1.5} className={`flex-none ${on ? 'text-luxury-gold-bright' : 'text-seal'}`} />
                                        <span className={`min-w-0 flex-1 truncate ${on ? 'font-semibold' : ''}`}>{k.label}</span>
                                        {n > 0
                                            ? <span className={`reg grid h-5 min-w-5 flex-none place-items-center rounded-full px-1.5 text-[11px] leading-none ${on ? 'bg-luxury-gold-bright text-luxury-espresso-dark' : 'bg-seal text-on-seal'}`}>{n}</span>
                                            : <span className={`h-1.5 w-1.5 flex-none rounded-full transition-colors ${on ? 'bg-luxury-gold-bright' : 'bg-transparent group-hover:bg-seal/40'}`} />}
                                    </button>
                                )
                            })}
                        </div>
                        {activeKind && (
                            <p className="mt-4 flex items-start gap-2.5 text-[13px] leading-5 text-ink-2">
                                <Info size={15} strokeWidth={1.5} className="mt-0.5 flex-none text-seal" />{activeKind.hint}
                            </p>
                        )}

                        <div className="mt-8"><StepLabel n={2}>{activeKind ? <>Add the files for <span className="text-ink">{activeKind.label}</span></> : 'Add the files'}</StepLabel></div>
                        <div
                            onDragOver={e => { e.preventDefault(); if (activeKind) setDragging(true) }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={e => { e.preventDefault(); setDragging(false); addFiles(Array.from(e.dataTransfer.files)) }}
                            onClick={() => { if (activeKind) inputRef.current?.click(); else setErrorMsg('Choose a document type first, then add its files.') }}
                            aria-disabled={!activeKind}
                            className={`group mt-3 flex items-center gap-5 rounded-xl border border-dashed px-6 py-6 transition-colors duration-300 ${!activeKind
                                ? 'cursor-not-allowed border-line bg-paper opacity-60'
                                : dragging ? 'cursor-pointer border-seal bg-seal-soft' : 'cursor-pointer border-seal/40 bg-paper hover:border-seal hover:bg-seal-soft/60'}`}>
                            <span className="relative grid h-14 w-14 flex-none place-items-center rounded-full border-2 border-seal/40 bg-white">
                                <span className="absolute inset-[4px] rounded-full border border-dashed border-seal/40 transition-transform duration-[1200ms] group-hover:rotate-90" />
                                <Upload size={20} strokeWidth={1.5} className="text-seal" />
                            </span>
                            <span className="min-w-0">
                                {activeKind
                                    ? <span className="block font-serif text-[22px] font-semibold leading-7 text-ink">Drop the files here, or <span className="italic text-seal underline decoration-seal/40 underline-offset-4">browse</span></span>
                                    : <span className="block font-serif text-[22px] font-semibold leading-7 text-ink-2">Choose a document type first</span>}
                                <span className="mt-1 block font-mono text-[11px] uppercase tracking-[0.16em] text-ink-3">PDF · JPG · PNG — every page is read</span>
                            </span>
                            <input ref={inputRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="hidden"
                                onChange={e => { if (e.target.files) addFiles(Array.from(e.target.files)); e.target.value = '' }} />
                        </div>

                        {files.length > 0 && (
                            <>
                                <input ref={replaceRef} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden"
                                    onChange={e => { const file = e.target.files?.[0]; if (file && replaceIdx.current >= 0) replaceFile(replaceIdx.current, file); e.target.value = '' }} />
                                <div className="mt-8 flex items-baseline justify-between border-b-2 border-double border-luxury-espresso/30 pb-2">
                                    <span className="font-mono text-[11px] uppercase tracking-[0.22em] text-ink">Register of documents</span>
                                    <span className="meta">{files.length} {files.length === 1 ? 'entry' : 'entries'}</span>
                                </div>
                                <ul className="flex flex-col">
                                    {files.map((f, i) => {
                                        const FIcon = KIND_ICON[f.kind] || FileText
                                        return (
                                            <li key={f.name + i} className="flex flex-col gap-3 border-b border-dotted border-luxury-espresso/20 py-4 @xl:flex-row @xl:items-center">
                                                <div className="flex min-w-0 flex-1 items-center gap-4">
                                                    <span className="reg w-6 flex-none text-[12px] font-bold text-seal-deep">{String(i + 1).padStart(2, '0')}</span>
                                                    <FIcon size={17} strokeWidth={1.5} className="flex-none text-seal" />
                                                    <div className="min-w-0">
                                                        <div className="truncate text-[14px] font-medium leading-5 text-ink" title={f.name}>{f.name}</div>
                                                        <div className="meta mt-0.5">{f.size}{f.pages ? ' · ' + f.pages + (f.pages === 1 ? ' page' : ' pages') : ''}{reusable(f) ? ' · already read, will be reused' : f.facts ? ' · type changed, will be read again' : f.docType === 'ec' ? ' · read as the Encumbrance Certificate' : f.docType === 'revenue' ? ' · read by the Revenue Record reader' : f.docType === 'release' ? ' · closes the matching mortgage' : ''}</div>
                                                    </div>
                                                </div>
                                                <div className="flex flex-none items-center gap-1 pl-10 @xl:pl-0">
                                                    <select className="field !h-9 !w-auto max-w-[220px] cursor-pointer !bg-white !py-0 !pr-8 text-[13px]" value={f.kind} onChange={e => updateFileKind(i, e.target.value)} aria-label={'Document type for ' + f.name}>
                                                        {DOC_KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
                                                    </select>
                                                    <button className="btn btn-ghost btn-sm !h-9 !px-2.5" onClick={() => { replaceIdx.current = i; replaceRef.current?.click() }} aria-label={'Replace the file for ' + f.name} title="Replace this file">
                                                        <RefreshCw size={15} strokeWidth={1.5} />
                                                    </button>
                                                    <button className="btn btn-ghost btn-sm !h-9 !px-2.5 hover:!text-stop" onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))} aria-label={'Remove ' + f.name} title="Remove">
                                                        <X size={16} strokeWidth={1.5} />
                                                    </button>
                                                </div>
                                            </li>
                                        )
                                    })}
                                </ul>
                                {hasRevenue && (
                                    <p className="mt-4 text-[13px] leading-5 text-ink-3">
                                        A mutation entry&apos;s date, parties and particulars come from its own detail page (Hakk Patrak / Village Form 6). Entries that appear only in a list are reported by number.
                                    </p>
                                )}
                            </>
                        )}
                    </section>

                    {/* 02 case details */}
                    <section id="details" className="mt-12 scroll-mt-8 border-t-2 border-double border-luxury-espresso/20 pt-10">
                        <SectionHead n="02" eyebrow="Case details" title={<>Printed on the report <em className="font-medium text-seal">exactly as typed</em></>} />
                        <fieldset className="mb-6">
                            <legend className="label">Report format <span className="font-normal text-ink-3">(decides the sections and their order)</span></legend>
                            <div className="grid grid-cols-1 gap-4 @lg:grid-cols-2">
                                {(Object.keys(FORMATS) as FormatId[]).map(id => (
                                    <label key={id} className={`flex cursor-pointer items-start gap-3 rounded-lg border bg-white px-4 py-3 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${format === id ? 'border-luxury-espresso ring-1 ring-luxury-espresso' : 'border-line hover:border-line-strong'}`}>
                                        <input type="radio" name="format" value={id} checked={format === id} onChange={() => chooseFormat(id)} className="mt-1 h-4 w-4 flex-none accent-luxury-espresso" />
                                        <span>
                                            <span className="block text-[14px] font-medium leading-6 text-ink">{FORMATS[id].label}</span>
                                            <span className="block text-[13px] leading-5 text-ink-3">{FORMATS[id].hint}</span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <fieldset className="mb-6">
                            <legend className="label">Type of bank <span className="font-normal text-ink-3">(decides the letterhead)</span></legend>
                            <div className="grid grid-cols-1 gap-4 @lg:grid-cols-2">
                                {(Object.keys(LETTERHEADS) as BankType[]).map(id => (
                                    <label key={id} className={`cursor-pointer overflow-hidden rounded-lg border bg-white transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${bankType === id ? 'border-luxury-espresso ring-1 ring-luxury-espresso' : 'border-line hover:border-line-strong'}`}>
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={LETTERHEADS[id].head} alt="" className="block w-full border-b border-line" />
                                        <span className="flex items-start gap-3 px-4 py-3">
                                            <input type="radio" name="bankType" value={id} checked={bankType === id} onChange={() => { setBankType(id); setErrorMsg('') }} className="mt-1 h-4 w-4 flex-none accent-luxury-espresso" />
                                            <span>
                                                <span className="block text-[14px] font-medium leading-6 text-ink">{LETTERHEADS[id].label}</span>
                                                <span className="block text-[13px] leading-5 text-ink-3">{LETTERHEADS[id].hint}</span>
                                            </span>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <div className="grid grid-cols-1 gap-x-5 gap-y-5 @lg:grid-cols-2">
                            <div><label className="label" htmlFor="bank">Bank</label><input id="bank" className="field" value={bankName} onChange={e => setBankName(e.target.value)} placeholder="Axis Bank Ltd." /></div>
                            <div><label className="label" htmlFor="branch">Branch <span className="font-normal text-ink-3">(optional)</span></label><input id="branch" className="field" value={branch} onChange={e => setBranch(e.target.value)} placeholder="Science City, Ahmedabad" /></div>
                            <div><label className="label" htmlFor="appid">{FORMATS[format || 'axis'].idLabel} <span className="font-normal text-ink-3">(optional)</span></label><input id="appid" className="field" value={appId} onChange={e => setAppId(e.target.value)} placeholder={FORMATS[format || 'axis'].idExample} /></div>
                            <div><label className="label" htmlFor="refno">Reference no. <span className="font-normal text-ink-3">(made for you if left empty)</span></label><input id="refno" className="field" value={refNo} onChange={e => setRefNo(e.target.value)} placeholder={FORMATS[format || 'axis'].refExample} /></div>
                            {format !== 'jio' && <div className="@lg:col-span-2"><label className="label" htmlFor="barcode">Bar code no. <span className="font-normal text-ink-3">(optional)</span></label><input id="barcode" className="field" value={barCode} onChange={e => setBarCode(e.target.value)} /></div>}
                            <div><label className="label" htmlFor="applicant">Applicant</label><input id="applicant" className="field" value={applicantName} onChange={e => setApplicantName(e.target.value)} placeholder="Full name as in the documents" /></div>
                            <div><label className="label" htmlFor="coapp">Co-applicant <span className="font-normal text-ink-3">(optional)</span></label><input id="coapp" className="field" value={coApplicant} onChange={e => setCoApplicant(e.target.value)} /></div>
                            <div><label className="label" htmlFor="owner">Current owner or mortgagor</label><input id="owner" className="field" value={currentOwner} onChange={e => setCurrentOwner(e.target.value)} placeholder="Owner name as in the documents" /></div>
                            <div className="@lg:col-span-2">
                                <label className="label" htmlFor="prop">Property <span className="font-normal text-ink-3">(include the unit number, e.g. Flat No. 404)</span></label>
                                <textarea id="prop" className="field" rows={2} value={propertyAddress} onChange={e => setPropertyAddress(e.target.value)} placeholder="Flat No. 404, Radhe Infinity, Kudasan, Gandhinagar" />
                            </div>
                        </div>

                        <div className="mt-8 flex flex-wrap items-baseline justify-between gap-2">
                            <span className="label !mb-0">Boundaries</span>
                            <span className="text-[12px] leading-4 text-ink-3">Optional — otherwise taken from the documents</span>
                        </div>
                        <div className="mt-3 grid grid-cols-1 gap-x-5 gap-y-4 @lg:grid-cols-2 @3xl:grid-cols-4">
                            {([
                                { id: 'bn', label: 'North', val: boundaryNorth, set: setBoundaryNorth },
                                { id: 'be', label: 'East', val: boundaryEast, set: setBoundaryEast },
                                { id: 'bs', label: 'South', val: boundarySouth, set: setBoundarySouth },
                                { id: 'bw', label: 'West', val: boundaryWest, set: setBoundaryWest },
                            ]).map(b => (
                                <div key={b.id} className="relative">
                                    <label htmlFor={b.id} className="absolute left-3 top-1/2 -translate-y-1/2 grid h-6 w-6 place-items-center rounded-full bg-luxury-espresso font-mono text-[10px] font-bold text-luxury-bg" title={b.label}>{b.label[0]}</label>
                                    <input id={b.id} className="field !pl-12" value={b.val} onChange={e => b.set(e.target.value)} placeholder={b.label} aria-label={b.label + ' boundary'} />
                                </div>
                            ))}
                        </div>
                    </section>
                </div>
            </div>
        </AppShell>
    )
}

// A numbered section heading: serif numeral, eyebrow, title.
function SectionHead({ n, eyebrow, title }: { n: string; eyebrow: string; title: React.ReactNode }) {
    return (
        <div className="mb-6 flex items-start gap-4">
            <span aria-hidden className="font-serif text-[44px] font-medium leading-[0.85] text-seal">{n}</span>
            <div className="min-w-0 flex-1">
                <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-seal-deep">{eyebrow}</div>
                <h2 className="mt-1 font-serif text-[28px] font-semibold leading-tight text-ink">{title}</h2>
            </div>
        </div>
    )
}

function StepLabel({ n, children }: { n: number; children: React.ReactNode }) {
    return (
        <div className="flex items-center gap-2.5 text-[13px] font-medium leading-5 text-ink-2">
            <span className="reg grid h-6 w-6 flex-none place-items-center rounded-full bg-luxury-espresso text-[11px] leading-none text-luxury-bg">{n}</span>
            {children}
        </div>
    )
}

// One line of the readiness list. `warn` = missing is allowed but worth knowing (amber, not red).
function CheckRow({ ok, warn, label, hint }: { ok: boolean; warn?: boolean; label: string; hint?: string }) {
    return (
        <li className="flex items-start gap-3">
            <span className={`mt-0.5 grid h-5 w-5 flex-none place-items-center rounded-full ${ok ? 'bg-ok text-white' : warn ? 'bg-caution-soft text-caution' : 'border border-line-strong text-transparent'}`}>
                {ok ? <Check size={11} strokeWidth={3} /> : warn ? <span className="text-[11px] font-bold leading-none">!</span> : null}
            </span>
            <span className="min-w-0">
                <span className={ok ? 'text-ink' : 'text-ink-2'}>{label}</span>
                {hint && <span className="mt-0.5 block text-[12px] leading-4 text-ink-3">{hint}</span>}
            </span>
        </li>
    )
}
