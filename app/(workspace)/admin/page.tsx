"use client"
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Ban, Check, Loader2, Plus, RefreshCw, Search, ShieldCheck, ShieldOff, Trash2, X } from 'lucide-react'
import AppShell from '@/components/AppShell'
import { MODEL_OPTIONS, inr, rateFor, type Tier } from '@/lib/costing'
import { CASE_LABELS, fmtDate } from '@/lib/labels'

// ── what /api/admin/data returns ──────────────────────────────────────────────────────
interface Pack { id: string; user_id: string; reports: number; price_per_report: number; plan_name: string | null; note: string | null; created_at: string; created_by: string | null }
interface Customer {
    id: string; email: string; name: string; created_at: string; last_sign_in_at: string | null; is_admin: boolean
    plan_name: string | null; suspended: boolean; read_model: string | null; write_model: string | null; scan_model: string | null
    allowance: number; used: number; remaining: number; reports: number
    revenue_inr: number; cost_inr: number; profit_inr: number; last_report_at: string | null; packs: Pack[]
}
interface ReportRow { id: string; user_id: string; customer: string; applicant: string; case_type: string; created_at: string; verdict: string; versions: number; cost_inr: number; estimated: boolean }
interface LogRow { at: string; admin_email: string; action: string; target: string; detail: Record<string, unknown> | null }
interface Data {
    usd_inr: number; tiers: Tier[]; customers: Customer[]; reports: ReportRow[]; admins: string[]; log: LogRow[]
    defaults: { read: string; write: string; scan: string }; error?: string
}

const TABS = ['Overview', 'Customers', 'Reports', 'Prices', 'Admins'] as const
type Tab = (typeof TABS)[number]
const EYEBROW = 'flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em]'
const modelLabel = (id: string | null | undefined) => MODEL_OPTIONS.find(m => m.id === id)?.label || id || '—'
const ACTION_LABEL: Record<string, string> = {
    set_plan: 'Changed plan', add_pack: 'Added pack', set_suspended: 'Changed access', set_models: 'Changed models',
    set_admin: 'Changed admin', save_tier: 'Saved price', delete_tier: 'Removed price',
}

export default function AdminPage() {
    const [data, setData] = useState<Data | null>(null)
    const [loadError, setLoadError] = useState('')
    const [tab, setTab] = useState<Tab>('Overview')
    const [openId, setOpenId] = useState<string | null>(null)
    const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null)

    const load = useCallback(async () => {
        const r = await fetch('/api/admin/data', { cache: 'no-store' }).catch(() => null)
        const j = r ? await r.json().catch(() => null) : null
        if (!r || !r.ok || !j) { setLoadError(j?.error || 'The admin data could not be loaded.'); return }
        setLoadError(''); setData(j)
    }, [])
    // eslint-disable-next-line react-hooks/set-state-in-effect
    useEffect(() => { load() }, [load])

    // One admin action, then fresh data. Returns true when it was accepted.
    const act = useCallback(async (action: string, payload: Record<string, unknown>, done: string) => {
        const r = await fetch('/api/admin/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...payload }) }).catch(() => null)
        const j = r ? await r.json().catch(() => ({})) : {}
        if (!r || !r.ok) { setToast({ ok: false, text: j.error || 'That did not work. Please try again.' }); return false }
        setToast({ ok: true, text: done })
        await load()
        return true
    }, [load])
    useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t) }, [toast])

    const open = data?.customers.find(c => c.id === openId) || null

    return (
        <AppShell title="Admin panel" width="max-w-[1280px]" subtitle="Customers, prepaid packs, plans, AI models and prices. Every change is logged."
            actions={<button className="btn btn-secondary" onClick={() => { setData(null); load() }}><RefreshCw size={15} strokeWidth={1.5} />Refresh</button>}>

            {/* tabs */}
            <div className="mb-8 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
                {TABS.map(t => (
                    <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                        className={`relative -mb-px cursor-pointer whitespace-nowrap px-4 py-3 text-[14px] font-medium transition-colors ${tab === t ? 'text-ink' : 'text-ink-3 hover:text-ink'}`}>
                        {t}
                        {tab === t && <span className="absolute inset-x-4 -bottom-px h-[2px] bg-luxury-espresso" />}
                    </button>
                ))}
            </div>

            {loadError ? <div className="note note-stop">{loadError}</div>
                : !data ? <div className="flex items-center gap-3 py-16 text-ink-3"><Loader2 size={18} className="spin" />Loading the admin data</div>
                    : (
                        <>
                            {tab === 'Overview' && <Overview data={data} onOpen={id => { setOpenId(id); setTab('Customers') }} />}
                            {tab === 'Customers' && <Customers data={data} onOpen={setOpenId} />}
                            {tab === 'Reports' && <Reports data={data} />}
                            {tab === 'Prices' && <Prices tiers={data.tiers} act={act} />}
                            {tab === 'Admins' && <Admins data={data} act={act} />}
                        </>
                    )}

            {open && data && <Manage c={open} data={data} act={act} onClose={() => setOpenId(null)} />}

            {toast && (
                <div role="status" className={`fixed bottom-6 left-1/2 z-[10001] flex -translate-x-1/2 items-center gap-2.5 rounded-full px-5 py-3 text-[13px] font-medium shadow-luxury-hover ${toast.ok ? 'bg-luxury-espresso-dark text-luxury-bg' : 'bg-stop text-white'}`}>
                    {toast.ok ? <Check size={15} strokeWidth={2.5} className="text-luxury-gold-bright" /> : <X size={15} strokeWidth={2.5} />}{toast.text}
                </div>
            )}
        </AppShell>
    )
}

