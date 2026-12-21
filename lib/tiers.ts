"use client"
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { TIERS, type Tier } from './costing'

// The price list for the browser: shown at once from the built-in list, then replaced by the one
// admins keep in the database (public.price_tiers, readable by anyone).
let loaded: Tier[] | null = null
export async function fetchTiers(): Promise<Tier[]> {
    const { data, error } = await supabase.from('price_tiers').select('name, range_label, price, includes').order('sort').order('price', { ascending: false })
    if (error || !data?.length) return TIERS
    return data.map(t => ({ name: t.name, range: t.range_label, price: t.price, includes: t.includes }))
}
export function useTiers(): Tier[] {
    const [tiers, setTiers] = useState<Tier[]>(loaded || TIERS)
    useEffect(() => { fetchTiers().then(t => { loaded = t; setTiers(t) }).catch(() => { }) }, [])
    return tiers
}
