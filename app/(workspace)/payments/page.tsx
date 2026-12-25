"use client"
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import AppShell from '@/components/AppShell'
import { useAccount, usePlanName, useReports, useCached, sessionUser } from '@/lib/account'
import { supabase } from '@/lib/supabase'
import { versionUsd, inr, USD_INR, type StoredUsage } from '@/lib/costing'
import { CASE_LABELS, fmtDate } from '@/lib/labels'

const EYEBROW = 'flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em]'

// The AI cost of each of the user's own reports: every stored version (revisions included),
// summed. Row Level Security returns only the caller's versions.
type Cost = { usd: number; versions: number; estimated: boolean }
const useMyCosts = () => useCached<Record<string, Cost>>('my-ai-costs', async () => {
    const user = await sessionUser()
    if (!user) return {}
    const { data, error } = await supabase.from('report_versions').select('report_id, usage').eq('user_id', user.id)
    if (error) throw error
    const out: Record<string, Cost> = {}
    for (const v of data || []) {
        const c = versionUsd(v.usage as StoredUsage | null)
        const cur = out[v.report_id] || { usd: 0, versions: 0, estimated: false }
        out[v.report_id] = { usd: cur.usd + c.usd, versions: cur.versions + 1, estimated: cur.estimated || c.estimated }
    }
    return out
})

