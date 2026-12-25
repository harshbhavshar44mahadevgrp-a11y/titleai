"use client"
import ReportDownloads from '@/components/ReportDownloads'
import { FORMATS, isFormatId } from '@/lib/reportFormat'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Check, X, Minus, Eye, RefreshCw, Pencil, Plus, FileText, Trash2 } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import AppShell from '@/components/AppShell'
import { forget } from '@/lib/account'
import { CASE_LABELS, verdictOf, fmtDate } from '@/lib/labels'
import { kindOf } from '@/lib/docKinds'
import { viewUrl, fmtBytes } from '@/lib/documents'

interface Check { key: string; label: string; ok: boolean | null; reason: string }
interface Summary { verdict: string; verdictLabel: string; checks: Check[]; established: number; total: number; conditions: string[]; ecRows?: number; mutationEntries?: number; alerts?: { severity: string; title: string; text: string; direction: string }[]; blockers?: string[]; warnings?: string[]; review?: { changes: { from: string; to: string; why: string; applied: boolean }[]; verify: string[]; note: string } }
interface Report {
    id: string; created_at: string; updated_at?: string; case_type: string; applicant_name: string; bank_name: string
    property_address: string; app_id: string; verdict: string; report_html?: string; version?: number
    summary?: Summary | null; form?: Record<string, string> | null
}
interface Doc { id: string; name: string; kind: string; pages: number | null; size_bytes: number | null; storage_path: string | null }
interface Version { id: string; version: number; verdict: string; created_at: string }

const FORM_ROWS: [string, string][] = [
    ['bankName', 'Bank'], ['format', 'Report format'], ['branch', 'Branch'], ['appId', 'Application / LAN ID'], ['refNo', 'Reference no.'], ['barCode', 'Bar code no.'], ['applicantName', 'Applicant'], ['coApplicant', 'Co-applicant'], ['currentOwner', 'Current owner or mortgagor'],
    ['propertyAddress', 'Property'], ['boundaryEast', 'East'], ['boundaryWest', 'West'], ['boundaryNorth', 'North'], ['boundarySouth', 'South'],
]

