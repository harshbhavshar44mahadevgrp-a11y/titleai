"use client"
import { supabase } from './supabase'
import { generations } from './generations'

// Ends the session and opens the landing page. This is a full page load on purpose: the router
// keeps pages it fetched while the user was signed in (where /login redirects to /upload), so an
// in-app navigation could stay in the workspace. It also drops everything held in memory.
export async function signOut() {
    if (!generations.confirmLeave()) return
    const { error } = await supabase.auth.signOut().catch((e: unknown) => ({ error: e }))
    if (error) {
        generations.stay()
        window.alert('You could not be signed out. Check your internet connection and try again.')
        return
    }
    window.location.replace('/')
}
