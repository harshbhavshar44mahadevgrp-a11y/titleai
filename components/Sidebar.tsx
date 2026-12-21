"use client"
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { FilePlus2, FileText, LayoutDashboard, CreditCard, UserRound, LogOut, Menu, X, Loader2, ListChecks, MessageSquare, ShieldCheck, type LucideIcon } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { sessionUser, useAccount } from '@/lib/account'
import Logo from './Logo'
import { useGenerations, menuCount, runningCount } from '@/lib/generations'

const NAV: { group: string; items: { path: string; label: string; icon: LucideIcon }[] }[] = [
    {
        group: 'Reports',
        items: [
            { path: '/upload', label: 'New report', icon: FilePlus2 },
            { path: '/reports', label: 'My reports', icon: FileText },
        ],
    },
    {
        group: 'Workspace',
        items: [
            { path: '/dashboard', label: 'Overview', icon: LayoutDashboard },
            { path: '/payments', label: 'Billing', icon: CreditCard },
            { path: '/profile', label: 'Profile', icon: UserRound },
        ],
    },
]

export default function Sidebar() {
    const path = usePathname()
    const router = useRouter()
    const [email, setEmail] = useState('')
    const [open, setOpen] = useState(false)   // small screens only
    // The queue row exists only while there is something in it: reports being generated, or
    // finished ones not looked at yet. Otherwise the menu is exactly as it always is.
    const jobs = useGenerations()
    const account = useAccount()
    // admins also get the admin panel (the page itself checks again on the server)
    const nav = account?.is_admin ? [{ group: 'Admin', items: [{ path: '/admin', label: 'Admin panel', icon: ShieldCheck }] }, ...NAV] : NAV
    const queueCount = menuCount(jobs), queueRunning = runningCount(jobs)

    useEffect(() => { sessionUser().then(user => setEmail(user?.email || '')) }, [])
    const signOut = async () => { await supabase.auth.signOut(); router.replace('/login') }

    return (
        <>
            {/* small screens: a top bar with one menu button */}
            <div className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 px-4 flex items-center justify-between bg-paper-deep border-b border-line">
                <Link href="/" aria-label="TitleMatrix home"><Logo size="sm" /></Link>
                <div className="flex items-center gap-1">
                    <button className="btn btn-ghost btn-sm !px-2" onClick={() => setOpen(o => !o)} aria-label={open ? 'Close menu' : 'Open menu'}>
                        {open ? <X size={18} strokeWidth={1.5} /> : <Menu size={18} strokeWidth={1.5} />}
                    </button>
                </div>
            </div>
            {open && <div className="lg:hidden fixed inset-0 z-40 bg-ink/20" onClick={() => setOpen(false)} />}

            <aside className={`fixed z-50 top-0 bottom-0 left-0 w-[248px] flex flex-col bg-paper-deep border-r border-line transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${open ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`}>
                <div className="h-20 px-6 flex items-center border-b border-line">
                    <Link href="/" aria-label="TitleMatrix home"><Logo /></Link>
                </div>

                <nav className="flex-1 px-3 pb-4 overflow-y-auto">
                    {nav.map(group => (
                        <div key={group.group}>
                            <div className="px-3 pt-7 pb-2.5 font-mono text-[10px] leading-4 uppercase tracking-[0.22em] text-seal-deep">{group.group}</div>
                            <div className="flex flex-col gap-0.5">
                                {group.items.map(item => {
                                    const active = path === item.path || path.startsWith(item.path + '/')
                                    const Icon = item.icon
                                    return (
                                        <Link key={item.path} href={item.path} onClick={() => setOpen(false)}
                                            aria-current={active ? 'page' : undefined}
                                            className={`h-9 px-3 flex items-center gap-2.5 rounded-lg text-[14px] leading-5 transition-colors duration-150 ${active
                                                ? 'bg-card text-ink font-medium border border-line shadow-[0_1px_2px_rgb(0_0_0/0.04)]'
                                                : 'text-ink-2 border border-transparent hover:bg-raised hover:text-ink'}`}>
                                            <Icon size={16} strokeWidth={1.5} className={active ? 'text-seal' : 'text-ink-3'} />
                                            <span>{item.label}</span>
                                        </Link>
                                    )
                                })}
                                {group.group === 'Reports' && queueCount > 0 && (
                                    <Link href="/generations" onClick={() => setOpen(false)} aria-current={path === '/generations' ? 'page' : undefined}
                                        className={`rise h-9 px-3 flex items-center gap-2.5 rounded-lg text-[14px] leading-5 transition-colors duration-150 ${path === '/generations'
                                            ? 'bg-card text-ink font-medium border border-line shadow-[0_1px_2px_rgb(0_0_0/0.04)]'
                                            : 'text-ink-2 border border-transparent hover:bg-raised hover:text-ink'}`}>
                                        {queueRunning > 0
                                            ? <Loader2 size={16} strokeWidth={1.5} className="spin text-seal" />
                                            : <ListChecks size={16} strokeWidth={1.5} className={path === '/generations' ? 'text-seal' : 'text-ink-3'} />}
                                        <span>Generations</span>
                                        <span className="reg ml-auto text-[12px] leading-4 text-ink-3">{queueCount}</span>
                                    </Link>
                                )}
                            </div>
                        </div>
                    ))}
                </nav>

                <div className="p-3 border-t border-line">
                    {email && <div className="px-3 pb-2 text-[12px] leading-4 text-ink-3 truncate" title={email}>{email}</div>}
                    <Link href="/feedback" onClick={() => setOpen(false)} aria-current={path === '/feedback' ? 'page' : undefined}
                        className={`h-9 px-3 flex items-center gap-2.5 rounded-lg text-[14px] leading-5 transition-colors duration-150 hover:bg-raised hover:text-ink ${path === '/feedback' ? 'text-ink' : 'text-ink-2'}`}>
                        <MessageSquare size={16} strokeWidth={1.5} className={path === '/feedback' ? 'text-seal' : 'text-ink-3'} />
                        <span>Send feedback</span>
                    </Link>
                    <button onClick={signOut} className="w-full h-9 px-3 flex items-center gap-2.5 rounded-lg text-[14px] leading-5 text-ink-2 hover:bg-raised hover:text-ink transition-colors duration-150 cursor-pointer">
                        <LogOut size={16} strokeWidth={1.5} className="text-ink-3" />
                        <span>Sign out</span>
                    </button>
                </div>
            </aside>
        </>
    )
}
