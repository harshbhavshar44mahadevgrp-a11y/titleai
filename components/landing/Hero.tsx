'use client'

import Link from 'next/link'
import { motion } from 'framer-motion'
import { ArrowUpRight, ScanSearch } from 'lucide-react'
import { useTiers } from '@/lib/tiers'

const EASE = [0.16, 1, 0.3, 1] as const
const SEAL_TEXT = 'TITLEMATRIX • TITLE SEARCH • ENCUMBRANCE CHECK • LEGAL SCRUTINY • '

const fadeUp = {
    hidden: { opacity: 0, y: 18 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.9, ease: EASE } },
}
const lineUp = {
    hidden: { y: '110%' },
    visible: { y: '0%', transition: { duration: 1, ease: EASE } },
}

const FINDINGS = [
    { label: 'Survey No. 142/3 · matches 7/12', top: '20%', delay: '1.1s', side: 'left' },
    { label: 'Mortgage · released 2019', top: '46%', delay: '1.8s', side: 'right' },
    { label: 'Title chain · 1974 → 2026 unbroken', top: '76%', delay: '2.5s', side: 'left' },
] as const

// The legal scrutiny report that lies "under" the hero (sample data, not a real property).
const CHAIN = [
    { y: '1974', doc: 'Sale Deed No. 2231', flow: 'R. Patel → M. Shah', ok: true },
    { y: '1998', doc: 'Heirship Entry No. 3810', flow: 'M. Shah → Legal heirs', ok: true },
    { y: '2011', doc: 'Mortgage Deed No. 9902', flow: 'Owner → Bank (charge)', ok: false },
    { y: '2019', doc: 'Reconveyance No. 1188', flow: 'Bank → Owner (released)', ok: true },
    { y: '2026', doc: 'Mutation Entry No. 4471', flow: 'Recorded in 7/12', ok: true },
]
function RH({ n, t }: { n: string; t: string }) {
    return (
        <h4 className="mb-2 flex items-baseline gap-2 border-b border-luxury-espresso/20 pb-1 font-mono text-[10px] uppercase tracking-[0.2em] text-luxury-gold-deep">
            <span className="text-luxury-text">Part {n}</span> {t}
        </h4>
    )
}
function Row({ k, v }: { k: string; v: React.ReactNode }) {
    return (
        <div className="flex gap-3 border-b border-dotted border-luxury-espresso/15 py-[5px]">
            <span className="w-32 shrink-0 text-luxury-muted">{k}</span>
            <span className="font-semibold text-luxury-text">{v}</span>
        </div>
    )
}
const OK = <span className="text-emerald-700">✓</span>

