"use client"
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, Loader2, Clock, AlertTriangle, Plus, Printer, X, FolderOpen, RotateCcw } from 'lucide-react'
import AppShell from '@/components/AppShell'
import { generations, useGenerations, MAX_RUNNING, type Job } from '@/lib/generations'

const PHASES = [
    { title: 'Preparing pages', desc: 'Every page of every file is rendered for reading' },
    { title: 'Reading the documents', desc: 'Deeds, the EC and the revenue record, page by page' },
    { title: 'Writing the report', desc: 'Title chain, encumbrances, opinion and verdict' },
]

export default function GenerationsPage() {
    const jobs = useGenerations()
    const [viewer, setViewer] = useState<Job | null>(null)

    // Looking at this page counts as having seen what finished: the menu row can then disappear.
    useEffect(() => { generations.markSeen() }, [jobs])
    useEffect(() => {
        if (!viewer) return
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setViewer(null) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [viewer])

    const running = jobs.filter(j => j.status === 'running').length
    const queued = jobs.filter(j => j.status === 'queued')
    const print = (html: string) => { const w = window.open('', '_blank'); if (w) { w.document.write(html); w.document.close(); setTimeout(() => w.print(), 800) } }

    return (
        <AppShell title="Generations" width="max-w-[880px]"
            subtitle={jobs.length === 0 ? 'Reports being generated appear here.'
                : running + queued.length > 0 ? `${running} generating${queued.length ? ', ' + queued.length + ' waiting' : ''}. Up to ${MAX_RUNNING} run at once. Keep this tab open until they finish.`
                    : 'Nothing is generating now.'}
            actions={<Link href="/upload" className="btn btn-primary"><Plus size={16} strokeWidth={1.5} />New report</Link>}>

            {jobs.length === 0 && (
                <div className="card flex flex-col items-center px-6 py-16 text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-raised text-ink-3"><Clock size={20} strokeWidth={1.5} /></span>
                    <h2 className="mt-5 text-[17px] leading-6 font-medium text-ink">Nothing in the queue</h2>
                    <p className="mt-1.5 max-w-[42ch] text-[14px] leading-[22px] text-ink-2">Start a report and it will appear here while it is generated. Finished reports are in My reports.</p>
                    <Link href="/reports" className="btn btn-secondary mt-6">My reports</Link>
                </div>
            )}

            <ul className="flex flex-col gap-3">
                {jobs.map(j => (
                    <li key={j.id} className="card p-5">
                        <div className="flex items-start gap-4">
                            <span className={`mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-full ${j.status === 'done' ? 'bg-seal text-on-seal' : j.status === 'error' ? 'bg-stop-soft text-stop' : j.status === 'running' ? 'bg-seal-soft text-seal' : 'bg-raised text-ink-3'}`}>
                                {j.status === 'done' ? <Check size={16} strokeWidth={2.5} /> : j.status === 'error' ? <AlertTriangle size={15} strokeWidth={1.75} /> : j.status === 'running' ? <Loader2 size={16} strokeWidth={1.75} className="spin" /> : <Clock size={15} strokeWidth={1.75} />}
                            </span>
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                    <h2 className="truncate text-[16px] leading-6 font-medium text-ink">{j.label}</h2>
                                    <span className="text-[13px] leading-5 text-ink-3">{j.caseLabel}{j.isRevision ? ' · revision' : ''} · {j.fileCount} {j.fileCount === 1 ? 'document' : 'documents'}</span>
                                </div>

                                {j.status === 'queued' && <p className="mt-1 text-[14px] leading-[22px] text-ink-2">Waiting for its turn. It starts when one of the reports above it finishes.</p>}

                                {j.status === 'running' && (
                                    <ol className="mt-3 flex flex-col gap-1">
                                        {PHASES.map((p, i) => {
                                            const done = i < j.step, on = i === j.step
                                            return (
                                                <li key={p.title} className={`flex items-start gap-2.5 rounded-lg px-2.5 py-2 ${on ? 'bg-raised' : ''}`}>
                                                    <span className={`mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border ${done ? 'border-seal bg-seal text-on-seal' : on ? 'border-seal text-seal' : 'border-line-strong text-ink-3'}`}>
                                                        {done ? <Check size={10} strokeWidth={3} /> : <span className="reg text-[9px] leading-none">{i + 1}</span>}
                                                    </span>
                                                    <span className="min-w-0">
                                                        <span className={`block text-[13.5px] leading-5 ${on || done ? 'text-ink' : 'text-ink-3'}`}>{p.title}</span>
                                                        {on && <span className="block text-[13px] leading-5 text-ink-3">{j.progress || p.desc}</span>}
                                                    </span>
                                                </li>
                                            )
                                        })}
                                    </ol>
                                )}

                                {j.status === 'done' && (
                                    <>
                                        <p className="mt-1 text-[14px] leading-[22px] text-ink-2">{j.reportId ? `The report is ready${j.version > 1 ? ' (version ' + j.version + ')' : ''} and saved to My reports.` : 'The report is ready, but it could not be saved. Print it or save it as a PDF now.'}</p>
                                        {j.notes.length > 0 && (
                                            <div className="note note-caution mt-3">
                                                <ul className="list-disc space-y-1 pl-5">{j.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                                            </div>
                                        )}
                                    </>
                                )}

                                {j.status === 'error' && <div className="note note-stop mt-2 break-words">{j.error}</div>}

                                <div className="mt-4 flex flex-wrap items-center gap-2">
                                    {j.status === 'done' && j.reportId && <Link href={'/reports/' + j.reportId} onClick={() => generations.dismiss(j.id)} className="btn btn-accent btn-sm"><FolderOpen size={14} strokeWidth={1.5} />Open the report</Link>}
                                    {j.status === 'done' && !j.reportId && j.html && <button className="btn btn-accent btn-sm" onClick={() => setViewer(j)}><Printer size={14} strokeWidth={1.5} />Open and print</button>}
                                    {j.status === 'error' && j.needsPlan && <Link href="/plans" className="btn btn-accent btn-sm">View plans</Link>}
                                    {j.status === 'error' && j.needsLogin && <Link href="/login?next=/generations" className="btn btn-accent btn-sm">Sign in</Link>}
                                    {j.status === 'error' && !j.needsPlan && <button className="btn btn-secondary btn-sm" onClick={() => generations.retry(j.id)}><RotateCcw size={14} strokeWidth={1.5} />Try again</button>}
                                    {j.status !== 'running' && <button className="btn btn-ghost btn-sm" onClick={() => generations.dismiss(j.id)}>{j.status === 'queued' ? 'Remove from queue' : 'Dismiss'}</button>}
                                </div>
                            </div>
                        </div>
                    </li>
                ))}
            </ul>

            {viewer && (
                <div className="fixed inset-0 z-[60] flex flex-col bg-ink/40 p-3 md:p-6" onClick={() => setViewer(null)} role="dialog" aria-modal="true" aria-label={'Report for ' + viewer.label}>
                    <div className="rise mx-auto flex h-full w-full max-w-[1040px] flex-col overflow-hidden rounded-[14px] border border-line-strong bg-paper shadow-[0_24px_64px_rgb(0_0_0/0.3)]" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
                            <div className="truncate text-[15px] leading-[22px] font-medium text-ink">{viewer.label}</div>
                            <div className="flex flex-none items-center gap-2">
                                <button className="btn btn-secondary btn-sm" onClick={() => print(viewer.html)}><Printer size={14} strokeWidth={1.5} />Print or save as PDF</button>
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