export default function ReportDetailPage() {
    const { id } = useParams<{ id: string }>()
    const router = useRouter()
    const [report, setReport] = useState<Report | null>(null)
    const [docs, setDocs] = useState<Doc[]>([])
    const [versions, setVersions] = useState<Version[]>([])
    const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading')
    const [viewer, setViewer] = useState<{ title: string; html: string } | null>(null)
    const [busy, setBusy] = useState('')
    const [error, setError] = useState('')

    useEffect(() => {
        (async () => {
            const { data: r } = await supabase.from('reports').select('*').eq('id', id).maybeSingle()
            if (!r) { setState('missing'); return }
            setReport(r as Report)
            const [{ data: d }, { data: v }] = await Promise.all([
                supabase.from('report_documents').select('id, name, kind, pages, size_bytes, storage_path').eq('report_id', id).order('created_at'),
                supabase.from('report_versions').select('id, version, verdict, created_at').eq('report_id', id).order('version', { ascending: false }),
            ])
            setDocs((d || []) as Doc[]); setVersions((v || []) as Version[])
            setState('ready')
        })()
    }, [id])

    useEffect(() => {
        if (!viewer) return
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setViewer(null) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [viewer])

    const openDoc = async (d: Doc) => {
        if (!d.storage_path) return
        setBusy(d.id); setError('')
        const url = await viewUrl(d.storage_path)
        setBusy('')
        if (url) window.open(url, '_blank', 'noopener'); else setError('That file could not be opened. Please try again.')
    }
    const openVersion = async (v: Version) => {
        setBusy(v.id)
        const { data } = await supabase.from('report_versions').select('report_html').eq('id', v.id).maybeSingle()
        setBusy('')
        if (data?.report_html) setViewer({ title: 'Version ' + v.version + ' · ' + fmtDate(v.created_at), html: data.report_html })
        else setError('That version could not be opened.')
    }
    const remove = async () => {
        if (!window.confirm('Delete this report?\n\nThe report, its earlier versions and its stored documents will be removed. This cannot be undone.')) return
        setBusy('delete'); setError('')
        const res = await fetch('/api/reports/' + id, { method: 'DELETE' }).then(r => r.json()).catch(() => null)
        if (res?.success) { forget('reports'); forget('account'); router.replace('/reports') }
        else { setBusy(''); setError(res?.error || 'The report could not be deleted.') }
    }

    if (state === 'loading') return <AppShell title="Report"><div className="card p-10 text-center text-[14px] text-ink-3">Loading the report</div></AppShell>
    if (state === 'missing' || !report) return (
        <AppShell title="Report not found">
            <div className="card p-8"><p className="text-[14px] leading-[22px] text-ink-2">This report does not exist in your account, or it was deleted.</p><Link href="/reports" className="btn btn-secondary mt-4">Back to My reports</Link></div>
        </AppShell>
    )

    const v = verdictOf(report.verdict)
    const s = report.summary
    const editHref = '/upload?case=' + report.id
    const form = report.form || {}
    const stampTone = v.tone === 'ok' ? '' : v.tone === 'caution' ? 'stamp-caution' : 'stamp-stop'
    const stampLines = report.verdict === 'CLEAR' ? ['Clear and', 'marketable title'] : report.verdict === 'CLEAR SUBJECT TO' ? ['Clear title', 'subject to conditions'] : ['Not certified', 'insufficient documents']

    return (
        <AppShell title={report.applicant_name || 'Report'}
            subtitle={<>{CASE_LABELS[report.case_type] || report.case_type} · {report.bank_name} · <span className="reg text-[13px]">{report.app_id}</span></>}
            actions={<>
                <Link href={editHref} className="btn btn-secondary"><Pencil size={15} strokeWidth={1.5} />Revise report</Link>
                {report.report_html && <button className="btn btn-primary" onClick={() => setViewer({ title: 'Current report', html: report.report_html! })}><FileText size={16} strokeWidth={1.5} />Open report</button>}
            </>}>

            <Link href="/reports" className="mb-6 inline-flex items-center gap-1.5 text-[13px] leading-5 text-ink-3 transition-colors duration-150 hover:text-ink"><ArrowLeft size={14} strokeWidth={1.5} />My reports</Link>
            {error && <div className="note note-stop mb-6">{error}</div>}

            {/* the verdict */}
            <section className="card flex flex-col gap-6 p-6 md:flex-row md:items-center md:justify-between">
                <div>
                    <div className="text-[13px] leading-5 text-ink-3">Verdict</div>
                    <div className="display mt-1 text-[28px] text-ink md:text-[32px]">{v.label}</div>
                    <div className="meta mt-3">Version {report.version || 1} · {fmtDate(report.updated_at || report.created_at)}{report.property_address ? ' · ' : ''}<span className="font-sans">{report.property_address && report.property_address.length > 90 ? report.property_address.slice(0, 90) + '…' : report.property_address}</span></div>
                </div>
                <span className={`stamp flex-none self-start md:self-auto ${stampTone}`}>{stampLines.map(l => <span key={l}>{l}</span>)}</span>
            </section>

            {/* a report the automatic checks stopped: it is a draft, and says so on its first page */}
            {s?.blockers && s.blockers.length > 0 && (
                <div className="note note-stop mt-6">
                    <div className="font-medium">This report is marked as a draft and must not be sent to the bank.</div>
                    <ul className="mt-2 list-disc pl-5">{s.blockers.map((b, i) => <li key={i}>{b}</li>)}</ul>
                    <div className="mt-2">Revise the report to generate it again, or have it corrected and verified by an advocate.</div>
                </div>
            )}

            {/* warnings: shown here with the exact sentence; they do not stop the report */}
            {s?.warnings && s.warnings.length > 0 && (
                <div className="note mt-6">
                    <div className="font-medium">Check these sentences before sending the report</div>
                    <ul className="mt-2 list-disc pl-5">{s.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
                </div>
            )}

            {/* the documents behind the report */}
            <section className="card mt-6">
                <div className="flex items-center justify-between gap-4 px-6 pt-5 pb-3">
                    <h2 className="section-title">Documents <span className="meta ml-2">{docs.length}</span></h2>
                    <Link href={editHref} className="btn btn-secondary btn-sm"><Plus size={14} strokeWidth={1.5} />Add or change documents</Link>
                </div>
                {docs.length === 0 ? (
                    <p className="px-6 pb-6 text-[14px] leading-[22px] text-ink-2">No documents are recorded for this report. It was generated before documents were saved; revise it to add them.</p>
                ) : (
                    <ul>
                        {docs.map(d => (
                            <li key={d.id} className="flex flex-col gap-3 border-t border-line px-6 py-3 md:flex-row md:items-center">
                                <div className="flex min-w-0 flex-1 items-center gap-3">
                                    <FileText size={16} strokeWidth={1.5} className="flex-none text-ink-3" />
                                    <div className="min-w-0">
                                        <div className="truncate text-[14px] leading-5 text-ink" title={d.name}>{d.name}</div>
                                        <div className="meta">{[d.pages ? d.pages + (d.pages === 1 ? ' page' : ' pages') : '', d.size_bytes ? fmtBytes(d.size_bytes) : '', d.storage_path ? '' : 'file not stored'].filter(Boolean).join(' · ')}</div>
                                    </div>
                                </div>
                                <div className="flex flex-none items-center gap-2">
                                    <span className={`tag ${d.kind === 'ec' || d.kind === 'revenue' ? 'tag-ok' : ''}`}>{kindOf(d.kind).label}</span>
                                    <button className="btn btn-secondary btn-sm" onClick={() => openDoc(d)} disabled={!d.storage_path || busy === d.id} title={d.storage_path ? 'Open this file' : 'The file was not stored'}>
                                        <Eye size={14} strokeWidth={1.5} />{busy === d.id ? 'Opening' : 'View'}
                                    </button>
                                    <Link href={editHref} className="btn btn-ghost btn-sm" title="Replace this document"><RefreshCw size={14} strokeWidth={1.5} />Replace</Link>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            {/* the details that were typed: one Edit button */}
            <section className="card mt-6 p-6">
                <div className="flex items-center justify-between gap-4">
                    <h2 className="section-title">Case details</h2>
                    <Link href={editHref} className="btn btn-secondary btn-sm"><Pencil size={14} strokeWidth={1.5} />Edit details</Link>
                </div>
                <dl className="mt-4 grid grid-cols-1 gap-x-10 md:grid-cols-2">
                    {FORM_ROWS.filter(([k]) => form[k]).map(([k, label]) => (
                        <div key={k} className={`flex items-baseline justify-between gap-6 border-t border-line py-2.5 ${k === 'propertyAddress' ? 'md:col-span-2' : ''}`}>
                            <dt className="flex-none text-[13px] leading-5 text-ink-3">{label}</dt>
                            <dd className="text-right text-[14px] leading-5 text-ink">{k === 'format' && isFormatId(form[k]) ? FORMATS[form[k]].label : form[k]}</dd>
                        </div>
                    ))}
                    {!FORM_ROWS.some(([k]) => form[k]) && <p className="text-[14px] leading-[22px] text-ink-2 md:col-span-2">The case details were not recorded for this report.</p>}
                </dl>
            </section>

            {/* earlier versions */}
            {versions.length > 0 && (
                <section className="card mt-6">
                    <div className="px-6 pt-5 pb-3"><h2 className="section-title">Versions <span className="meta ml-2">the last five are kept</span></h2></div>
                    <ul>
                        {versions.map(ver => {
                            const vv = verdictOf(ver.verdict)
                            return (
                                <li key={ver.id} className="flex items-center gap-4 border-t border-line px-6 py-3">
                                    <span className="reg w-10 flex-none text-[13px] text-ink">v{ver.version}</span>
                                    <span className="reg flex-1 text-[13px] text-ink-3">{fmtDate(ver.created_at)}{ver.version === (report.version || 1) ? ' · current' : ''}</span>
                                    <span className={`tag tag-${vv.tone}`}><span className="dot" />{vv.short}</span>
                                    <button className="btn btn-ghost btn-sm" onClick={() => openVersion(ver)} disabled={busy === ver.id}>{busy === ver.id ? 'Opening' : 'View'}</button>
                                </li>
                            )
                        })}
                    </ul>
                </section>
            )}

            {/* summary: how many of the five checks stand, and what keeps the title from being clear */}
            <section className="card mt-6 p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-4">
                    <h2 className="section-title">Summary</h2>
                    {s && <div className="text-[14px] leading-5 text-ink-2"><span className="reg text-[20px] font-medium text-ink">{s.established}</span> of <span className="reg text-ink">{s.total}</span> checks established</div>}
                </div>
                {!s ? (
                    <p className="mt-4 text-[14px] leading-[22px] text-ink-2">This report was generated before the checks were recorded. Revise it to see which of the five checks stand and why.</p>
                ) : (
                    <>
                        <div className="mt-4 flex gap-1.5" aria-hidden="true">
                            {s.checks.map(c => <span key={c.key} className={`h-1.5 flex-1 rounded-full ${c.ok === true ? 'bg-seal' : c.ok === false ? 'bg-stop' : 'bg-raised'}`} />)}
                        </div>
                        <ul className="mt-5">
                            {s.checks.map(c => (
                                <li key={c.key} className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 border-t border-line py-3 md:grid-cols-[20px_180px_minmax(0,1fr)]">
                                    <span className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-full ${c.ok === true ? 'bg-seal text-on-seal' : c.ok === false ? 'bg-stop-soft text-stop' : 'bg-raised text-ink-3'}`}>
                                        {c.ok === true ? <Check size={12} strokeWidth={3} /> : c.ok === false ? <X size={12} strokeWidth={3} /> : <Minus size={12} strokeWidth={3} />}
                                    </span>
                                    <span className="text-[14px] leading-6 font-medium text-ink">{c.label}<span className="ml-2 font-normal text-ink-3 md:hidden">{c.ok === true ? 'established' : c.ok === false ? 'not established' : 'not assessed'}</span></span>
                                    <span className="col-start-2 text-[14px] leading-6 text-ink-2 md:col-start-3">
                                        <span className={`hidden md:inline ${c.ok === true ? 'text-ok' : c.ok === false ? 'text-stop' : 'text-ink-3'}`}>{c.ok === true ? 'Established' : c.ok === false ? 'Not established' : 'Not assessed'}</span>
                                        {c.reason && <><span className="hidden md:inline"> — </span>{c.reason}</>}
                                    </span>
                                </li>
                            ))}
                        </ul>

                        <h3 className="section-title mt-6 border-t border-line pt-5">{report.verdict === 'CLEAR' ? 'Conditions' : 'Why the title is not certified clear'}</h3>
                        {s.conditions.length === 0 && s.checks.every(c => c.ok !== false)
                            ? <p className="mt-2 text-[14px] leading-[22px] text-ink-2">Nothing is outstanding on the documents produced.</p>
                            : (
                                <ul className="mt-3 flex flex-col gap-2">
                                    {s.checks.filter(c => c.ok === false).map(c => (
                                        <li key={c.key} className="flex gap-2.5 text-[14px] leading-[22px] text-ink"><span className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-stop" /><span><span className="font-medium">{c.label}:</span> {c.reason || 'not established'}</span></li>
                                    ))}
                                    {s.conditions.map((c, i) => (
                                        <li key={i} className="flex gap-2.5 text-[14px] leading-[22px] text-ink-2"><span className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-bar-caution" /><span>{c}</span></li>
                                    ))}
                                </ul>
                            )}
                        {/* the alerts: shown only here, never printed in the report */}
                        {s.alerts && s.alerts.length > 0 && (
                            <>
                                <h3 className="section-title mt-6 border-t border-line pt-5">Alerts</h3>
                                <ul className="mt-3 flex flex-col">
                                    {s.alerts.map((a, i) => (
                                        <li key={i} className="border-t border-line py-3 first:border-t-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className={`tag tag-${a.severity === 'LOW' ? 'ok' : a.severity === 'MODERATE' ? 'caution' : 'stop'}`}><span className="dot" />{a.severity.charAt(0) + a.severity.slice(1).toLowerCase()}</span>
                                                <span className="text-[14px] leading-6 font-medium text-ink">{a.title}</span>
                                            </div>
                                            {a.text && <p className="mt-1.5 text-[14px] leading-[22px] text-ink-2">{a.text}</p>}
                                            {a.direction && <p className="mt-1 text-[14px] leading-[22px] text-ink"><span className="font-medium">Action:</span> {a.direction}</p>}
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                        {/* the final review: internal, never printed in the report */}
                        {s.review && (s.review.note || s.review.changes.length > 0 || s.review.verify.length > 0) && (
                            <>
                                <h3 className="section-title mt-6 border-t border-line pt-5">Final review <span className="meta ml-2">internal, not printed in the report</span></h3>
                                {s.review.note && <p className="mt-2 text-[14px] leading-[22px] text-ink-2">{s.review.note}</p>}
                                {s.review.verify.length > 0 && (
                                    <>
                                        <div className="mt-3 text-[14px] leading-6 font-medium text-ink">To be verified by a person</div>
                                        <ul className="mt-1 flex flex-col gap-1.5">
                                            {s.review.verify.map((x, i) => <li key={i} className="flex gap-2.5 text-[14px] leading-[22px] text-ink"><span className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-bar-caution" /><span>{x}</span></li>)}
                                        </ul>
                                    </>
                                )}
                                {s.review.changes.length > 0 && (
                                    <>
                                        <div className="mt-4 text-[14px] leading-6 font-medium text-ink">Corrections made to the draft</div>
                                        <ul className="mt-1">
                                            {s.review.changes.map((c, i) => (
                                                <li key={i} className="border-t border-line py-2.5 text-[14px] leading-[22px] first:border-t-0">
                                                    <div className="text-ink-3 line-through">{c.from}</div>
                                                    <div className="text-ink">{c.to || '(removed)'}</div>
                                                    <div className="meta">{c.why}{c.applied ? '' : ' · not applied automatically, check by hand'}</div>
                                                </li>
                                            ))}
                                        </ul>
                                    </>
                                )}
                            </>
                        )}
                        <p className="meta mt-6">The count shows how many of the five named checks stand. It is not a score or a probability</p>
                    </>
                )}
            </section>

            <div className="mt-8 flex justify-end">
                <button className="btn btn-danger" onClick={remove} disabled={busy === 'delete'}><Trash2 size={15} strokeWidth={1.5} />{busy === 'delete' ? 'Deleting' : 'Delete report and its documents'}</button>
            </div>

            {/* report viewer */}
            {viewer && (
                <div className="fixed inset-0 z-[60] flex flex-col bg-ink/40 p-3 md:p-6" onClick={() => setViewer(null)} role="dialog" aria-modal="true" aria-label={viewer.title}>
                    <div className="rise mx-auto flex h-full w-full max-w-[1040px] flex-col overflow-hidden rounded-[14px] border border-line-strong bg-paper shadow-[0_24px_64px_rgb(0_0_0/0.3)]" onClick={e => e.stopPropagation()}>
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-3">
                            <div className="min-w-0">
                                <div className="truncate text-[15px] leading-[22px] font-medium text-ink">{report.applicant_name}</div>
                                <div className="meta">{viewer.title}</div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <ReportDownloads html={viewer.html} />
                                <button className="btn btn-ghost btn-sm !px-2" onClick={() => setViewer(null)} aria-label="Close"><X size={16} strokeWidth={1.5} /></button>
                            </div>
                        </div>
                        <iframe sandbox="allow-same-origin" srcDoc={viewer.html} className="block w-full flex-1 border-0 bg-white" title="Legal scrutiny report" />
                    </div>
                </div>
            )}
        </AppShell>
    )
}
