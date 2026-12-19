"use client"
import { useState, useRef, useEffect } from 'react'
import { Building2, KeyRound, ArrowLeftRight, Handshake, Landmark, Upload, FileText, X, Check, ChevronRight, Loader2, RefreshCw, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import AppShell from '@/components/AppShell'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { fmtBytes } from '@/lib/documents'
import { type DocFile, reusable } from '@/lib/generation'
import { generations, useGenerations, runningCount, MAX_RUNNING } from '@/lib/generations'
import { DOC_KINDS, kindOf } from '@/lib/docKinds'

const CASE_TYPES: { id: string; label: string; desc: string; icon: LucideIcon }[] = [
    { id: 'builder_purchase', label: 'Builder purchase', desc: 'A new flat or plot bought from a developer', icon: Building2 },
    { id: 'resale', label: 'Resale', desc: 'A property bought from its present owner', icon: KeyRound },
    { id: 'bt', label: 'Balance transfer', desc: 'A loan moved from another lender', icon: ArrowLeftRight },
    { id: 'seller_bt', label: 'Seller balance transfer', desc: "The seller's loan is cleared out of the sale", icon: Handshake },
    { id: 'lap', label: 'Loan against property', desc: 'A mortgage by the existing owner', icon: Landmark },
]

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
    const [account, setAccount] = useState<{ email?: string; is_admin?: boolean; reports_used?: number; can_start?: boolean; error?: string } | null>(null)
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

    const [bankName, setBankName] = useState('')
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
        if (!bankName.trim()) { setErrorMsg('Enter the bank name.'); return }
        if (!currentOwner.trim()) { setErrorMsg('Enter the current owner or mortgagor.'); return }

        const missing = [!files.some(f => f.docType === 'ec') && 'Encumbrance Certificate (EC)', !files.some(f => f.docType === 'revenue') && 'Revenue record'].filter(Boolean)
        if (missing.length > 0 && !window.confirm('No file was added under ' + missing.join(' or ') + '.\n\nThe Encumbrance Certificate is read ONLY from files added under that type — without one the report will say the EC was not provided. The title chain is built from files added under Revenue record; revenue pages inside other files are still looked for, but adding them under the right type is more reliable.\n\nPress Cancel to go back, or OK to generate anyway.')) return

        generations.enqueue({
            caseType, editId, files,
            form: {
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
        setBankName(''); setApplicantName(''); setCoApplicant(''); setCurrentOwner(''); setPropertyAddress('')
        setBoundaryEast(''); setBoundaryWest(''); setBoundaryNorth(''); setBoundarySouth('')
        window.scrollTo({ top: 0 })
    }

    const hasEC = files.some(f => f.docType === 'ec')
    const hasRevenue = files.some(f => f.docType === 'revenue')
    const detailsDone = !!(bankName.trim() && applicantName.trim() && currentOwner.trim())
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-[880px]">
                {CASE_TYPES.map(ct => {
                    const Icon = ct.icon
                    return (
                        <button key={ct.id} onClick={() => { setCaseType(ct.id); setCaseSelected(true) }}
                            className="card group flex items-center gap-4 p-4 text-left cursor-pointer transition-colors duration-150 hover:border-line-strong hover:bg-sheet">
                            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[10px] bg-raised text-ink-2 transition-colors duration-150 group-hover:bg-seal-soft group-hover:text-seal">
                                <Icon size={18} strokeWidth={1.5} />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[15px] leading-[22px] font-medium text-ink">{ct.label}</span>
                                <span className="block text-[13px] leading-5 text-ink-3">{ct.desc}</span>
                            </span>
                            <ChevronRight size={16} strokeWidth={1.5} className="flex-none text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5" />
                        </button>
                    )
                })}
            </div>
        </AppShell>
    )

    // ── step 2: documents and case details ──
    return (
        <AppShell title={editId ? 'Revise report' : 'New report'} subtitle={editId
            ? 'Replace, remove or add documents, or correct the case details. Only what changed is read again. Revising a report is free.'
            : "Choose each document's type, add its files, and fill in the case details. Every page of every file is read."}>
            {queueBanner}
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
                <div className="flex flex-col gap-6 min-w-0">
                    {errorMsg && (
                        <div className="note note-stop">
                            <div className="font-medium">The report could not be generated</div>
                            <div className="mt-1 break-words reg text-[13px] leading-5">{errorMsg}</div>
                        </div>
                    )}

                    {/* documents: choose the type first, then add the files of that type */}
                    <section className="card p-6">
                        <div className="flex items-baseline justify-between gap-4">
                            <h2 className="section-title">Documents</h2>
                            {files.length > 0 && <span className="meta">{files.length} {files.length === 1 ? 'file' : 'files'}</span>}
                        </div>

                        <div className="mt-4 flex items-center gap-2.5 text-[13px] leading-5 font-medium text-ink-2">
                            <span className="reg flex h-5 w-5 flex-none items-center justify-center rounded-full border border-line-strong text-[11px] leading-none text-ink-2">1</span>
                            Choose the document type
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Document type">
                            {DOC_KINDS.map(k => {
                                const n = files.filter(f => f.kind === k.id).length
                                const on = kind === k.id
                                return (
                                    <button key={k.id} type="button" role="radio" aria-checked={on} onClick={() => { setKind(k.id); setErrorMsg('') }}
                                        className={`inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[13px] leading-5 transition-colors duration-150 ${on ? 'border-seal bg-seal-soft font-medium text-seal' : 'border-line-strong bg-sheet text-ink-2 hover:bg-raised hover:text-ink'}`}>
                                        {k.label}
                                        {n > 0 && <span className={`reg text-[11px] leading-none ${on ? 'text-seal' : 'text-ink-3'}`}>{n}</span>}
                                    </button>
                                )
                            })}
                        </div>
                        {activeKind && <p className="mt-3 text-[13px] leading-5 text-ink-3">{activeKind.hint}</p>}

                        <div className="mt-6 flex items-center gap-2.5 text-[13px] leading-5 font-medium text-ink-2">
                            <span className="reg flex h-5 w-5 flex-none items-center justify-center rounded-full border border-line-strong text-[11px] leading-none text-ink-2">2</span>
                            {activeKind ? <>Add the files for <span className="text-ink">{activeKind.label}</span></> : 'Add the files'}
                        </div>
                        <div
                            onDragOver={e => { e.preventDefault(); if (activeKind) setDragging(true) }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={e => { e.preventDefault(); setDragging(false); addFiles(Array.from(e.dataTransfer.files)) }}
                            onClick={() => { if (activeKind) inputRef.current?.click(); else setErrorMsg('Choose a document type first, then add its files.') }}
                            aria-disabled={!activeKind}
                            className={`mt-3 flex flex-col items-center justify-center rounded-[10px] border border-dashed px-6 py-8 text-center transition-colors duration-150 ${!activeKind ? 'cursor-not-allowed border-line bg-paper opacity-60' : dragging ? 'cursor-pointer border-seal bg-seal-soft' : 'cursor-pointer border-line-strong bg-paper hover:bg-raised'}`}>
                            <Upload size={20} strokeWidth={1.5} className={dragging ? 'text-seal' : 'text-ink-3'} />
                            {activeKind
                                ? <div className="mt-3 text-[15px] leading-[22px] text-ink">Drop the files here, or <span className="text-seal underline underline-offset-4 decoration-seal/40">browse</span></div>
                                : <div className="mt-3 text-[15px] leading-[22px] text-ink-2">Choose a document type above first</div>}
                            <div className="mt-1 text-[13px] leading-5 text-ink-3">PDF, JPG or PNG. Every page is read</div>
                            <input ref={inputRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="hidden"
                                onChange={e => { if (e.target.files) addFiles(Array.from(e.target.files)); e.target.value = '' }} />
                        </div>

                        {files.length > 0 && (
                            <>
                                <input ref={replaceRef} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden"
                                    onChange={e => { const file = e.target.files?.[0]; if (file && replaceIdx.current >= 0) replaceFile(replaceIdx.current, file); e.target.value = '' }} />
                                <ul className="mt-5 flex flex-col">
                                    {files.map((f, i) => (
                                        <li key={f.name + i} className="flex flex-col gap-3 border-t border-line py-3 first:border-t-0 md:flex-row md:items-center">
                                            <div className="flex min-w-0 flex-1 items-center gap-3">
                                                <FileText size={16} strokeWidth={1.5} className="flex-none text-ink-3" />
                                                <div className="min-w-0">
                                                    <div className="truncate text-[14px] leading-5 text-ink" title={f.name}>{f.name}</div>
                                                    <div className="meta">{f.size}{f.pages ? ' · ' + f.pages + (f.pages === 1 ? ' page' : ' pages') : ''}{reusable(f) ? ' · already read, will be reused' : f.facts ? ' · type changed, will be read again' : f.docType === 'ec' ? ' · read as the Encumbrance Certificate' : f.docType === 'revenue' ? ' · read by the Revenue Record reader' : f.docType === 'release' ? ' · closes the matching mortgage' : ''}</div>
                                                </div>
                                            </div>
                                            <div className="flex flex-none items-center gap-2">
                                                <select className="field !h-8 !w-auto max-w-[240px] cursor-pointer !py-0 !pr-8 text-[13px]" value={f.kind} onChange={e => updateFileKind(i, e.target.value)} aria-label={'Document type for ' + f.name}>
                                                    {DOC_KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
                                                </select>
                                                <button className="btn btn-ghost btn-sm !px-2" onClick={() => { replaceIdx.current = i; replaceRef.current?.click() }} aria-label={'Replace the file for ' + f.name} title="Replace this file">
                                                    <RefreshCw size={15} strokeWidth={1.5} />
                                                </button>
                                                <button className="btn btn-ghost btn-sm !px-2" onClick={() => setFiles(prev => prev.filter((_, idx) => idx !== i))} aria-label={'Remove ' + f.name}>
                                                    <X size={16} strokeWidth={1.5} />
                                                </button>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                                {hasRevenue && (
                                    <p className="mt-2 text-[13px] leading-5 text-ink-3">
                                        A mutation entry&apos;s date, parties and particulars come from its own detail page (Hakk Patrak / Village Form 6). Entries that appear only in a list are reported by number.
                                    </p>
                                )}
                            </>
                        )}
                    </section>

                    {/* case details */}
                    <section className="card p-6">
                        <h2 className="section-title">Case details</h2>
                        <p className="mt-1 text-[13px] leading-5 text-ink-3">These are printed on the report exactly as typed.</p>
                        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
                            <div><label className="label" htmlFor="bank">Bank</label><input id="bank" className="field" value={bankName} onChange={e => setBankName(e.target.value)} placeholder="Axis Bank Ltd." /></div>
                            <div><label className="label" htmlFor="applicant">Applicant</label><input id="applicant" className="field" value={applicantName} onChange={e => setApplicantName(e.target.value)} placeholder="Full name as in the documents" /></div>
                            <div><label className="label" htmlFor="coapp">Co-applicant <span className="font-normal text-ink-3">(optional)</span></label><input id="coapp" className="field" value={coApplicant} onChange={e => setCoApplicant(e.target.value)} /></div>
                            <div><label className="label" htmlFor="owner">Current owner or mortgagor</label><input id="owner" className="field" value={currentOwner} onChange={e => setCurrentOwner(e.target.value)} placeholder="Owner name as in the documents" /></div>
                            <div className="md:col-span-2">
                                <label className="label" htmlFor="prop">Property <span className="font-normal text-ink-3">(include the unit number, e.g. Flat No. 404)</span></label>
                                <textarea id="prop" className="field" rows={2} value={propertyAddress} onChange={e => setPropertyAddress(e.target.value)} placeholder="Flat No. 404, Radhe Infinity, Kudasan, Gandhinagar" />
                            </div>
                        </div>
                        <div className="mt-6 border-t border-line pt-5">
                            <div className="text-[13px] leading-5 font-medium text-ink-2">Boundaries <span className="font-normal text-ink-3">(optional — otherwise taken from the documents)</span></div>
                            <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3">
                                {[
                                    { id: 'be', label: 'East', val: boundaryEast, set: setBoundaryEast },
                                    { id: 'bw', label: 'West', val: boundaryWest, set: setBoundaryWest },
                                    { id: 'bn', label: 'North', val: boundaryNorth, set: setBoundaryNorth },
                                    { id: 'bs', label: 'South', val: boundarySouth, set: setBoundarySouth },
                                ].map(b => (
                                    <div key={b.id}>
                                        <label className="label" htmlFor={b.id}>{b.label}</label>
                                        <input id={b.id} className="field" value={b.val} onChange={e => b.set(e.target.value)} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </section>
                </div>

                {/* summary */}
                <aside className="card p-5 xl:sticky xl:top-8">
                    <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-seal-soft text-seal"><CaseIcon size={16} strokeWidth={1.5} /></span>
                        <div className="min-w-0 flex-1">
                            <div className="text-[12px] leading-4 text-ink-3">Case type</div>
                            <div className="truncate text-[14px] leading-5 font-medium text-ink">{selectedCase.label}</div>
                        </div>
                        <button className="btn btn-ghost btn-sm" onClick={() => { setCaseSelected(false); setCaseType('') }}>Change</button>
                    </div>

                    <ul className="mt-5 flex flex-col gap-2.5 border-t border-line pt-5 text-[14px] leading-5">
                        <CheckRow ok={files.length > 0} label={files.length > 0 ? files.length + (files.length === 1 ? ' document added' : ' documents added') : 'No documents yet'} />
                        <CheckRow ok={hasEC} warn label={hasEC ? 'EC added' : 'No EC added'} hint={hasEC ? undefined : 'The report will say the EC was not provided.'} />
                        <CheckRow ok={hasRevenue} warn label={hasRevenue ? 'Revenue record added' : 'No revenue record added'} hint={hasRevenue ? undefined : 'Revenue pages inside other files are still looked for.'} />
                        <CheckRow ok={detailsDone} label={detailsDone ? 'Case details complete' : 'Bank, applicant and owner needed'} />
                    </ul>

                    <div className="mt-5 border-t border-line pt-5">
                        {needsPlan && !editId ? (
                            <>
                                <div className="text-[14px] leading-5 font-medium text-ink">Your free report has been used</div>
                                <p className="mt-1 text-[13px] leading-5 text-ink-2">Subscribe to a plan to generate more title reports.</p>
                                <button className="btn btn-accent btn-lg mt-4 w-full" onClick={() => router.push('/plans')}>View plans</button>
                            </>
                        ) : (
                            <>
                                <button className="btn btn-accent btn-lg w-full" onClick={handleGenerate} disabled={files.length === 0}>{editId ? 'Re-generate report' : 'Generate report'}</button>
                                {generatingNow >= MAX_RUNNING && <p className="mt-2 text-[12px] leading-4 text-ink-3">{MAX_RUNNING} reports are generating. This one will wait in the queue.</p>}
                            </>
                        )}
                        {account && !account.error && (
                            <div className="mt-4 flex items-center justify-between gap-3 text-[12px] leading-4 text-ink-3">
                                <span className="truncate" title={account.email}>{account.email}</span>
                                <span className={`tag flex-none ${account.is_admin ? 'tag-ok' : needsPlan ? 'tag-stop' : ''}`}>
                                    {account.is_admin ? 'Admin · unlimited' : editId ? 'Revision · free' : needsPlan ? 'Free report used' : '1 free report'}
                                </span>
                            </div>
                        )}
                        {account?.error && <div className="mt-4 text-[13px] leading-5 text-stop">{account.error}</div>}
                    </div>
                </aside>
            </div>
        </AppShell>
    )
}

// One line of the readiness list. `warn` = missing is allowed but worth knowing (amber, not red).
function CheckRow({ ok, warn, label, hint }: { ok: boolean; warn?: boolean; label: string; hint?: string }) {
    return (
        <li className="flex items-start gap-2.5">
            <span className={`mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full ${ok ? 'bg-seal text-on-seal' : warn ? 'bg-caution-soft text-caution' : 'border border-line-strong text-transparent'}`}>
                {ok ? <Check size={10} strokeWidth={3} /> : warn ? <span className="text-[10px] font-semibold leading-none">!</span> : null}
            </span>
            <span className="min-w-0">
                <span className={ok ? 'text-ink' : 'text-ink-2'}>{label}</span>
                {hint && <span className="block text-[12px] leading-4 text-ink-3">{hint}</span>}
            </span>
        </li>
    )
}
