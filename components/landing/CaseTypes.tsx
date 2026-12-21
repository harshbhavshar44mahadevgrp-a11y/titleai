'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowUpRight, Building2, Home, Repeat, HandCoins, Landmark, ShieldCheck, X, type LucideIcon } from 'lucide-react'
import { SectionHeading } from './SectionHeading'

type CaseType = { title: string; category: string; icon: LucideIcon; checks: string[] }

const CASES: CaseType[] = [
    { title: 'Builder purchase', category: 'New project', icon: Building2, checks: ['Builder’s title to the land', 'Development permission and RERA', 'Release of the unit from the project loan'] },
    { title: 'Resale', category: 'Secondary sale', icon: Home, checks: ['Seller’s acquisition deed', 'Unbroken chain to the seller', 'Discharge of earlier mortgages'] },
    { title: 'Balance transfer', category: 'Loan takeover', icon: Repeat, checks: ['Existing lender’s charge', 'Original deeds it holds', 'Release on takeover'] },
    { title: 'Seller balance transfer', category: 'Seller’s loan', icon: HandCoins, checks: ['Seller’s loan cleared from the sale consideration', 'Release as a pre-disbursement condition'] },
    { title: 'Loan against property', category: 'Mortgage loan', icon: Landmark, checks: ['Owner’s title and possession', 'Subsisting charges', 'Enforceability of the security'] },
]

const ROW = 'group relative isolate overflow-hidden text-left p-7 md:p-9 border-b border-r border-luxury-beige focus-visible:outline-offset-[-3px]'
const PANEL = 'absolute inset-0 -z-10 bg-luxury-espresso-dark translate-y-[101%] transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-y-0 group-focus-visible:translate-y-0'
const ARROW = 'hidden sm:flex shrink-0 w-11 h-11 rounded-full border border-luxury-beige items-center justify-center text-luxury-text transition-all duration-500 group-hover:rotate-45 group-hover:bg-luxury-gold-bright group-hover:border-luxury-gold-bright group-hover:text-luxury-espresso-dark group-focus-visible:bg-luxury-gold-bright'

function CaseRow({ c, idx, onSelect }: { c: CaseType; idx: number; onSelect: (c: CaseType) => void }) {
    const Icon = c.icon
    return (
        <motion.button type="button" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-8% 0px' }} transition={{ duration: 0.6, delay: (idx % 2) * 0.08, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => onSelect(c)} className={ROW}>
            <span aria-hidden className={PANEL} />
            <div className="flex items-start gap-4 sm:gap-6">
                <Icon className="w-7 h-7 mt-1 shrink-0 text-luxury-gold transition-colors duration-300 group-hover:text-luxury-gold-bright group-focus-visible:text-luxury-gold-bright" strokeWidth={1.5} />
                <div className="flex-1 min-w-0">
                    <span className="block font-mono text-[11px] uppercase tracking-[0.2em] text-luxury-gold-deep transition-colors duration-300 group-hover:text-luxury-gold-bright group-focus-visible:text-luxury-gold-bright">{c.category}</span>
                    <h3 className="mt-2 font-serif text-[1.75rem] leading-tight font-semibold text-luxury-text transition-colors duration-300 group-hover:text-luxury-bg group-focus-visible:text-luxury-bg">{c.title}</h3>
                    <p className="mt-3 text-sm text-luxury-muted leading-relaxed max-w-md transition-colors duration-300 group-hover:text-luxury-beige/80 group-focus-visible:text-luxury-beige/80">{c.checks.join(' · ')}</p>
                </div>
                <span className={ARROW}><ArrowUpRight className="w-4 h-4" /></span>
            </div>
        </motion.button>
    )
}

