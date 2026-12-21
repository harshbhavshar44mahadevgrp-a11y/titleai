import { NextResponse } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { serverSupabase } from './supabaseServer'

// Every /api/admin route starts here. The caller is verified with the auth server and must pass
// the database's own admin test (public.is_app_admin); only then is a service-role client handed
// back, which sees and changes every account. Anyone else gets 401/403 and nothing is read.
export async function requireAdmin(): Promise<{ db: SupabaseClient; email: string } | NextResponse> {
    const sb = await serverSupabase()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })
    const { data: isAdmin } = await sb.rpc('is_app_admin')
    if (isAdmin !== true) return NextResponse.json({ error: 'Admins only.' }, { status: 403 })
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not set on the server.' }, { status: 503 })
    return { db: createClient(url, key, { auth: { persistSession: false } }), email: user.email || '' }
}

// The price list as the server reads it (falls back to the built-in list).
export async function serverTiers(db: SupabaseClient) {
    const { TIERS } = await import('./costing')
    const { data } = await db.from('price_tiers').select('name, range_label, price, includes').order('sort').order('price', { ascending: false })
    return data?.length ? data.map(t => ({ name: t.name as string, range: t.range_label as string, price: t.price as number, includes: t.includes as string })) : TIERS
}
