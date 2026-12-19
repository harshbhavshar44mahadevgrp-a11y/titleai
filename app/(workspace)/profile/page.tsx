"use client"
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { LogOut, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { sessionUser } from '@/lib/account'
import AppShell from '@/components/AppShell'
import { fmtDate } from '@/lib/labels'

export default function ProfilePage() {
    const router = useRouter()
    const [email, setEmail] = useState('')
    const [name, setName] = useState('')
    const [memberSince, setMemberSince] = useState('')
    const [lastSignIn, setLastSignIn] = useState('')
    const [phone, setPhone] = useState('')
    const [phoneDraft, setPhoneDraft] = useState('')
    const [saving, setSaving] = useState(false)
    const [saved, setSaved] = useState(false)
    const [error, setError] = useState('')

    useEffect(() => {
        sessionUser().then(user => {
            if (!user) return
            setEmail(user.email || '')
            setName(user.user_metadata?.full_name || user.user_metadata?.name || '')
            setMemberSince(fmtDate(user.created_at))
            setLastSignIn(user.last_sign_in_at ? fmtDate(user.last_sign_in_at) : '')
            const p = user.user_metadata?.phone || ''
            setPhone(p); setPhoneDraft(p)
        })
    }, [])

    const savePhone = async () => {
        setSaving(true); setError(''); setSaved(false)
        const { error } = await supabase.auth.updateUser({ data: { phone: phoneDraft.trim() } })
        setSaving(false)
        if (error) { setError('The phone number could not be saved. Please try again.'); return }
        setPhone(phoneDraft.trim()); setSaved(true)
        setTimeout(() => setSaved(false), 2500)
    }
    const signOut = async () => { await supabase.auth.signOut(); router.replace('/login') }

    const initial = (name || email || '·').charAt(0).toUpperCase()
    const rows: [string, string][] = [['Email', email || '–'], ['Signs in with', 'Google'], ['Member since', memberSince || '–'], ['Last sign-in', lastSignIn || '–']]

    return (
        <AppShell title="Profile" subtitle="Your account details." width="max-w-[760px]">
            <section className="card p-6">
                <div className="flex items-center gap-4">
                    <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-raised text-[18px] font-medium text-ink-2">{initial}</span>
                    <div className="min-w-0">
                        <div className="truncate text-[17px] leading-6 font-medium text-ink">{name || email.split('@')[0] || 'Account'}</div>
                        <div className="truncate text-[14px] leading-5 text-ink-3">{email}</div>
                    </div>
                </div>
                <dl className="mt-6 border-t border-line">
                    {rows.map(([k, v]) => (
                        <div key={k} className="flex items-baseline justify-between gap-6 border-b border-line py-3 last:border-b-0 last:pb-0">
                            <dt className="text-[14px] leading-5 text-ink-3">{k}</dt>
                            <dd className="truncate text-right text-[14px] leading-5 text-ink">{v}</dd>
                        </div>
                    ))}
                </dl>
            </section>

            <section className="card mt-6 p-6">
                <h2 className="section-title">Contact number</h2>
                <p className="mt-1 text-[13px] leading-5 text-ink-3">Used only if our team needs to reach you about a report or a plan.</p>
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1">
                        <label className="label" htmlFor="phone">Phone</label>
                        <input id="phone" className="field reg" inputMode="tel" value={phoneDraft} onChange={e => setPhoneDraft(e.target.value)} placeholder="+91 98XXX XXXXX" />
                    </div>
                    <button className="btn btn-primary h-10" onClick={savePhone} disabled={saving || phoneDraft.trim() === phone}>
                        {saved ? <><Check size={16} strokeWidth={1.5} />Saved</> : saving ? 'Saving' : 'Save'}
                    </button>
                </div>
                {error && <div className="note note-stop mt-4">{error}</div>}
            </section>

            <section className="card mt-6 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="section-title">Sign out</h2>
                    <p className="mt-1 text-[13px] leading-5 text-ink-3">Ends your session on this device.</p>
                </div>
                <button className="btn btn-danger" onClick={signOut}><LogOut size={16} strokeWidth={1.5} />Sign out</button>
            </section>
        </AppShell>
    )
}
