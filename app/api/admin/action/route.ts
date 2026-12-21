import { NextResponse, type NextRequest } from 'next/server'
import { requireAdmin } from '@/lib/admin'
import { isModelOption } from '@/lib/costing'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const text = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max)
const int = (v: unknown) => (Number.isInteger(Number(v)) ? Number(v) : NaN)
const bad = (error: string) => NextResponse.json({ error }, { status: 400 })

// POST /api/admin/action — ADMINS ONLY (lib/admin.ts). One admin action per request; every
// accepted action is written to public.admin_log with the admin's email.
export async function POST(req: NextRequest) {
    const gate = await requireAdmin()
    if (gate instanceof NextResponse) return gate
    const { db, email: admin } = gate
    const b = await req.json().catch(() => ({}))
    const action = text(b.action, 40)
    const now = new Date().toISOString()
    const member = (user_id: string, fields: Record<string, unknown>) =>
        db.from('memberships').upsert({ user_id, ...fields, updated_at: now, updated_by: admin }, { onConflict: 'user_id' })

    let result: { error: { message: string } | null }
    let target = '', detail: Record<string, unknown> = {}

    switch (action) {
        case 'set_plan': {
            if (!UUID.test(b.user_id)) return bad('Unknown customer.')
            const plan = b.plan_name ? text(b.plan_name, 60) : null
            if (plan) {
                const { data } = await db.from('price_tiers').select('name').eq('name', plan).maybeSingle()
                if (!data) return bad('That plan is not on the price list.')
            }
            target = b.user_id; detail = { plan_name: plan }
            result = await member(b.user_id, { plan_name: plan })
            break
        }
        case 'add_pack': {
            if (!UUID.test(b.user_id)) return bad('Unknown customer.')
            const reports = int(b.reports), price = int(b.price_per_report)
            if (!reports || Math.abs(reports) > 10000) return bad('Reports must be a whole number between -10,000 and 10,000, not 0.')
            if (!(price >= 0) || price > 100000) return bad('Price per report must be a whole number of rupees, 0 or more.')
            const plan = b.plan_name ? text(b.plan_name, 60) : null
            target = b.user_id; detail = { reports, price_per_report: price, plan_name: plan }
            result = await db.from('report_packs').insert({ user_id: b.user_id, reports, price_per_report: price, plan_name: plan, note: text(b.note, 300) || null, created_by: admin })
            if (!result.error && plan) result = await member(b.user_id, { plan_name: plan })
            break
        }
        case 'set_suspended': {
            if (!UUID.test(b.user_id)) return bad('Unknown customer.')
            target = b.user_id; detail = { suspended: !!b.suspended }
            result = await member(b.user_id, { suspended: !!b.suspended })
            break
        }
        case 'set_models': {
            if (!UUID.test(b.user_id)) return bad('Unknown customer.')
            const pick = (v: unknown) => (v ? (isModelOption(v) ? v : undefined) : null)
            const read_model = pick(b.read_model), write_model = pick(b.write_model), scan_model = pick(b.scan_model)
            if ([read_model, write_model, scan_model].includes(undefined)) return bad('Unknown model.')
            target = b.user_id; detail = { read_model, write_model, scan_model }
            result = await member(b.user_id, { read_model, write_model, scan_model })
            break
        }
        case 'set_admin': {
            const email = text(b.email, 200).toLowerCase()
            if (!EMAIL.test(email)) return bad('Enter a valid email address.')
            if (b.admin) {
                result = await db.from('app_admins').upsert({ email }, { onConflict: 'email' })
            } else {
                if (email === admin.toLowerCase()) return bad('You cannot remove your own admin access.')
                const { count } = await db.from('app_admins').select('email', { count: 'exact', head: true })
                if ((count || 0) <= 1) return bad('There must be at least one admin.')
                result = await db.from('app_admins').delete().ilike('email', email)
            }
            target = email; detail = { admin: !!b.admin }
            break
        }
        case 'save_tier': {
            const name = text(b.name, 60), range = text(b.range, 40), price = int(b.price)
            if (!name || !range) return bad('Give the plan a name and a report range.')
            if (!(price >= 0) || price > 100000) return bad('Price must be a whole number of rupees, 0 or more.')
            target = name; detail = { range, price, includes: text(b.includes, 300) }
            result = await db.from('price_tiers').upsert({ name, range_label: range, price, includes: text(b.includes, 300), sort: int(b.sort) || 0, updated_at: now }, { onConflict: 'name' })
            break
        }
        case 'delete_tier': {
            const name = text(b.name, 60)
            const { count } = await db.from('price_tiers').select('name', { count: 'exact', head: true })
            if ((count || 0) <= 1) return bad('The price list needs at least one plan.')
            target = name
            result = await db.from('price_tiers').delete().eq('name', name)
            break
        }
        default:
            return bad('Unknown action.')
    }

    if (result.error) return NextResponse.json({ error: result.error.message }, { status: 500 })
    await db.from('admin_log').insert({ admin_email: admin, action, target, detail })
    return NextResponse.json({ ok: true })
}