export default function BillingPage() {
    const account = useAccount()
    const planName = usePlanName() || ''
    const reports = useReports()
    const costs = useMyCosts()

    const isAdmin = !!account?.is_admin
    const plan = isAdmin ? 'Admin' : planName || 'No plan'
    const status = isAdmin ? 'Unlimited reports'
        : account?.suspended ? 'Account paused'
            : (account?.remaining ?? 0) + ' of ' + (account?.allowance ?? 0) + ' reports left'

    const ready = reports !== undefined && costs !== undefined
    const rows = (reports || []).map(r => ({ r, c: costs?.[r.id] }))
    const costed = rows.filter(x => x.c && x.c.usd > 0)
    const totalInr = costed.reduce((s, x) => s + x.c!.usd * USD_INR, 0)
    const avgInr = costed.length ? totalInr / costed.length : 0
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
    const monthInr = costed.filter(x => new Date(x.r.created_at) >= monthStart).reduce((s, x) => s + x.c!.usd * USD_INR, 0)
    const anyEstimate = costed.some(x => x.c!.estimated)

    return (
        <AppShell title="Billing" subtitle="Your membership, and what each of your reports used in AI, in rupees.">
            {/* the membership, as a docket */}
            <div className="rise mb-10 flex flex-col gap-6 overflow-hidden rounded-2xl bg-luxury-espresso-dark px-7 py-7 text-luxury-bg shadow-luxury md:flex-row md:items-end md:justify-between md:px-9">
                <div>
                    <div className={EYEBROW + ' text-luxury-gold-bright'}><span className="h-px w-8 bg-luxury-gold-bright/60" />Membership</div>
                    <div className="mt-3 font-serif text-[52px] font-semibold leading-none">{account ? plan : '–'}</div>
                    {account?.email && <div className="mt-3 font-mono text-[12px] text-luxury-beige/70">{account.email}</div>}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                    {account && <span className="rounded-full border border-luxury-gold-bright/40 px-3 py-1.5 font-mono text-[11px] text-luxury-gold-bright">{status}</span>}
                    <Link href="/plans" className="group inline-flex items-center gap-2 rounded-md bg-luxury-bg px-5 py-3 text-[13px] font-semibold text-luxury-espresso-dark transition-colors hover:bg-white">
                        See plans <ArrowUpRight size={15} strokeWidth={1.75} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </Link>
                </div>
            </div>

            {/* the figures */}
            <dl className="rise-2 mb-10 grid grid-cols-2 border-t border-luxury-espresso lg:grid-cols-4">
                {[
                    { label: 'Reports', value: ready ? String(rows.length) : '–' },
                    { label: 'AI usage, total', value: ready ? inr(totalInr) : '–' },
                    { label: 'This month', value: ready ? inr(monthInr) : '–' },
                    { label: 'Per report, average', value: ready && costed.length ? inr(avgInr) : '–' },
                ].map(t => (
                    <div key={t.label} className="border-b border-line py-6 pr-6 lg:border-b-0 lg:border-r lg:px-7 lg:first:pl-0 lg:last:border-r-0">
                        <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-seal-deep">{t.label}</dt>
                        <dd className="mt-3 font-serif text-[44px] font-semibold leading-none text-ink tabular-nums">{t.value}</dd>
                    </div>
                ))}
            </dl>

            {/* one line per report */}
            <section className="rise-3 relative overflow-hidden rounded-sm border border-luxury-espresso/15 bg-[#FFFDF8] bg-[repeating-linear-gradient(transparent_0_31px,rgba(140,115,82,0.06)_31px_32px)] px-7 py-8 shadow-[0_30px_60px_-30px_rgba(38,30,20,0.35)] md:px-10">
                <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-double border-luxury-espresso/40 pb-4">
                    <div>
                        <div className="font-mono text-[10px] tracking-[0.3em] text-seal-deep">TITLEMATRIX · STATEMENT OF USAGE</div>
                        <h2 className="mt-1 font-serif text-[34px] font-semibold leading-tight text-ink">Your reports</h2>
                    </div>
                    <div className="font-mono text-[11px] text-ink-3">$1 = {inr(USD_INR, 2)}</div>
                </div>

                {!ready ? <p className="py-6 text-[14px] text-ink-3">Loading</p> : rows.length === 0 ? (
                    <p className="py-6 text-[14px] text-ink-3">You have not generated a report yet.</p>
                ) : (
                    <table className="mt-2 w-full text-[14px]">
                        <thead>
                            <tr className="text-left font-mono text-[10px] uppercase tracking-[0.2em] text-seal-deep">
                                <th className="py-3 pr-4 font-medium">Date</th>
                                <th className="py-3 pr-4 font-medium">Report</th>
                                <th className="hidden py-3 pr-4 font-medium md:table-cell">Case type</th>
                                <th className="hidden py-3 pr-4 font-medium sm:table-cell">Versions</th>
                                <th className="py-3 text-right font-medium">AI usage</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(({ r, c }) => (
                                <tr key={r.id} className="border-t border-dotted border-luxury-espresso/20">
                                    <td className="whitespace-nowrap py-3 pr-4 font-mono text-[12px] text-ink-3">{fmtDate(r.created_at)}</td>
                                    <td className="max-w-[260px] truncate py-3 pr-4 font-medium text-ink">
                                        <Link href={'/reports/' + r.id} className="hover:underline hover:decoration-seal/40 hover:underline-offset-4">{r.applicant_name || 'Unknown'}</Link>
                                    </td>
                                    <td className="hidden py-3 pr-4 text-ink-2 md:table-cell">{CASE_LABELS[r.case_type] || r.case_type}</td>
                                    <td className="hidden py-3 pr-4 font-mono text-ink-2 sm:table-cell">{c?.versions || '—'}</td>
                                    <td className="whitespace-nowrap py-3 text-right font-mono text-ink">{c && c.usd > 0 ? inr(c.usd * USD_INR, 2) + (c.estimated ? ' est.' : '') : '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}

                <div className="mt-4 ml-auto flex max-w-[380px] items-baseline justify-between gap-6 border-t-2 border-double border-luxury-espresso/40 pt-3">
                    <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink">Total AI usage</span>
                    <span className="font-serif text-[40px] font-semibold leading-none text-ink">{ready ? inr(totalInr, 2) : '–'}</span>
                </div>

                <p className="mt-8 border-t border-luxury-espresso/20 pt-4 text-[12px] leading-5 text-ink-3">
                    AI usage is what the AI models cost to read your documents and write each report, revisions included (the last five versions are kept).
                    {anyEstimate && ' “est.” marks reports from before exact costs were recorded: they are priced at the dearest model’s rate, so the true figure is no higher.'}
                </p>
            </section>
        </AppShell>
    )
}
