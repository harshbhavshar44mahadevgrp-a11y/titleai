import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

// Server client for route handlers: acts AS the signed-in user (their session cookie), so every
// database call it makes is subject to that user's Row Level Security and quota functions.
export async function serverSupabase() {
    const store = await cookies()
    return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        cookies: {
            getAll: () => store.getAll(),
            setAll: (list) => {
                try { list.forEach(({ name, value, options }) => store.set(name, value, options)) } catch { /* read-only context */ }
            },
        },
    })
}

export interface Quota { is_admin: boolean; reports_used: number; runs_started: number; free_limit: number; can_start: boolean; allowance?: number; remaining?: number; plan_name?: string | null; suspended?: boolean }

// The database raises plain-text codes from the quota functions (see supabase/migrations).
// PGRST202 / 42883 = the function does not exist: the migration has not been run yet.
export function quotaError(e: { code?: string; message?: string } | null): { status: number; error: string; needsPlan?: boolean } {
    const m = String(e?.message || '')
    if (e?.code === 'PGRST202' || e?.code === '42883' || /could not find the function/i.test(m))
        return { status: 503, error: 'The account database is not set up yet. Run the SQL files in supabase/migrations (in order) in the Supabase SQL editor.' }
    if (m.includes('quota_exceeded')) return { status: 402, error: 'You have no reports left. Contact us to add a prepaid pack to your account.', needsPlan: true }
    if (m.includes('account_suspended')) return { status: 403, error: 'Your account is paused. Please contact us.', needsPlan: true }
    if (m.includes('not_authenticated')) return { status: 401, error: 'Please sign in again.' }
    if (m.includes('run_expired')) return { status: 403, error: 'This report run has expired (over 60 minutes). Please click Generate again.' }
    if (m.includes('run_closed')) return { status: 403, error: 'This report run is already finished. Please click Generate again.' }
    if (m.includes('run_call_limit')) return { status: 429, error: 'This report run has reached its request limit. Upload fewer pages and try again.' }
    if (m.includes('report_not_found')) return { status: 404, error: 'That report was not found in your account.' }
    if (m.includes('revision_limit')) return { status: 429, error: 'This report has reached its limit of 20 revisions. Please start a new report.' }
    if (m.includes('run_not_found')) return { status: 403, error: 'Report run not found. Please click Generate again.' }
    return { status: 500, error: 'Account check failed: ' + (m || 'unknown error') }
}