// ── shared bits ───────────────────────────────────────────────────────────────────────
function Figures({ items }: { items: { label: string; value: string; note?: string; tone?: 'ok' | 'stop' }[] }) {
    return (
        <dl className={`grid grid-cols-2 border-t border-luxury-espresso md:grid-cols-3 ${items.length > 4 ? 'xl:grid-cols-6' : 'xl:grid-cols-4'}`}>
            {items.map(t => (
                <div key={t.label} className="border-b border-r border-line py-6 pr-5 pl-5 first:pl-0 xl:border-b-0 xl:last:border-r-0">
                    <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-seal-deep">{t.label}</dt>
                    <dd className={`mt-3 font-serif text-[36px] font-semibold leading-none tabular-nums ${t.tone === 'stop' ? 'text-stop' : t.tone === 'ok' ? 'text-ok' : 'text-ink'}`}>{t.value}</dd>
                    {t.note && <dd className="mt-2 text-[12px] leading-4 text-ink-3">{t.note}</dd>}
                </div>
            ))}
        </dl>
    )
}

function Panel({ eyebrow, title, children, right }: { eyebrow: string; title: React.ReactNode; children: React.ReactNode; right?: React.ReactNode }) {
    return (
        <section className="overflow-hidden rounded-2xl border border-line bg-card shadow-luxury">
            <div className="flex flex-wrap items-end justify-between gap-3 px-6 pt-6 pb-4">
                <div>
                    <div className={EYEBROW + ' text-seal-deep'}><span className="h-px w-8 bg-seal" />{eyebrow}</div>
                    <h2 className="mt-2 font-serif text-[26px] font-semibold leading-tight text-ink">{title}</h2>
                </div>
                {right}
            </div>
            {children}
        </section>
    )
}

const Status = ({ c }: { c: Customer }) => c.is_admin ? <span className="tag tag-ok">Admin</span>
    : c.suspended ? <span className="tag tag-stop">Paused</span>
        : c.remaining === 0 ? <span className="tag tag-caution">No reports left</span>
            : <span className="tag">Active</span>

function Remaining({ c }: { c: Customer }) {
    if (c.is_admin) return <span className="font-mono text-[12px] text-ink-3">Unlimited</span>
    const pct = c.allowance ? Math.min(100, (c.used / c.allowance) * 100) : 0
    return (
        <span className="flex min-w-[110px] flex-col gap-1.5">
            <span className="font-mono text-[12px] text-ink"><b className="text-[14px]">{c.remaining}</b> <span className="text-ink-3">of {c.allowance} left</span></span>
            <span className="h-1 overflow-hidden rounded-full bg-raised"><span className={`block h-full ${c.remaining === 0 ? 'bg-stop' : 'bg-seal'}`} style={{ width: pct + '%' }} /></span>
        </span>
    )
}