function CaseModal({ c, onClose }: { c: CaseType | null; onClose: () => void }) {
    useEffect(() => {
        if (!c) return
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [c, onClose])

    return (
        <AnimatePresence>
            {c && (
                <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 sm:p-6 md:p-10" role="dialog" aria-modal="true" aria-label={c.title}>
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}
                        className="absolute inset-0 bg-luxury-espresso-dark/60 backdrop-blur-md" />
                    <motion.div initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }}
                        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                        className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-luxury-gold/40 bg-[#FCFAF6] p-6 sm:p-10 shadow-2xl">
                        <button onClick={onClose} aria-label="Close" className="absolute top-6 right-6 p-2 rounded-full bg-luxury-secondary text-luxury-text hover:bg-luxury-gold hover:text-white transition-colors">
                            <X className="w-5 h-5" />
                        </button>
                        <div className="flex items-center gap-4 mb-6 pr-12">
                            <div className="w-14 h-14 shrink-0 rounded-2xl bg-luxury-gold/10 border border-luxury-gold flex items-center justify-center text-luxury-gold">
                                <c.icon className="w-7 h-7" strokeWidth={1.5} />
                            </div>
                            <div>
                                <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-luxury-gold">{c.category}</span>
                                <h2 className="font-serif text-3xl font-bold text-luxury-text">{c.title}</h2>
                            </div>
                        </div>
                        <div className="rounded-2xl border border-luxury-beige bg-luxury-secondary/50 p-6">
                            <h3 className="mb-4 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-luxury-gold">What the report verifies</h3>
                            <ul className="space-y-3">
                                {c.checks.map(x => (
                                    <li key={x} className="flex items-start gap-2.5 text-[15px] text-luxury-text">
                                        <ShieldCheck className="w-4 h-4 text-luxury-gold shrink-0 mt-1" />{x}
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-luxury-beige">
                            <div className="font-mono text-[11px] text-luxury-gold-deep">PART I–IX · SAME ORDER EVERY TIME</div>
                            <Link href="/login?signup=1" className="group px-6 py-3 bg-luxury-espresso hover:bg-luxury-espresso-dark text-luxury-bg text-sm font-semibold rounded-md inline-flex items-center gap-2 transition-colors">
                                Start with one free report <ArrowUpRight className="w-4 h-4" />
                            </Link>
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    )
}

export function CaseTypes() {
    const [selected, setSelected] = useState<CaseType | null>(null)
    return (
        <section id="cases" className="py-24 md:py-32 px-6 md:px-12 bg-luxury-bg relative">
            <div className="max-w-7xl mx-auto">
                <div className="flex flex-col md:flex-row md:items-end justify-between mb-14 md:mb-16 gap-6">
                    <SectionHeading eyebrow="Case types • 5 schedules" title={<>Five case types, <em className="font-medium text-luxury-gold">each with its own checks</em></>} />
                    <p className="text-[15px] text-luxury-muted max-w-sm md:text-right">Select a case type to see what the report verifies for it.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 border-t border-l border-luxury-beige">
                    {CASES.map((c, idx) => <CaseRow key={c.title} c={c} idx={idx} onSelect={setSelected} />)}
                    <Link href="/login?signup=1" className={ROW}>
                        <span aria-hidden className={PANEL} />
                        <div className="flex items-start gap-4 sm:gap-6">
                            <div className="flex-1 min-w-0">
                                <span className="block font-mono text-[11px] uppercase tracking-[0.2em] text-luxury-gold-deep transition-colors duration-300 group-hover:text-luxury-gold-bright">Your first file</span>
                                <h3 className="mt-2 font-serif text-[1.75rem] leading-tight font-semibold italic text-luxury-gold transition-colors duration-300 group-hover:text-luxury-bg">Try it on a real file</h3>
                                <p className="mt-3 text-sm text-luxury-muted leading-relaxed max-w-md transition-colors duration-300 group-hover:text-luxury-beige/80">Your first report is free. Sign in with Google and upload the documents.</p>
                            </div>
                            <span className={ARROW}><ArrowUpRight className="w-4 h-4" /></span>
                        </div>
                    </Link>
                </div>
            </div>
            <CaseModal c={selected} onClose={() => setSelected(null)} />
        </section>
    )
}
