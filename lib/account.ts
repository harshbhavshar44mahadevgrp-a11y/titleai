"use client"
import { useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase'

// What the workspace pages show about the signed-in account, loaded once and kept for the life of
// the tab. A page shows what is already known at once and refreshes it in the background, so
// moving between pages never waits on the network to draw. Nothing here is a permission check:
// Row Level Security and the API routes decide what a user may read or do.

// The signed-in user as held in the session cookie. Unlike auth.getUser() this does not call the
// auth server, so it answers immediately (it only goes to the network to renew an expired token).
export async function sessionUser(): Promise<User | null> {
    const { data } = await supabase.auth.getSession()
    return data.session?.user ?? null
}

const cache = new Map<string, unknown>()
const inflight = new Map<string, Promise<unknown>>()

function refresh<T>(key: string, load: () => Promise<T>): Promise<T> {
    const running = inflight.get(key)
    if (running) return running as Promise<T>
    const p = load()
        .then(v => { cache.set(key, v); return v })
        .catch(() => cache.get(key) as T)      // a failed refresh keeps what was shown
        .finally(() => inflight.delete(key))
    inflight.set(key, p)
    return p
}

// Another account must never see the previous one's figures.
if (typeof window !== 'undefined') supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') cache.clear() })

// Call after a change the lists would otherwise show stale for a moment (e.g. a deleted report).
export const forget = (key: string) => { cache.delete(key) }

// undefined = not loaded yet (first visit in this tab); afterwards the last known value.
export function useCached<T>(key: string, load: () => Promise<T>): T | undefined {
    const [value, setValue] = useState<T | undefined>(() => cache.get(key) as T | undefined)
    useEffect(() => {
        let live = true
        refresh(key, load).then(v => { if (live) setValue(v) })
        return () => { live = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key])
    return value
}

export interface Account { signedIn?: boolean; email?: string; is_admin?: boolean; reports_used?: number; can_start?: boolean; free_limit?: number }
export interface ReportRow {
    id: string; created_at: string; updated_at?: string; case_type: string; applicant_name: string; bank_name: string
    property_address: string; app_id: string; verdict: string; version?: number
    summary?: { established: number; total: number } | null
}

// Plan and quota, as the server reports them.
export const useAccount = () => useCached<Account | null>('account', () =>
    fetch('/api/account').then(r => r.ok ? r.json() : null))

// The name of the user's paid plan, '' when there is none.
export const usePlanName = () => useCached<string>('plan', async () => {
    const user = await sessionUser()
    if (!user) return ''
    const { data } = await supabase.from('user_plans').select('plan_name').eq('user_id', user.id)
        .order('created_at', { ascending: false }).limit(1).maybeSingle()
    return data?.plan_name || ''
})

// Every report of the user, newest first. One list serves Overview, My reports and Billing.
export const useReports = () => useCached<ReportRow[]>('reports', async () => {
    const user = await sessionUser()
    if (!user) return []
    const { data, error } = await supabase.from('reports')
        .select('id, created_at, updated_at, case_type, applicant_name, bank_name, property_address, app_id, verdict, version, summary')
        .eq('user_id', user.id).order('created_at', { ascending: false })
    if (error) throw error
    return (data || []) as ReportRow[]
})