// ── Overview ──────────────────────────────────────────────────────────────────────────
function Overview({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
    const customers = data.customers.filter(c => !c.is_admin)
    const revenue = data.customers.reduce((s, c) => s + c.revenue_inr, 0)
    const cost = data.customers.reduce((s, c) => s + c.cost_inr, 0)
    const costed = data.reports.filter(r => r.cost_inr > 0)
    const avg = costed.length ? costed.reduce((s, r) => s + r.cost_inr, 0) / costed.length : 0
    const profit = revenue - cost
    const sold = data.customers.reduce((s, c) => s + c.packs.reduce((x, p) => x + Math.max(0, p.reports), 0), 0)
    const top = [...customers].sort((a, b) => b.profit_inr - a.profit_inr).slice(0, 6)

    return (
        <div className="flex flex-col gap-10">
            <Figures items={[
                { label: 'Customers', value: String(customers.length), note: customers.filter(c => c.plan_name).length + ' on a plan' },
                { label: 'Reports', value: String(data.reports.length), note: sold + ' prepaid reports sold' },
                { label: 'Revenue', value: inr(revenue), note: 'from prepaid packs' },
                { label: 'AI cost', value: inr(cost), note: costed.length ? inr(avg) + ' per report' : 'no reports costed yet' },
                { label: 'Profit', value: inr(profit), tone: profit < 0 ? 'stop' : 'ok' },
                { label: 'Margin', value: revenue ? Math.round((profit / revenue) * 100) + '%' : '–', tone: profit < 0 ? 'stop' : undefined },
            ]} />

            <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <Panel eyebrow="Price list" title={<>Margin <em className="font-medium text-seal">by plan</em></>}
                    right={<span className="font-mono text-[11px] text-ink-3">at {inr(avg, 2)} average AI cost</span>}>
                    <div className="overflow-x-auto">
                        <table className="table min-w-[520px]">
                            <thead><tr><th>Plan</th><th>Price</th><th>Profit / report</th><th>Margin</th></tr></thead>
                            <tbody>
                                {data.tiers.map(t => {
                                    const p = t.price - avg, pct = t.price ? Math.round((p / t.price) * 100) : 0
                                    return (
                                        <tr key={t.name}>
                                            <td className="font-serif text-[18px] font-semibold">{t.name}</td>
                                            <td className="reg">{inr(t.price)}</td>
                                            <td className={`reg ${costed.length ? (p < 0 ? 'text-stop' : 'text-ok') : 'text-ink-3'}`}>{costed.length ? inr(p, 2) : '–'}</td>
                                            <td>{costed.length ? (
                                                <span className="flex items-center gap-3">
                                                    <span className="h-1.5 w-20 overflow-hidden rounded-full bg-raised"><span className={`block h-full ${pct < 0 ? 'bg-stop' : 'bg-seal'}`} style={{ width: Math.min(100, Math.abs(pct)) + '%' }} /></span>
                                                    <span className="reg text-ink-2">{pct}%</span>
                                                </span>) : '–'}</td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                </Panel>

                <Panel eyebrow="Log" title={<>Recent <em className="font-medium text-seal">admin actions</em></>}>
                    <LogList rows={data.log.slice(0, 8)} customers={data.customers} />
                </Panel>
            </div>

            <Panel eyebrow="Customers" title={<>Most <em className="font-medium text-seal">profitable</em></>}>
                <CustomerTable rows={top} onOpen={onOpen} />
            </Panel>
        </div>
    )
}

function LogList({ rows, customers }: { rows: LogRow[]; customers: Customer[] }) {
    const who = (t: string) => customers.find(c => c.id === t)?.email || t
    if (!rows.length) return <p className="px-6 pb-6 text-[14px] text-ink-3">No admin actions yet.</p>
    return (
        <ul className="border-t border-line">
            {rows.map((l, i) => (
                <li key={i} className="flex items-start gap-3 border-b border-dotted border-luxury-espresso/20 px-6 py-3 last:border-b-0">
                    <span className="mt-1.5 h-1.5 w-1.5 flex-none rounded-full bg-seal" />
                    <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-5 text-ink"><b className="font-semibold">{ACTION_LABEL[l.action] || l.action}</b> · <span className="text-ink-2">{who(l.target)}</span></span>
                        <span className="block truncate font-mono text-[11px] leading-4 text-ink-3">{l.detail ? Object.entries(l.detail).map(([k, v]) => k + ': ' + (v ?? '—')).join(' · ') : ''}</span>
                    </span>
                    <span className="flex-none text-right font-mono text-[11px] leading-4 text-ink-3">{fmtDate(l.at)}<br />{l.admin_email?.split('@')[0]}</span>
                </li>
            ))}
        </ul>
    )
}

// ── Customers ─────────────────────────────────────────────────────────────────────────
function CustomerTable({ rows, onOpen }: { rows: Customer[]; onOpen: (id: string) => void }) {
    return (
        <div className="overflow-x-auto">
            <table className="table min-w-[980px]">
                <thead><tr><th>Customer</th><th>Plan</th><th>Reports</th><th>AI cost</th><th>Revenue</th><th>Profit</th><th>Status</th><th /></tr></thead>
                <tbody>
                    {rows.length === 0 && <tr><td colSpan={8} className="text-ink-3">No customers match.</td></tr>}
                    {rows.map(c => (
                        <tr key={c.id} className="cursor-pointer" onClick={() => onOpen(c.id)}>
                            <td className="max-w-[260px]">
                                <div className="truncate font-medium">{c.email}</div>
                                <div className="truncate font-mono text-[11px] text-ink-3">{c.name || 'joined ' + fmtDate(c.created_at)}</div>
                            </td>
                            <td>{c.is_admin ? <span className="text-ink-3">—</span> : c.plan_name ? <span className="font-serif text-[17px] font-semibold">{c.plan_name}</span> : <span className="text-ink-3">Free</span>}</td>
                            <td><Remaining c={c} /></td>
                            <td className="reg whitespace-nowrap">{inr(c.cost_inr)}</td>
                            <td className="reg whitespace-nowrap">{inr(c.revenue_inr)}</td>
                            <td className={`reg whitespace-nowrap ${c.profit_inr < 0 ? 'text-stop' : 'text-ok'}`}>{inr(c.profit_inr)}</td>
                            <td><Status c={c} /></td>
                            <td><span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.15em] text-seal-deep">Manage<ArrowUpRight size={13} /></span></td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

function Customers({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
    const [q, setQ] = useState('')
    const [filter, setFilter] = useState<'all' | 'plan' | 'empty' | 'paused' | 'admins'>('all')
    const rows = useMemo(() => data.customers.filter(c => {
        if (q && !(c.email + ' ' + c.name).toLowerCase().includes(q.toLowerCase())) return false
        if (filter === 'plan') return !!c.plan_name && !c.is_admin
        if (filter === 'empty') return !c.is_admin && c.remaining === 0
        if (filter === 'paused') return c.suspended
        if (filter === 'admins') return c.is_admin
        return true
    }), [data.customers, q, filter])

    return (
        <Panel eyebrow={data.customers.length + ' accounts'} title={<>Every <em className="font-medium text-seal">customer</em></>}
            right={
                <div className="flex flex-wrap items-center gap-2">
                    <label className="relative">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                        <input className="field !h-10 !w-[240px] !pl-9 text-[14px]" placeholder="Search email or name" value={q} onChange={e => setQ(e.target.value)} />
                    </label>
                    <select className="field !h-10 !w-auto cursor-pointer text-[14px]" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
                        <option value="all">All</option><option value="plan">On a plan</option><option value="empty">No reports left</option>
                        <option value="paused">Paused</option><option value="admins">Admins</option>
                    </select>
                </div>
            }>
            <CustomerTable rows={rows} onOpen={onOpen} />
        </Panel>
    )
}

// ── the manage drawer: everything an admin can do to one customer ─────────────────────
function Manage({ c, data, act, onClose }: { c: Customer; data: Data; act: (a: string, p: Record<string, unknown>, done: string) => Promise<boolean>; onClose: () => void }) {
    const [plan, setPlan] = useState(c.plan_name || '')
    const [packPlan, setPackPlan] = useState(c.plan_name || data.tiers[0]?.name || '')
    const [packReports, setPackReports] = useState('25')
    const [packPrice, setPackPrice] = useState(String(rateFor(c.plan_name || data.tiers[0]?.name, data.tiers)))
    const [packNote, setPackNote] = useState('')
    const [models, setModels] = useState({ read: c.read_model || '', write: c.write_model || '', scan: c.scan_model || '' })
    const [busy, setBusy] = useState('')
    const reports = data.reports.filter(r => r.user_id === c.id)
    const avg = reports.filter(r => r.cost_inr > 0).reduce((s, r, _, a) => s + r.cost_inr / a.length, 0)
    const n = Number(packReports) || 0, price = Number(packPrice) || 0

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [onClose])

    const run = async (key: string, a: string, p: Record<string, unknown>, done: string) => { setBusy(key); await act(a, { user_id: c.id, ...p }, done); setBusy('') }

    return (
        <div className="fixed inset-0 z-[10000] flex justify-end" role="dialog" aria-modal="true" aria-label={'Manage ' + c.email}>
            <div className="absolute inset-0 bg-luxury-espresso-dark/50 backdrop-blur-sm" onClick={onClose} />
            <aside className="rise relative flex h-full w-full max-w-[640px] flex-col overflow-y-auto bg-paper shadow-2xl">
                {/* who */}
                <div className="sticky top-0 z-10 bg-luxury-espresso-dark px-7 py-6 text-luxury-bg">
                    <button onClick={onClose} aria-label="Close" className="absolute right-5 top-5 rounded-full p-2 text-luxury-beige/70 transition-colors hover:bg-white/10 hover:text-white"><X size={18} /></button>
                    <div className={EYEBROW + ' text-luxury-gold-bright'}><span className="h-px w-8 bg-luxury-gold-bright/60" />{c.is_admin ? 'Admin' : c.plan_name || 'Free'} · {c.suspended ? 'paused' : 'active'}</div>
                    <div className="mt-2 truncate pr-10 font-serif text-[30px] font-semibold leading-tight">{c.email}</div>
                    <div className="mt-1 font-mono text-[11px] text-luxury-beige/60">joined {fmtDate(c.created_at)}{c.last_sign_in_at ? ' · last sign-in ' + fmtDate(c.last_sign_in_at) : ''}</div>
                    <dl className="mt-5 grid grid-cols-4 gap-3 border-t border-white/15 pt-4">
                        {[['Left', c.is_admin ? '∞' : String(c.remaining)], ['Used', String(c.used)], ['Revenue', inr(c.revenue_inr)], ['Profit', inr(c.profit_inr)]].map(([k, v]) => (
                            <div key={k}><dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-luxury-gold-bright/90">{k}</dt><dd className="mt-1 font-serif text-[24px] font-semibold leading-none">{v}</dd></div>
                        ))}
                    </dl>
                </div>

                <div className="flex flex-col gap-6 p-7">
                    {/* plan */}
                    <Block n="01" title="Plan" note="Upgrade or downgrade. The plan sets the rate shown to the customer.">
                        <div className="flex flex-wrap gap-2">
                            <select className="field !w-auto min-w-[220px] flex-1 cursor-pointer" value={plan} onChange={e => setPlan(e.target.value)}>
                                <option value="">No plan (free)</option>
                                {data.tiers.map(t => <option key={t.name} value={t.name}>{t.name} — {inr(t.price)} per report</option>)}
                            </select>
                            <Btn busy={busy} k="plan" disabled={plan === (c.plan_name || '')} onClick={() => run('plan', 'set_plan', { plan_name: plan || null }, 'Plan updated')}>Save plan</Btn>
                        </div>
                    </Block>

                    {/* prepaid pack */}
                    <Block n="02" title="Add a prepaid pack" note="Record a sale: the reports are added to the customer's allowance at once. Use a negative number to correct a mistake.">
                        <div className="grid grid-cols-2 gap-3">
                            <label className="col-span-2"><span className="label">Plan</span>
                                <select className="field cursor-pointer" value={packPlan} onChange={e => { setPackPlan(e.target.value); setPackPrice(String(rateFor(e.target.value, data.tiers))) }}>
                                    {data.tiers.map(t => <option key={t.name} value={t.name}>{t.name} — {t.range} reports</option>)}
                                </select>
                            </label>
                            <label><span className="label">Reports</span><input className="field" inputMode="numeric" value={packReports} onChange={e => setPackReports(e.target.value.replace(/[^\d-]/g, ''))} /></label>
                            <label><span className="label">Price per report (₹)</span><input className="field" inputMode="numeric" value={packPrice} onChange={e => setPackPrice(e.target.value.replace(/\D/g, ''))} /></label>
                            <div className="col-span-2 flex flex-wrap gap-1.5">
                                {[10, 25, 50, 100, 250].map(x => <button key={x} type="button" onClick={() => setPackReports(String(x))} className={`tag cursor-pointer ${packReports === String(x) ? '!border-luxury-espresso !bg-luxury-espresso !text-luxury-bg' : ''}`}>{x}</button>)}
                            </div>
                            <label className="col-span-2"><span className="label">Note <span className="font-normal text-ink-3">(optional — invoice no., UTR)</span></span><input className="field" value={packNote} onChange={e => setPackNote(e.target.value)} /></label>
                        </div>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                            <div><span className="font-mono text-[11px] uppercase tracking-[0.18em] text-ink-3">Total</span> <span className="ml-2 font-serif text-[28px] font-semibold text-ink">{inr(n * price)}</span></div>
                            <Btn busy={busy} k="pack" disabled={!n} onClick={async () => { await run('pack', 'add_pack', { reports: n, price_per_report: price, plan_name: packPlan, note: packNote }, n > 0 ? n + ' reports added' : 'Correction recorded'); setPackNote('') }}>
                                <Plus size={15} />{n < 0 ? 'Record correction' : 'Add ' + (n || '') + ' reports'}
                            </Btn>
                        </div>
                        {c.packs.length > 0 && (
                            <ul className="mt-4 border-t-2 border-double border-luxury-espresso/25">
                                {c.packs.map(p => (
                                    <li key={p.id} className="flex items-baseline gap-3 border-b border-dotted border-luxury-espresso/20 py-2.5 text-[13px]">
                                        <span className="w-24 flex-none font-mono text-[11px] text-ink-3">{fmtDate(p.created_at)}</span>
                                        <span className={`w-16 flex-none font-mono font-bold ${p.reports < 0 ? 'text-stop' : 'text-ink'}`}>{p.reports > 0 ? '+' : ''}{p.reports}</span>
                                        <span className="min-w-0 flex-1 truncate text-ink-2">{p.plan_name || '—'} · {inr(p.price_per_report)}{p.note ? ' · ' + p.note : ''}</span>
                                        <span className="flex-none font-mono text-ink">{inr(p.reports * p.price_per_report)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Block>

                    {/* models */}
                    <Block n="03" title="AI models" note={'Per customer. A cheaper model lowers this customer\'s AI cost' + (avg ? ' (now ' + inr(avg) + ' per report)' : '') + '; a stronger one reads hard scans better.'}>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {([['read', 'Reads documents', data.defaults.read], ['scan', 'Reads scans', data.defaults.scan], ['write', 'Writes the report', data.defaults.write]] as const).map(([k, label, def]) => (
                                <label key={k}><span className="label">{label}</span>
                                    <select className="field cursor-pointer text-[14px]" value={models[k]} onChange={e => setModels(m => ({ ...m, [k]: e.target.value }))}>
                                        <option value="">Default ({modelLabel(def)})</option>
                                        {MODEL_OPTIONS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                                    </select>
                                </label>
                            ))}
                        </div>
                        <ul className="mt-3 flex flex-col gap-1 text-[12px] text-ink-3">{MODEL_OPTIONS.map(m => <li key={m.id}><b className="font-semibold text-ink-2">{m.label}</b> — {m.note}</li>)}</ul>
                        <div className="mt-4 flex justify-end">
                            <Btn busy={busy} k="models" disabled={models.read === (c.read_model || '') && models.write === (c.write_model || '') && models.scan === (c.scan_model || '')}
                                onClick={() => run('models', 'set_models', { read_model: models.read || null, write_model: models.write || null, scan_model: models.scan || null }, 'Models updated')}>Save models</Btn>
                        </div>
                    </Block>

                    {/* access */}
                    <Block n="04" title="Access" note="Pausing stops new reports and revisions at once; nothing is deleted.">
                        <div className="flex flex-wrap gap-2">
                            {c.suspended
                                ? <Btn busy={busy} k="susp" onClick={() => run('susp', 'set_suspended', { suspended: false }, 'Account resumed')}><Check size={15} />Resume account</Btn>
                                : <Btn busy={busy} k="susp" kind="danger" onClick={() => confirm('Pause ' + c.email + '? They will not be able to generate reports.') && run('susp', 'set_suspended', { suspended: true }, 'Account paused')}><Ban size={15} />Pause account</Btn>}
                            {c.is_admin
                                ? <Btn busy={busy} k="adm" kind="secondary" onClick={() => confirm('Remove admin access from ' + c.email + '?') && run('adm', 'set_admin', { email: c.email, admin: false }, 'Admin access removed')}><ShieldOff size={15} />Remove admin</Btn>
                                : <Btn busy={busy} k="adm" kind="secondary" onClick={() => confirm('Make ' + c.email + ' an admin? They will see every customer and can change anything.') && run('adm', 'set_admin', { email: c.email, admin: true }, 'Now an admin')}><ShieldCheck size={15} />Make admin</Btn>}
                        </div>
                    </Block>

                    {/* their reports */}
                    <Block n="05" title={'Reports (' + reports.length + ')'} note="Each report's AI cost, every version included.">
                        {reports.length === 0 ? <p className="text-[13px] text-ink-3">No reports yet.</p> : (
                            <ul className="border-t border-line">
                                {reports.slice(0, 30).map(r => (
                                    <li key={r.id} className="flex items-baseline gap-3 border-b border-dotted border-luxury-espresso/20 py-2.5 text-[13px]">
                                        <span className="w-24 flex-none font-mono text-[11px] text-ink-3">{fmtDate(r.created_at)}</span>
                                        <span className="min-w-0 flex-1 truncate text-ink">{r.applicant} <span className="text-ink-3">· {CASE_LABELS[r.case_type] || r.case_type}</span></span>
                                        <span className="flex-none font-mono text-ink">{inr(r.cost_inr, 2)}{r.estimated ? ' est.' : ''}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Block>
                </div>
            </aside>
        </div>
    )
}

// A button that shows a spinner while its own action runs, and waits while any other does.
function Btn({ busy, k, children, onClick, kind = 'primary', disabled }: { busy: string; k: string; children: React.ReactNode; onClick: () => void; kind?: string; disabled?: boolean }) {
    return <button className={`btn btn-${kind}`} disabled={!!busy || disabled} onClick={onClick}>{busy === k ? <Loader2 size={15} className="spin" /> : null}{children}</button>
}

function Block({ n, title, note, children }: { n: string; title: string; note?: string; children: React.ReactNode }) {
    return (
        <section className="rounded-2xl border border-line bg-card p-6 shadow-luxury">
            <div className="mb-4 flex items-start gap-4">
                <span className="font-serif text-[32px] font-medium leading-[0.85] text-seal">{n}</span>
                <div>
                    <h3 className="font-serif text-[22px] font-semibold leading-tight text-ink">{title}</h3>
                    {note && <p className="mt-1 text-[12px] leading-[18px] text-ink-3">{note}</p>}
                </div>
            </div>
            {children}
        </section>
    )
}

// ── Reports ───────────────────────────────────────────────────────────────────────────
function Reports({ data }: { data: Data }) {
    const costed = data.reports.filter(r => r.cost_inr > 0)
    const total = costed.reduce((s, r) => s + r.cost_inr, 0)
    return (
        <div className="flex flex-col gap-8">
            <Figures items={[
                { label: 'Reports', value: String(data.reports.length) },
                { label: 'AI cost, total', value: inr(total) },
                { label: 'Per report', value: costed.length ? inr(total / costed.length, 2) : '–' },
                { label: 'Exchange rate', value: '₹' + data.usd_inr, note: 'per US dollar (NEXT_PUBLIC_USD_INR)' },
            ]} />
            <Panel eyebrow="Every report" title={<>AI cost, <em className="font-medium text-seal">report by report</em></>}>
                <div className="overflow-x-auto">
                    <table className="table min-w-[820px]">
                        <thead><tr><th>Date</th><th>Report</th><th>Customer</th><th>Case type</th><th>Versions</th><th>AI cost</th></tr></thead>
                        <tbody>
                            {data.reports.length === 0 && <tr><td colSpan={6} className="text-ink-3">No reports yet.</td></tr>}
                            {data.reports.slice(0, 300).map(r => (
                                <tr key={r.id}>
                                    <td className="reg whitespace-nowrap text-[13px] text-ink-2">{fmtDate(r.created_at)}</td>
                                    <td className="max-w-[220px] truncate font-medium">{r.applicant}</td>
                                    <td className="max-w-[220px] truncate text-ink-2">{r.customer || '—'}</td>
                                    <td className="text-ink-2">{CASE_LABELS[r.case_type] || r.case_type}</td>
                                    <td className="reg text-ink-2">{r.versions || '—'}</td>
                                    <td className="reg whitespace-nowrap">{r.cost_inr ? inr(r.cost_inr, 2) + (r.estimated ? ' est.' : '') : '—'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Panel>
        </div>
    )
}

// ── Prices ────────────────────────────────────────────────────────────────────────────
function Prices({ tiers, act }: { tiers: Tier[]; act: (a: string, p: Record<string, unknown>, done: string) => Promise<boolean> }) {
    const [rows, setRows] = useState(() => tiers.map((t, i) => ({ ...t, sort: i + 1, price: String(t.price), isNew: false })))
    const [busy, setBusy] = useState('')
    // eslint-disable-next-line react-hooks/set-state-in-effect
    useEffect(() => { setRows(tiers.map((t, i) => ({ ...t, sort: i + 1, price: String(t.price), isNew: false }))) }, [tiers])
    const set = (i: number, k: string, v: string) => setRows(r => r.map((x, j) => j === i ? { ...x, [k]: v } : x))

    return (
        <Panel eyebrow="Shown on the website and the plans page" title={<>The <em className="font-medium text-seal">price list</em></>}
            right={<Link href="/plans" target="_blank" className="btn btn-secondary btn-sm">See it live <ArrowUpRight size={14} /></Link>}>
            <div className="border-t border-line">
                {rows.map((t, i) => (
                    <div key={i} className="grid grid-cols-1 items-end gap-3 border-b border-line px-6 py-5 md:grid-cols-[1.2fr_0.9fr_0.8fr_2.4fr_auto]">
                        <label><span className="label">Plan</span><input className="field" value={t.name} disabled={!t.isNew} onChange={e => set(i, 'name', e.target.value)} /></label>
                        <label><span className="label">Reports</span><input className="field" value={t.range} onChange={e => set(i, 'range', e.target.value)} placeholder="1 – 100" /></label>
                        <label><span className="label">₹ per report</span><input className="field" inputMode="numeric" value={t.price} onChange={e => set(i, 'price', e.target.value.replace(/\D/g, ''))} /></label>
                        <label><span className="label">Includes</span><input className="field" value={t.includes} onChange={e => set(i, 'includes', e.target.value)} /></label>
                        <div className="flex gap-1.5">
                            <button className="btn btn-primary" disabled={!!busy} onClick={async () => {
                                setBusy('s' + i)
                                const ok = await act('save_tier', { name: t.name, range: t.range, price: Number(t.price), includes: t.includes, sort: t.sort }, t.name + ' saved')
                                if (ok) set(i, 'isNew', '')
                                setBusy('')
                            }}>{busy === 's' + i ? <Loader2 size={15} className="spin" /> : <Check size={15} />}Save</button>
                            <button className="btn btn-ghost !px-3" disabled={!!busy} aria-label={'Remove ' + t.name} onClick={async () => {
                                if (t.isNew) { setRows(r => r.filter((_, j) => j !== i)); return }
                                if (!confirm('Remove the ' + t.name + ' plan from the price list? Customers on it keep their packs.')) return
                                setBusy('d' + i); await act('delete_tier', { name: t.name }, t.name + ' removed'); setBusy('')
                            }}><Trash2 size={15} /></button>
                        </div>
                    </div>
                ))}
            </div>
            <div className="flex items-center justify-between gap-4 px-6 py-5">
                <p className="text-[12px] leading-5 text-ink-3">The “% less” on the website is worked out against the first plan. Changes show on the site at once.</p>
                <button className="btn btn-secondary" onClick={() => setRows(r => [...r, { name: '', range: '', price: '', includes: '', sort: r.length + 1, isNew: true }])}><Plus size={15} />Add a plan</button>
            </div>
        </Panel>
    )
}

// ── Admins and the log ────────────────────────────────────────────────────────────────
function Admins({ data, act }: { data: Data; act: (a: string, p: Record<string, unknown>, done: string) => Promise<boolean> }) {
    const [email, setEmail] = useState('')
    return (
        <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Panel eyebrow="Unlimited reports · full access" title={<>The <em className="font-medium text-seal">admins</em></>}>
                <ul className="border-t border-line">
                    {data.admins.map(a => (
                        <li key={a} className="flex items-center gap-3 border-b border-line px-6 py-3.5">
                            <ShieldCheck size={16} className="flex-none text-seal" />
                            <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{a}</span>
                            <button className="btn btn-ghost btn-sm" onClick={() => confirm('Remove admin access from ' + a + '?') && act('set_admin', { email: a, admin: false }, 'Admin access removed')}>Remove</button>
                        </li>
                    ))}
                </ul>
                <form className="flex gap-2 px-6 py-5" onSubmit={async e => { e.preventDefault(); if (await act('set_admin', { email, admin: true }, email + ' is now an admin')) setEmail('') }}>
                    <input className="field flex-1" type="email" placeholder="name@gmail.com" value={email} onChange={e => setEmail(e.target.value)} />
                    <button className="btn btn-primary" disabled={!email}><Plus size={15} />Add admin</button>
                </form>
                <p className="px-6 pb-6 text-[12px] leading-5 text-ink-3">An admin signs in with Google like anyone else and lands here. The email must match their Google account.</p>
            </Panel>
            <Panel eyebrow="Every change, kept" title={<>Admin <em className="font-medium text-seal">log</em></>}>
                <LogList rows={data.log} customers={data.customers} />
            </Panel>
        </div>
    )
}
