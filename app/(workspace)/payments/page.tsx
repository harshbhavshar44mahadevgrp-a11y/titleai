"use client"
import Link from 'next/link'
import AppShell from '@/components/AppShell'
import { useAccount, usePlanName, useReports, useCached } from '@/lib/account'
import { TIERS, FREE_REPORTS, rateFor, inr } from '@/lib/costing'
import { fmtDate } from '@/lib/labels'

interface CostRow {
    id: string; created_at: string; applicant: string; customer: string; versions: number
    cost_inr: number; costed: boolean; estimated: boolean; billing: 'paid' | 'free' | 'internal'; price_inr: number
}
interface Costing { usd_inr: number; rows: CostRow[]; error?: string }

export default function BillingPage() {
    const account = useAccount()
    const planName = usePlanName() || ''
    const reports = useReports()

    const isAdmin = !!account?.is_admin
    const plan = isAdmin ? 'Admin' : planName || 'Free'
    const status = isAdmin ? 'Unlimited reports'
        : planName ? 'Active'
            : account?.can_start === false ? 'Your free report has been used' : 'One free report available'
    const tone = isAdmin || planName ? 'tag-ok' : account?.can_start === false ? 'tag-stop' : ''

    // The statement. A report counts once, when it is first generated; revising it is free.
    // reports_used comes from the server's own count, so deleting a report does not lower it.
    const generated = Math.max(account?.reports_used ?? 0, reports?.length ?? 0)
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
    const thisMonth = (reports || []).filter(r => new Date(r.created_at) >= monthStart).length
    const free = Math.min(generated, FREE_REPORTS)
    const billable = generated - free
    const rate = rateFor(planName)
    const ready = !!account && reports !== undefined

    return (
        <AppShell title="Billing" subtitle="Your plan, what you have used and what it comes to, in rupees.">
            <div className="card mb-6 flex flex-col gap-3 px-6 py-5 md:flex-row md:items-center md:justify-between">
                <div>
                    <div className="text-[13px] leading-5 text-ink-3">Current plan</div>
                    <div className="mt-0.5 text-[20px] leading-7 font-medium text-ink">{account ? plan : '–'}</div>
                    {account?.email && <div className="meta mt-1">{account.email}</div>}
                </div>
                <div className="flex items-center gap-3 self-start md:self-auto">
                    {account && <span className={`tag ${tone}`}><span className="dot" />{status}</span>}
                    <Link href="/#plans" className="btn btn-secondary btn-sm">See plans</Link>
                </div>
            </div>

            {!isAdmin && (
                <section className="card mb-8">
                    <div className="flex items-baseline justify-between gap-4 px-6 pt-5 pb-3">
                        <h2 className="section-title">Your usage</h2>
                        <span className="text-[13px] leading-5 text-ink-3">{ready ? thisMonth + ' this month' : ''}</span>
                    </div>
                    <dl>
                        {[
                            ['Reports generated', ready ? String(generated) : '–'],
                            ['Free report' + (FREE_REPORTS > 1 ? 's' : ''), ready ? (free ? '− ' + free : '0') : '–'],
                            ['Billable reports', ready ? String(billable) : '–'],
                            ['Rate per report' + (planName ? ' · ' + planName : ''), inr(rate)],
                        ].map(([k, v]) => (
                            <div key={k} className="flex items-baseline justify-between gap-6 border-t border-line px-6 py-3">
                                <dt className="text-[14px] leading-5 text-ink-2">{k}</dt>
                                <dd className="reg text-[14px] leading-5 text-ink">{v}</dd>
                            </div>
                        ))}
                        <div className="flex items-baseline justify-between gap-6 border-t border-line-strong px-6 py-4">
                            <dt className="text-[15px] leading-[22px] font-medium text-ink">Amount</dt>
                            <dd className="reg text-[24px] leading-8 font-medium text-ink">{ready ? inr(billable * rate) : '–'}</dd>
                        </div>
                    </dl>
                    <p className="border-t border-line px-6 py-3 text-[13px] leading-5 text-ink-3">
                        Revising a report is free and is not counted. This is a statement of use at your current rate, not a tax invoice; payment is arranged with our team.
                    </p>
                </section>
            )}

            {isAdmin && <AdminCosting />}
        </AppShell>
    )
}

