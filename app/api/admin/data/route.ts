import { NextResponse } from 'next/server'
import { requireAdmin, serverTiers } from '@/lib/admin'
import { versionUsd, USD_INR, type StoredUsage } from '@/lib/costing'

export const dynamic = 'force-dynamic'

// GET /api/admin/data — ADMINS ONLY (lib/admin.ts). Everything the admin panel shows: every
// customer with their plan, prepaid packs, allowance, AI cost and profit; every report's AI cost;
// the price list; the admins; and the latest admin actions.
export async function GET() {
    const gate = await requireAdmin()
    if (gate instanceof NextResponse) return gate
    const { db } = gate

    const [users, admins, members, packs, runs, reports, versions, log, tiers] = await Promise.all([
        db.auth.admin.listUsers({ page: 1, perPage: 1000 }),
        db.from('app_admins').select('email'),
        db.from('memberships').select('*'),
        db.from('report_packs').select('id, user_id, reports, price_per_report, plan_name, note, created_at, created_by').order('created_at', { ascending: false }),
        db.from('report_runs').select('user_id, completed, report_id').limit(50000),
        db.from('reports').select('id, user_id, applicant_name, case_type, created_at, verdict').order('created_at', { ascending: false }).limit(5000),
        db.from('report_versions').select('report_id, user_id, usage').limit(20000),
        db.from('admin_log').select('at, admin_email, action, target, detail').order('at', { ascending: false }).limit(60),
        serverTiers(db),
    ])
    const failed = [members, packs, runs, reports, versions].find(r => r.error)
    if (failed?.error) return NextResponse.json({ error: failed.error.message + ' — has supabase/migrations/20261221000000_admin_memberships.sql been run?' }, { status: 500 })

    const adminSet = new Set((admins.data || []).map(a => String(a.email).toLowerCase()))
    const memberOf = new Map((members.data || []).map(m => [m.user_id, m]))

    // AI cost per report (every stored version) and per customer
    const reportCost = new Map<string, { usd: number; versions: number; estimated: boolean }>()
    for (const v of versions.data || []) {
        const c = versionUsd(v.usage as StoredUsage | null)
        const cur = reportCost.get(v.report_id) || { usd: 0, versions: 0, estimated: false }
        reportCost.set(v.report_id, { usd: cur.usd + c.usd, versions: cur.versions + 1, estimated: cur.estimated || c.estimated })
    }
    const sumBy = <T,>(rows: T[] | null, key: (r: T) => string, val: (r: T) => number) => {
        const m = new Map<string, number>()
        for (const r of rows || []) m.set(key(r), (m.get(key(r)) || 0) + val(r))
        return m
    }
    const used = sumBy(runs.data, r => r.user_id, r => (r.completed && !r.report_id ? 1 : 0))
    const reportCount = sumBy(reports.data, r => r.user_id, () => 1)
    const costInr = sumBy(reports.data, r => r.user_id, r => (reportCost.get(r.id)?.usd || 0) * USD_INR)
    const granted = sumBy(packs.data, p => p.user_id, p => p.reports)
    const revenue = sumBy(packs.data, p => p.user_id, p => p.reports * p.price_per_report)
    const lastReport = new Map<string, string>()
    for (const r of reports.data || []) if (!lastReport.has(r.user_id)) lastReport.set(r.user_id, r.created_at)

    const customers = (users.data?.users || []).map(u => {
        const m = memberOf.get(u.id)
        const allowance = Math.max(granted.get(u.id) || 0, 0), n = used.get(u.id) || 0
        const rev = revenue.get(u.id) || 0, cost = costInr.get(u.id) || 0
        return {
            id: u.id, email: u.email || '', name: (u.user_metadata?.full_name as string) || '', created_at: u.created_at, last_sign_in_at: u.last_sign_in_at || null,
            is_admin: adminSet.has(String(u.email || '').toLowerCase()),
            plan_name: m?.plan_name || null, suspended: !!m?.suspended,
            read_model: m?.read_model || null, write_model: m?.write_model || null, scan_model: m?.scan_model || null,
            allowance, used: n, remaining: Math.max(allowance - n, 0), reports: reportCount.get(u.id) || 0,
            revenue_inr: rev, cost_inr: cost, profit_inr: rev - cost, last_report_at: lastReport.get(u.id) || null,
            packs: (packs.data || []).filter(p => p.user_id === u.id),
        }
    }).sort((a, b) => (b.last_report_at || b.created_at).localeCompare(a.last_report_at || a.created_at))

    const emailOf = new Map(customers.map(c => [c.id, c.email]))
    const reportRows = (reports.data || []).map(r => {
        const c = reportCost.get(r.id)
        return {
            id: r.id, user_id: r.user_id, customer: emailOf.get(r.user_id) || '', applicant: r.applicant_name || 'Unknown', case_type: r.case_type,
            created_at: r.created_at, verdict: r.verdict, versions: c?.versions || 0, cost_inr: (c?.usd || 0) * USD_INR, estimated: !!c?.estimated,
        }
    })

    return NextResponse.json({
        usd_inr: USD_INR, tiers, customers, reports: reportRows,
        admins: [...adminSet], log: log.data || [],
        defaults: {
            read: process.env.TITLE_READ_MODEL || 'claude-sonnet-5-5',
            write: process.env.TITLE_WRITE_MODEL || 'claude-sonnet-5-5',
            scan: process.env.TITLE_SCAN_MODEL || 'claude-opus-5-5',
        },
    })
}