function TitleReport({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
    return (
        <div aria-hidden style={style}
            className={`pointer-events-none select-none absolute inset-0 overflow-hidden bg-[#FFFDF8] bg-[repeating-linear-gradient(transparent_0_27px,rgba(140,115,82,0.08)_27px_28px)] px-6 md:px-12 py-6 text-[13px] ${className}`}>
            <header className="flex items-end justify-between border-b-2 border-double border-luxury-espresso/50 pb-3">
                <div>
                    <div className="font-mono text-[10px] tracking-[0.3em] text-luxury-gold-deep">TITLEMATRIX · LEGAL SCRUTINY REPORT</div>
                    <div className="font-serif text-3xl font-semibold uppercase tracking-wide text-luxury-text">Title Search Report</div>
                </div>
                <div className="text-right font-mono text-[10px] leading-5 text-luxury-muted">
                    CASE TYPE · RESALE<br />SEARCH PERIOD 1974 → 2026 · 52 YEARS
                </div>
            </header>

            <div className="mt-5 grid grid-cols-3 gap-10">
                <section>
                    <RH n="II" t="Property" />
                    <Row k="Survey No." v="142/3" />
                    <Row k="Sub-Plot / F.P." v="7 / 58" />
                    <Row k="T.P. Scheme" v="No. 21" />
                    <Row k="Village" v="Bodakdev" />
                    <Row k="District" v="Ahmedabad" />
                    <Row k="Area" v="1,214 sq. m" />
                    <div className="mt-5"><RH n="III" t="Documents scrutinised" /></div>
                    {['7/12 & Village Form 6', 'Sale Deed 2231/1974', 'Heirship Entry 3810', 'Encumbrance Certificate', 'Reconveyance 1188/2019'].map(d => (
                        <div key={d} className="flex gap-2 py-[3px] font-mono text-[11px]">{OK}<span>{d}</span></div>
                    ))}
                </section>

                <section>
                    <RH n="IV" t="Chronological title chain" />
                    <ol className="relative ml-2 border-l border-luxury-gold/50">
                        {CHAIN.map(c => (
                            <li key={c.y} className="relative pb-4 pl-5">
                                <span className={`absolute -left-[5px] top-1 h-[9px] w-[9px] rounded-full ${c.ok ? 'bg-luxury-gold-bright' : 'bg-[#9b2c2c]'}`} />
                                <div className="flex items-baseline gap-2">
                                    <span className="font-mono text-[11px] font-bold text-luxury-gold-deep">{c.y}</span>
                                    <span className="font-semibold text-luxury-text">{c.doc}</span>
                                </div>
                                <div className="font-mono text-[11px] text-luxury-muted">
                                    {c.flow} {c.ok ? OK : <span className="text-[#9b2c2c]">⚠ charge</span>}
                                </div>
                            </li>
                        ))}
                    </ol>
                </section>

                <section>
                    <RH n="IV" t="EC row by row" />
                    <Row k="Active mortgages" v="NIL" />
                    <Row k="Released mortgages" v={<>1 · 2019 {OK}</>} />
                    <Row k="Lis pendens" v="NIL" />
                    <Row k="Attachments" v="NIL" />
                    <div className="mt-5"><RH n="V" t="Legal opinion" /></div>
                    <p className="font-serif text-[15px] leading-snug text-luxury-text">
                        On scrutiny of the records above, the title of the owner is
                    </p>
                    <div className="relative mt-3 inline-block -rotate-3 border-[3px] border-double border-emerald-800/70 px-3 py-1 font-mono text-lg font-bold tracking-[0.15em] text-emerald-800">
                        CLEAR &amp; MARKETABLE
                    </div>
                    <div className="mt-5 border-t border-luxury-espresso/30 pt-1 font-mono text-[10px] tracking-[0.2em] text-luxury-muted">DRAFT · FOR THE ADVOCATE TO SIGN</div>
                </section>
            </div>
        </div>
    )
}

function moveLoupe(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse') return
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--x', `${e.clientX - r.left}px`)
    e.currentTarget.style.setProperty('--y', `${e.clientY - r.top}px`)
}
function hideLoupe(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.style.setProperty('--x', '-999px')
    e.currentTarget.style.setProperty('--y', '-999px')
}

export function Hero({ ready = true }: { ready?: boolean }) {
    const from = Math.min(...useTiers().map(t => t.price))
    return (
        <motion.section id="hero" initial="hidden" animate={ready ? 'visible' : 'hidden'}
            variants={{ visible: { transition: { staggerChildren: 0.09, delayChildren: 0.15 } } }}
            className="relative pt-32 md:pt-36 pb-20 bg-luxury-bg overflow-hidden">
            {/* 1. headline */}
            <div className="relative z-10 text-center px-6 max-w-6xl mx-auto">
                <motion.div variants={fadeUp}
                    className="flex items-center justify-center gap-3 mb-6 font-mono text-[11px] uppercase tracking-[0.22em] text-luxury-gold-deep">
                    <span className="hidden sm:block h-px w-8 bg-luxury-gold" />
                    Title search reports for bank advocates
                    <span className="hidden sm:block h-px w-8 bg-luxury-gold" />
                </motion.div>

                <h1 className="font-serif text-luxury-text leading-[0.98] tracking-[-0.015em]">
                    <span className="block overflow-hidden pb-1">
                        <motion.span variants={lineUp} className="block text-[2.75rem] sm:text-7xl lg:text-[5.5rem] font-semibold uppercase sm:whitespace-nowrap">
                            Every page read.
                        </motion.span>
                    </span>
                    <span className="block overflow-hidden pb-3">
                        <motion.span variants={lineUp} className="block text-[2.75rem] sm:text-7xl lg:text-[5.5rem] font-medium italic text-luxury-gold">
                            Every title traced.
                        </motion.span>
                    </span>
                </h1>

                <motion.p variants={fadeUp} className="mt-6 text-[15px] md:text-base text-luxury-muted max-w-xl mx-auto leading-relaxed">
                    Upload the deeds, the Encumbrance Certificate and the 7/12. TitleMatrix reads every page and drafts the legal scrutiny report for an advocate to review and sign.
                </motion.p>

                <motion.div variants={fadeUp} className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3">
                    <Link href="/login?signup=1"
                        className="group w-full sm:w-auto px-7 py-3.5 bg-luxury-espresso text-luxury-bg text-sm font-semibold rounded-md inline-flex items-center justify-center gap-2 hover:bg-luxury-espresso-dark transition-colors active:scale-[0.98]">
                        Start with one free report
                        <ArrowUpRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </Link>
                    <a href="#how"
                        className="w-full sm:w-auto px-7 py-3.5 text-luxury-text text-sm font-semibold rounded-md border border-luxury-espresso/25 hover:border-luxury-espresso hover:bg-white/50 inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.98]">
                        <ScanSearch className="w-4 h-4 text-luxury-gold" /> See how it works
                    </a>
                </motion.div>
            </div>

            {/* 2. stage: seal, statue, annotations */}
            <div onPointerMove={moveLoupe} onPointerLeave={hideLoupe}
                style={{ '--x': '-999px', '--y': '-999px' } as React.CSSProperties}
                className="group relative w-full max-w-7xl mx-auto mt-12 md:mt-14 px-6 md:px-12 flex items-center justify-center min-h-[460px] md:min-h-[600px]">
                {/* notary seal */}
                <div aria-hidden className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <motion.svg aria-hidden
                        variants={{ hidden: { opacity: 0, scale: 0.9 }, visible: { opacity: 1, scale: 1, transition: { duration: 1.6, ease: EASE } } }}
                        viewBox="0 0 600 600" className="w-[440px] md:w-[640px] max-w-none shrink-0">
                        <defs>
                            <path id="seal-arc" d="M300,300 m-244,0 a244,244 0 1,1 488,0 a244,244 0 1,1 -488,0" />
                        </defs>
                        <circle cx="300" cy="300" r="296" fill="none" stroke="#8C7352" strokeOpacity="0.35" />
                        <circle cx="300" cy="300" r="281" fill="none" stroke="#8C7352" strokeOpacity="0.5" strokeWidth="8" strokeDasharray="1 13" />
                        <circle cx="300" cy="300" r="266" fill="none" stroke="#8C7352" strokeOpacity="0.35" />
                        <g className="le-seal-spin">
                            {/* invisible full-size box keeps the rotation centred */}
                            <rect width="600" height="600" fill="none" />
                            <text fill="#75603F" fillOpacity="0.85" fontFamily="var(--font-jetbrains), monospace" fontSize="12.5" textLength="1520">
                                <textPath href="#seal-arc" textLength="1520">{SEAL_TEXT.repeat(2)}</textPath>
                            </text>
                        </g>
                        <circle cx="300" cy="300" r="222" fill="#EAE5DA" fillOpacity="0.6" stroke="#8C7352" strokeOpacity="0.3" />
                    </motion.svg>
                </div>

                {/* hidden under the page: the report. Only the loupe reveals it. */}
                <TitleReport className="z-[25]" style={{
                    maskImage: 'radial-gradient(circle 170px at var(--x) var(--y), #000 93%, transparent 100%)',
                    WebkitMaskImage: 'radial-gradient(circle 170px at var(--x) var(--y), #000 93%, transparent 100%)',
                }} />
                <div aria-hidden
                    className="hidden lg:block pointer-events-none absolute z-30 w-[340px] h-[340px] -ml-[170px] -mt-[170px] rounded-full border border-luxury-gold/60 shadow-[0_0_0_6px_rgba(201,169,110,0.12),0_20px_50px_-20px_rgba(38,30,20,0.35)] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                    style={{ left: 'var(--x)', top: 'var(--y)' }}>
                    <span className="absolute -top-6 left-1/2 -translate-x-1/2 font-mono text-[10px] tracking-[0.25em] text-luxury-gold-deep whitespace-nowrap">TITLEMATRIX · 4×</span>
                    <span className="absolute inset-3 rounded-full border border-dashed border-luxury-gold/30" />
                </div>

                {/* left annotation */}
                <motion.div variants={fadeUp} className="hidden lg:flex absolute left-12 top-1/2 -translate-y-1/2 z-20 items-center gap-4">
                    <dl className="max-w-[220px] space-y-5">
                        <div>
                            <dt className="font-serif text-4xl font-semibold text-luxury-text leading-none">3–5 min</dt>
                            <dd className="mt-1.5 text-[13px] text-luxury-muted leading-relaxed">from upload to a draft you can check against the papers</dd>
                        </div>
                        <div className="pt-5 border-t border-luxury-beige">
                            <dt className="font-serif text-4xl font-semibold text-luxury-text leading-none">Bank’s format</dt>
                            <dd className="mt-1.5 text-[13px] text-luxury-muted leading-relaxed">the report follows the layout the bank asks for</dd>
                        </div>
                    </dl>
                    <span className="h-px w-10 bg-gradient-to-r from-luxury-gold to-transparent" />
                </motion.div>

                {/* statue */}
                <motion.div variants={{ hidden: { opacity: 0, y: 40 }, visible: { opacity: 1, y: 0, transition: { duration: 1.3, ease: EASE } } }}
                    className="relative z-[26] h-[460px] md:h-[600px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/lady_justice_transparent.png" alt="Bronze statue of Lady Justice holding scales and a sword"
                        className="h-full w-auto object-contain drop-shadow-[0_30px_35px_rgba(38,30,20,0.28)]" />
                    {/* scanner: a band of light that "sees" through the bronze */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img aria-hidden src="/lady_justice_transparent.png" alt="" className="le-scan-img absolute inset-0 h-full w-auto object-contain" />
                    <span aria-hidden className="le-scan-line absolute -inset-x-16 h-px bg-gradient-to-r from-transparent via-luxury-gold-bright to-transparent" />

                    {/* findings that light up as the beam passes them */}
                    {FINDINGS.map(f => (
                        <div key={f.label} style={{ top: f.top, animationDelay: f.delay }}
                            className={`le-finding hidden md:flex absolute items-center gap-2 ${f.side === 'right' ? 'left-[72%] flex-row' : 'right-[72%] flex-row-reverse'}`}>
                            <span className="h-2 w-2 shrink-0 rounded-full bg-luxury-gold-bright shadow-[0_0_0_4px_rgba(201,169,110,0.25)]" />
                            <span className="h-px w-8 bg-luxury-gold/60" />
                            <span className="whitespace-nowrap rounded-full border border-luxury-gold/30 bg-white/80 backdrop-blur px-3 py-1.5 font-mono text-[11px] text-luxury-text shadow-luxury">
                                <span className="text-emerald-700">✓</span> {f.label}
                            </span>
                        </div>
                    ))}
                </motion.div>

                {/* right annotation */}
                <motion.div variants={fadeUp} className="hidden lg:flex absolute right-12 top-1/2 -translate-y-1/2 z-20 items-center gap-4">
                    <span className="h-px w-10 bg-gradient-to-l from-luxury-gold to-transparent" />
                    <ul className="divide-y divide-luxury-beige">
                        {[
                            { k: 'First report', v: 'Free', note: 'with every new account' },
                            { k: 'After that', v: 'from ₹' + from.toLocaleString('en-IN'), note: 'per report · no subscription' },
                        ].map(item => (
                            <li key={item.k} className="py-3 first:pt-0 last:pb-0">
                                <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-luxury-gold">{item.k}</div>
                                <div className="font-serif text-2xl font-semibold text-luxury-text leading-tight">{item.v}</div>
                                <div className="font-mono text-[11px] text-luxury-muted mt-0.5">{item.note}</div>
                            </li>
                        ))}
                    </ul>
                </motion.div>
            </div>

            <motion.p variants={fadeUp} className="hidden lg:block relative z-20 text-center mt-4 font-mono text-[11px] tracking-[0.22em] uppercase text-luxury-gold-deep">
                A title report lies beneath this page — move your cursor to read it
            </motion.p>
        </motion.section>
    )
}