// Admins only: what each report cost to generate against what it is billed at. The server
// refuses this data to anyone who is not an admin (app/api/admin/costing).
function AdminCosting() {
    const data = useCached<Costing | null>('admin-costing', () =>
        fetch('/api/admin/costing').then(r => r.json()).catch(() => null))

    if (data === undefined) return <div className="card mb-8 p-6 text-[14px] leading-5 text-ink-3">Loading costing</div>
    if (!data || data.error) return <div className="note note-stop mb-8">The costing could not be loaded{data?.error ? ': ' + data.error : '.'}</div>

    const costed = data.rows.filter(r => r.costed)
    const totalCost = costed.reduce((s, r) => s + r.cost_inr, 0)
    const avg = costed.length ? totalCost / costed.length : 0
    const paid = costed.filter(r => r.billing === 'paid')
    const revenue = paid.reduce((s, r) => s + r.price_inr, 0)
    const anyEstimate = costed.some(r => r.estimated)
    const tiles = [
        { label: 'Reports costed', value: String(costed.length) },
        { label: 'AI cost, total', value: inr(totalCost) },
        { label: 'AI cost per report', value: costed.length ? inr(avg, 2) : '–' },
        { label: 'Billed, less AI cost', value: inr(revenue - totalCost) },
    ]

    return (
        <section className="mb-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
                <h2 className="section-title">Costing <span className="font-normal text-ink-3">· visible to admins only</span></h2>
                <span className="reg text-[13px] leading-5 text-ink-3">$1 = {inr(data.usd_inr, 2)}</span>
            </div>

            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {tiles.map(t => (
                    <div key={t.label} className="card px-5 py-4">
                        <dt className="text-[13px] leading-5 text-ink-3">{t.label}</dt>
                        <dd className="reg mt-1 text-[24px] leading-8 font-medium text-ink">{t.value}</dd>
                    </div>
                ))}
            </dl>

            {/* the question the price list has to answer: what is left after the AI bill */}
            <div className="card mt-4 overflow-x-auto">
                <table className="table min-w-[560px]">
                    <thead><tr><th>Plan</th><th>Price per report</th><th>AI cost per report</th><th>Profit per report</th><th>Margin</th></tr></thead>
                    <tbody>
                        {TIERS.map(t => {
                            const profit = t.price - avg
                            return (
                                <tr key={t.name}>
                                    <td className="font-medium">{t.name}</td>
                                    <td className="reg">{inr(t.price)}</td>
                                    <td className="reg text-ink-2">{costed.length ? inr(avg, 2) : '–'}</td>
                                    <td className={`reg ${costed.length && profit < 0 ? 'text-stop' : ''}`}>{costed.length ? inr(profit, 2) : '–'}</td>
                                    <td className="reg text-ink-2">{costed.length ? Math.round((profit / t.price) * 100) + '%' : '–'}</td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>

            <div className="card mt-4 overflow-x-auto">
                <table className="table min-w-[760px]">
                    <thead><tr><th>Report</th><th>Customer</th><th>Date</th><th>Versions</th><th>AI cost</th><th>Billed</th><th>Profit</th></tr></thead>
                    <tbody>
                        {data.rows.length === 0 && <tr><td colSpan={7} className="text-ink-3">No reports yet</td></tr>}
                        {data.rows.slice(0, 100).map(r => (
                            <tr key={r.id}>
                                <td className="max-w-[220px] truncate font-medium">{r.applicant}</td>
                                <td className="max-w-[220px] truncate text-ink-2">{r.customer || '—'}</td>
                                <td className="reg whitespace-nowrap text-[13px] text-ink-2">{fmtDate(r.created_at)}</td>
                                <td className="reg text-ink-2">{r.versions || '—'}</td>
                                <td className="reg whitespace-nowrap">{r.costed ? inr(r.cost_inr, 2) + (r.estimated ? ' est.' : '') : '—'}</td>
                                <td className="reg whitespace-nowrap text-ink-2">{r.billing === 'paid' ? inr(r.price_inr) : r.billing === 'free' ? 'Free report' : 'Internal'}</td>
                                <td className={`reg whitespace-nowrap ${r.costed && r.price_inr - r.cost_inr < 0 ? 'text-stop' : ''}`}>{r.costed ? inr(r.price_inr - r.cost_inr, 2) : '—'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <p className="mt-3 text-[13px] leading-5 text-ink-3">
                AI cost covers every stored version of a report, revisions included (the last five are kept).
                {anyEstimate && ' “est.” marks reports generated before per-model costs were recorded: they are priced at the dearest model’s rate, so the true cost is no higher.'}
                {data.rows.length > 100 && ' Showing the latest 100 reports; the totals cover all of them.'}
            </p>
        </section>
    )
}
