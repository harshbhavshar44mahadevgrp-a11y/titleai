import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { serverSupabase } from '@/lib/supabaseServer'
import { rateFor, versionUsd, FREE_REPORTS, USD_INR, type StoredUsage } from '@/lib/costing'

export const dynamic = 'force-dynamic'

// GET /api/admin/costing — ADMINS ONLY. What every report cost to generate (AI tokens, in rupees)
// against what it is billed at. The caller is verified with the auth server and must pass the
// database's own admin test (public.is_app_admin); only then is anything read with the service
// role, which sees every account. Customers never receive these figures.
export async function GET() {
    const sb = await serverSupabase()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })
    const { data: isAdmin } = await sb.rpc('is_app_admin')
    if (isAdmin !== true) return NextResponse.json({ error: 'Admins only.' }, { status: 403 })

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not set on the server.' }, { status: 503 })
    const db = createClient(url, key, { auth: { persistSession: false } })

    const [reports, versions, plans, admins, users] = await Promise.all([
        db.from('reports').select('id, user_id, applicant_name, case_type, created_at').order('created_at', { ascending: true }).limit(5000),
        db.from('report_versions').select('report_id, usage').limit(20000),
        db.from('user_plans').select('user_id, plan_name, created_at').order('created_at', { ascending: true }),
        db.from('app_admins').select('email'),
        db.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ])
    if (reports.error) return NextResponse.json({ error: reports.error.message }, { status: 500 })

    const emailOf = new Map((users.data?.users || []).map(u => [u.id, u.email || '']))
    const adminEmails = new Set((admins.data || []).map(a => String(a.email).toLowerCase()))
    const planOf = new Map<string, string>()      // the latest plan wins (rows are oldest first)
    for (const p of plans.data || []) if (p.plan_name) planOf.set(p.user_id, p.plan_name)

    // AI cost per report: every version still stored (the last 5 are kept).
    const costOf = new Map<string, { usd: number; versions: number; estimated: boolean }>()
    for (const v of versions.data || []) {
        const c = versionUsd(v.usage as StoredUsage | null)
        const cur = costOf.get(v.report_id) || { usd: 0, versions: 0, estimated: false }
        costOf.set(v.report_id, { usd: cur.usd + c.usd, versions: cur.versions + 1, estimated: cur.estimated || c.estimated })
    }

    // What each report is billed at: nothing for an admin's own reports or a customer's free
    // report(s); otherwise the per-report rate of that customer's plan.
    const seen = new Map<string, number>()
    const rows = (reports.data || []).map(r => {
        const email = emailOf.get(r.user_id) || ''
        const nth = (seen.get(r.user_id) || 0) + 1
        seen.set(r.user_id, nth)
        const billing = adminEmails.has(email.toLowerCase()) ? 'internal' : nth <= FREE_REPORTS ? 'free' : 'paid'
        const c = costOf.get(r.id)
        return {
            id: r.id, created_at: r.created_at, applicant: r.applicant_name || 'Unknown', case_type: r.case_type, customer: email,
            versions: c?.versions || 0, cost_inr: (c?.usd || 0) * USD_INR, costed: !!c, estimated: c ? c.estimated : false,
            billing, price_inr: billing === 'paid' ? rateFor(planOf.get(r.user_id)) : 0,
        }
    }).reverse()      // newest first

    return NextResponse.json({ usd_inr: USD_INR, rows })
}
