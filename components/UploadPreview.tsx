import { Check, FileText, Building2 } from 'lucide-react'

// A still of the real "New report" screen, built from the same parts the app uses — so the landing
// page shows the product itself rather than a drawing of one. Not interactive.
const FILES = [
    { name: 'EC 2011-2026.pdf', meta: '640 KB · read as the Encumbrance Certificate', tag: 'Encumbrance Certificate (EC)', key: true },
    { name: '7-12 and mutation entries.pdf', meta: '3.1 MB · read by the Revenue Record reader', tag: 'Revenue record', key: true },
    { name: 'Sale Deed 6704.pdf', meta: '2.4 MB · 18 pages', tag: 'Sale deed', key: false },
    { name: 'Agreement for Sale - Flat 401.pdf', meta: '1.8 MB · 24 pages', tag: 'Agreement for sale or allotment', key: false },
]
const READY = ['4 documents added', 'EC added', 'Revenue record added', 'Case details complete']

export default function UploadPreview() {
    return (
        <div className="pointer-events-none select-none overflow-hidden rounded-[14px] border border-line-strong bg-paper shadow-[0_1px_2px_rgb(0_0_0/0.05),0_16px_40px_rgb(0_0_0/0.08)]" aria-hidden="true">
            <div className="flex items-center justify-between border-b border-line bg-paper-deep px-5 py-3">
                <span className="text-[13px] leading-5 font-medium text-ink">New report</span>
                <span className="meta">titlematrixai.in/upload</span>
            </div>
            <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-[minmax(0,1fr)_200px]">
                <div className="card p-4">
                    <div className="flex items-baseline justify-between">
                        <span className="text-[13px] leading-5 font-medium text-ink">Documents</span>
                        <span className="meta">4 files</span>
                    </div>
                    <ul className="mt-2">
                        {FILES.map(f => (
                            <li key={f.name} className="flex flex-col gap-2 border-t border-line py-2.5 first:border-t-0">
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <FileText size={14} strokeWidth={1.5} className="flex-none text-ink-3" />
                                    <div className="min-w-0">
                                        <div className="truncate text-[13px] leading-5 text-ink">{f.name}</div>
                                        <div className="truncate font-mono text-[10.5px] leading-4 text-ink-3">{f.meta}</div>
                                    </div>
                                </div>
                                <span className={`self-start whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] leading-4 ${f.key ? 'border-seal/30 bg-seal-soft font-medium text-seal' : 'border-line-strong bg-sheet text-ink-2'}`}>{f.tag}</span>
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="card flex flex-col p-4">
                    <div className="flex items-center gap-2.5">
                        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-seal-soft text-seal"><Building2 size={14} strokeWidth={1.5} /></span>
                        <div className="min-w-0">
                            <div className="text-[10.5px] leading-4 text-ink-3">Case type</div>
                            <div className="truncate text-[12.5px] leading-4 font-medium text-ink">Builder purchase</div>
                        </div>
                    </div>
                    <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
                        {READY.map(r => (
                            <li key={r} className="flex items-center gap-2 text-[12px] leading-4 text-ink">
                                <span className="flex h-3.5 w-3.5 flex-none items-center justify-center rounded-full bg-seal text-on-seal"><Check size={9} strokeWidth={3} /></span>{r}
                            </li>
                        ))}
                    </ul>
                    <div className="mt-4 flex h-9 items-center justify-center rounded-lg bg-seal text-[13px] font-medium text-on-seal md:mt-auto">Generate report</div>
                </div>
            </div>
        </div>
    )
}
