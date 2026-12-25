'use client'

import { useEffect, useRef, useState } from 'react'
import { animate, motion, useInView, useScroll, useTransform, type MotionValue } from 'framer-motion'
import { Check, Plus } from 'lucide-react'
import { SectionHeading } from './SectionHeading'
import { useTiers } from '@/lib/tiers'

const EASE = [0.16, 1, 0.3, 1] as const

/* ── Statement: the rules, read word by word on a dark page ─────────────────────────────── */

const QUOTE = '“A wrong digit invalidates a report. So every figure is read as printed, every charge is matched to its release, and nothing missing is ever assumed.”'
const HIGHLIGHTS = ['wrong', 'digit', 'printed,', 'matched', 'assumed.”']

const RULES = [
    { title: 'The EC comes only from the EC', text: 'Encumbrances are taken from the file you add as the Encumbrance Certificate. They are never rebuilt from the Boja column of a 7/12 or from a recital in a deed.' },
    { title: 'Mortgages are matched, not assumed', text: 'Each mortgage is paired with its release by lender and by date. A release by one bank cannot close another bank’s charge, and a release dated before the mortgage cannot close it either.' },
    { title: 'No clear title on missing papers', text: 'Without an EC or a revenue record, or while a charge subsists, the verdict is conditional. The system enforces this; it is not left to the drafting.' },
    { title: 'What was not read is marked', text: 'A mutation entry number that does not appear in the revenue record produced is flagged in the report itself, so it cannot pass as verified.' },
]

function Word({ word, progress, range }: { word: string; progress: MotionValue<number>; range: [number, number] }) {
    const opacity = useTransform(progress, range, [0.16, 1])
    return <motion.span style={{ opacity }} className={HIGHLIGHTS.includes(word) ? 'italic text-luxury-gold-bright' : undefined}>{word}{' '}</motion.span>
}

export function Statement() {
    const quoteRef = useRef<HTMLQuoteElement>(null)
    const { scrollYProgress } = useScroll({ target: quoteRef, offset: ['start 0.85', 'end 0.55'] })
    const words = QUOTE.split(' ')

    return (
        <section id="rules" className="relative py-28 md:py-40 px-6 md:px-12 bg-luxury-espresso-dark text-luxury-bg overflow-hidden">
            <div className="max-w-5xl mx-auto">
                <div className="flex items-center gap-3 mb-10 font-mono text-[11px] uppercase tracking-[0.22em] text-luxury-gold-bright">
                    <span className="h-px w-8 bg-luxury-gold-bright/60" />
                    Safeguards
                </div>

                <blockquote ref={quoteRef} className="font-serif font-light text-[2rem] sm:text-5xl md:text-[4rem] leading-[1.14] tracking-[-0.01em]">
                    {words.map((word, i) => (
                        <Word key={i} word={word} progress={scrollYProgress} range={[i / words.length, (i + 1) / words.length]} />
                    ))}
                </blockquote>

                <ol className="mt-14 md:mt-20 grid md:grid-cols-2 gap-x-12 border-t border-luxury-bg/15">
                    {RULES.map((r, i) => (
                        <motion.li key={r.title} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true, margin: '-10% 0px' }} transition={{ duration: 0.7, delay: (i % 2) * 0.1, ease: EASE }}
                            className="py-8 border-b border-luxury-bg/15">
                            <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-luxury-gold-bright">Rule {i + 1}</span>
                            <h3 className="mt-3 font-serif text-[1.75rem] leading-tight font-semibold text-luxury-bg">{r.title}</h3>
                            <p className="mt-3 text-[15px] text-luxury-beige/75 leading-relaxed">{r.text}</p>
                        </motion.li>
                    ))}
                </ol>

                <div className="mt-14 grid md:grid-cols-12 gap-6">
                    <p className="md:col-span-5 font-mono text-[11px] uppercase tracking-[0.22em] text-luxury-gold-bright md:pt-6">How rule 4 appears in a report</p>
                    <blockquote className="md:col-span-7 rounded-sm border border-luxury-espresso/15 bg-[#FFFDF8] bg-[repeating-linear-gradient(transparent_0_25px,rgba(140,115,82,0.07)_25px_26px)] px-7 py-6 font-serif text-[17px] leading-[26px] text-luxury-text shadow-[0_30px_60px_-30px_rgba(0,0,0,0.6)]">
                        Thereafter, as per the Mutation Entry No. 9871{' '}
                        <mark className="rounded-[3px] bg-caution-soft px-1 py-0.5 font-sans text-[13.5px] text-caution">[not found in the Revenue Record produced — to be verified]</mark>{' '}
                        dated 12.03.2019 of the revenue records, it transpires that the said land was sold, conveyed and transferred unto and in favour of the developer.
                    </blockquote>
                </div>

                <p className="mt-14 pt-8 border-t border-luxury-bg/15 text-base md:text-lg text-luxury-beige/75 leading-relaxed max-w-3xl md:ml-auto">
                    TitleMatrix prepares a draft. It does not replace the advocate: every report must be reviewed against the source documents before it is signed or relied on.
                </p>
            </div>
        </section>
    )
}

/* ── Numbers ─────────────────────────────────────────────────────────────────────────────── */

const STATS = [
    { to: 2, prefix: '', suffix: '', label: 'Bank formats', description: 'Axis Bank and Jio Credit, each with its own sections and questions' },
    { to: 5, prefix: '3–', suffix: ' min', label: 'From upload to draft', description: 'The title chain, the encumbrance position and a verdict' },
    { to: 5, prefix: '', suffix: '', label: 'Case types', description: 'Builder purchase, resale, balance transfers and loan against property' },
]

function CountUp({ to, prefix, suffix }: { to: number; prefix: string; suffix: string }) {
    const ref = useRef<HTMLSpanElement>(null)
    const inView = useInView(ref, { once: true, margin: '-15% 0px' })
    const [value, setValue] = useState(0)
    useEffect(() => {
        if (!inView) return
        const controls = animate(0, to, { duration: 1.8, ease: EASE, onUpdate: setValue })
        return () => controls.stop()
    }, [inView, to])
    return (
        <span ref={ref} className="tabular-nums whitespace-nowrap">
            {prefix && <span className="text-luxury-gold">{prefix}</span>}{Math.round(value)}<span className="text-luxury-gold">{suffix}</span>
        </span>
    )
}

export function Numbers() {
    const from = Math.min(...useTiers().map(t => t.price))
    const stats = [...STATS, { to: from, prefix: '₹', suffix: '', label: 'Per report, after one free', description: 'No subscription. The price falls as your volume rises' }]
    return (
        <section id="numbers" className="py-24 md:py-32 px-6 md:px-12 bg-luxury-bg">
            <div className="max-w-7xl mx-auto">
                <SectionHeading eyebrow="About TitleMatrix" title={<>The report, <em className="font-medium text-luxury-gold">in numbers</em></>} />
                <div className="mt-14 md:mt-20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-luxury-espresso">
                    {stats.map((stat, i) => (
                        <motion.div key={stat.label} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true, margin: '-10% 0px' }} transition={{ duration: 0.7, delay: i * 0.1, ease: EASE }}
                            className="flex flex-col py-8 lg:py-10 lg:px-8 lg:first:pl-0 lg:last:pr-0 border-b border-luxury-beige lg:border-b-0 lg:border-r lg:last:border-r-0">
                            <div className="font-serif font-semibold text-luxury-text text-7xl lg:text-[5.5rem] leading-none tracking-[-0.02em]">
                                <CountUp to={stat.to} prefix={stat.prefix} suffix={stat.suffix} />
                            </div>
                            <h3 className="mt-6 font-serif text-xl font-semibold text-luxury-text leading-snug">{stat.label}</h3>
                            <p className="mt-2 text-[13px] text-luxury-muted leading-relaxed">{stat.description}</p>
                        </motion.div>
                    ))}
                </div>
            </div>
        </section>
    )
}

/* ── How it works ────────────────────────────────────────────────────────────────────────── */

const STEPS = [
    {
        step: '01', title: 'Choose the type, add the document', subtitle: 'One type per paper',
        description: 'For each paper you pick what it is first: the Encumbrance Certificate, the revenue record, a sale deed, an order, a permission. Then you add the file. The type decides which reader it goes to, so nothing is guessed from a file name.',
        details: ['PDF, JPG and PNG accepted', 'Sale deeds, EC, 7/12 and Village Form 6, NA orders, RERA', 'Nothing is guessed from a file name'],
    },
    {
        step: '02', title: 'Every page is read', subtitle: 'Page by page, at full resolution',
        description: 'Each file is read page by page at full resolution. Deed numbers, dates, areas and names are transcribed as printed, Gujarati included. A figure that cannot be read is reported as not legible, never guessed.',
        details: ['Deed numbers, dates, areas and names as printed', 'Gujarati text and numerals reported in English', 'Illegible figures marked, never guessed'],
    },
    {
        step: '03', title: 'Review, then sign', subtitle: 'A draft in three to five minutes',
        description: 'In three to five minutes you have the draft: the title chain, the encumbrance position, the documents still required, and a verdict. Check it against the papers, then sign it as your own.',
        details: ['Title chain and encumbrance position', 'Documents required before and after disbursement', 'Download as PDF, or as Word to edit'],
    },
]

export function HowItWorks() {
    const [activeStep, setActiveStep] = useState(0)
    return (
        <section id="how" className="py-24 md:py-32 px-6 md:px-12 bg-luxury-secondary border-y border-luxury-beige">
            <div className="max-w-7xl mx-auto grid lg:grid-cols-12 gap-12 lg:gap-16">
                <div className="lg:col-span-5">
                    <div className="lg:sticky lg:top-28">
                        <SectionHeading eyebrow="How it works • 3 steps"
                            title={<>From a bundle of papers to a <em className="font-medium text-luxury-gold">report you can check</em></>}
                            description="Choose what each paper is, add it, and TitleMatrix reads every page into a title report in the bank’s own format." />
                        <ol className="hidden lg:block mt-12 border-l border-luxury-beige">
                            {STEPS.map((item, idx) => {
                                const active = activeStep === idx
                                return (
                                    <li key={item.step} className="relative">
                                        {active && <motion.span layoutId="timeline-active" className="absolute -left-px top-0 bottom-0 w-[2px] bg-luxury-espresso"
                                            transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
                                        <a href={`#step-${item.step}`} aria-current={active ? 'step' : undefined}
                                            className={`flex items-baseline gap-5 pl-6 py-3 transition-colors duration-300 ${active ? 'text-luxury-text' : 'text-luxury-muted/70 hover:text-luxury-text'}`}>
                                            <span className="font-mono text-xs text-luxury-gold-deep">{item.step}</span>
                                            <span className="font-serif text-2xl font-semibold">{item.title}</span>
                                        </a>
                                    </li>
                                )
                            })}
                        </ol>
                    </div>
                </div>

                <ol className="lg:col-span-7">
                    {STEPS.map((item, idx) => (
                        <motion.li key={item.step} id={`step-${item.step}`} onViewportEnter={() => setActiveStep(idx)}
                            viewport={{ margin: '-45% 0px -45% 0px' }} animate={{ opacity: activeStep === idx ? 1 : 0.45 }} transition={{ duration: 0.5 }}
                            className="grid sm:grid-cols-[auto_1fr] gap-x-10 gap-y-4 py-12 md:py-16 border-t border-luxury-espresso/20 first:border-t-0 first:pt-0 scroll-mt-28">
                            <span aria-hidden className="font-serif font-medium text-7xl md:text-8xl leading-[0.8] text-luxury-gold">{item.step}</span>
                            <div>
                                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-luxury-gold-deep">{item.subtitle}</p>
                                <h3 className="mt-3 font-serif text-3xl md:text-4xl font-semibold text-luxury-text">{item.title}</h3>
                                <p className="mt-4 text-[15px] md:text-base text-luxury-muted leading-relaxed max-w-xl">{item.description}</p>
                                <ul className="mt-6 space-y-2.5">
                                    {item.details.map(detail => (
                                        <li key={detail} className="flex items-start gap-3 text-sm text-luxury-text">
                                            <Check className="w-4 h-4 text-luxury-gold shrink-0 mt-0.5" strokeWidth={2.5} />{detail}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </motion.li>
                    ))}
                </ol>
            </div>
        </section>
    )
}

/* ── The report: its real contents page ──────────────────────────────────────────────────── */

// Page numbers are indicative.
const PARTS: [string, string, string][] = [
    ['1', 'Borrower, mortgagor and present owner', '1'],
    ['2', 'Documents verified and scrutinised', '1'],
    ['3', 'Property description and boundaries', '1'],
    ['4', 'Flow of title', '2'],
    ['5–9', 'Tenure, lease, possession and restrictions', '3'],
    ['10', 'Searches, encumbrances and litigation', '4'],
    ['11–24', 'The bank’s questions, answered', '5'],
    ['25', 'Final certificate and opinion', '8'],
    ['', 'Documents required, stage by stage', '9'],
]

export function ReportContents() {
    return (
        <section id="report" className="py-24 md:py-32 px-6 md:px-12 bg-luxury-bg">
            <div className="max-w-7xl mx-auto grid lg:grid-cols-12 gap-12 lg:gap-16 items-start">
                <div className="lg:col-span-5 lg:sticky lg:top-28">
                    <SectionHeading eyebrow="The report • The bank’s format"
                        title={<>The bank’s own format, <em className="font-medium text-luxury-gold">always in the same order</em></>}
                        description="The title chain is built from the revenue record and the registered deeds, oldest entry first. Every charge in the EC is matched with its release. The bank’s questions are answered from the documents, and the documents still needed are listed stage by stage." />
                    <p className="mt-5 text-[15px] md:text-base text-luxury-muted leading-relaxed max-w-2xl">Open the report in the browser, print it, save it as a PDF, or download it in Word and edit it.</p>
                </div>

                <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-10% 0px' }}
                    transition={{ duration: 0.8, ease: EASE }}
                    className="lg:col-span-7 relative rounded-sm border border-luxury-espresso/15 bg-[#FFFDF8] bg-[repeating-linear-gradient(transparent_0_27px,rgba(140,115,82,0.07)_27px_28px)] px-7 md:px-12 py-9 shadow-[0_30px_60px_-30px_rgba(38,30,20,0.45)]">
                    <div className="flex items-end justify-between border-b-2 border-double border-luxury-espresso/40 pb-3">
                        <div>
                            <div className="font-mono text-[10px] tracking-[0.3em] text-luxury-gold-deep">TITLE SEARCH REPORT · AXIS BANK FORMAT</div>
                            <div className="mt-1 font-serif text-3xl font-semibold text-luxury-text leading-tight">Contents</div>
                        </div>
                        <div className="font-mono text-[10px] tracking-[0.2em] text-luxury-muted">PAGE</div>
                    </div>
                    <ol className="mt-4">
                        {PARTS.map(([n, label, page]) => (
                            <li key={label} className={`flex items-baseline gap-3 py-2.5 ${n ? '' : 'pl-[60px]'}`}>
                                {n && <span className="w-12 flex-none font-mono text-[11px] font-bold text-luxury-gold-deep">{n}</span>}
                                <span className={`font-serif leading-6 ${n ? 'text-[19px] font-semibold text-luxury-text' : 'text-[17px] italic text-luxury-muted'}`}>{label}</span>
                                <span className="mb-1 min-w-6 flex-1 self-end border-b border-dotted border-luxury-espresso/30" aria-hidden="true" />
                                <span className="flex-none font-mono text-[12px] text-luxury-muted">{page}</span>
                            </li>
                        ))}
                    </ol>
                    <div className="mt-8 flex items-end justify-between">
                        <div className="grid h-16 w-16 place-items-center rounded-full border-2 border-luxury-gold/40 font-mono text-[7px] tracking-widest text-luxury-gold-deep">SEAL</div>
                        <div className="border-t border-luxury-espresso/30 pt-1 font-mono text-[9px] tracking-[0.2em] text-luxury-muted">ADVOCATE · SIGNATURE</div>
                    </div>
                </motion.div>
            </div>
        </section>
    )
}

/* ── Questions ───────────────────────────────────────────────────────────────────────────── */

const FAQ = [
    { q: 'Is the report a final legal opinion?', a: 'No. It is a draft prepared from the documents you upload. An advocate must check it against the papers and sign it. TitleMatrix does not replace that review.' },
    { q: 'Which documents should I upload?', a: 'Whatever the file has: sale deeds and agreements, the Encumbrance Certificate, 7/12 and Village Form 6 mutation extracts, NA and other orders, development permission, RERA and release deeds. PDF, JPG and PNG are accepted, and every page is read.' },
    { q: 'Does it read Gujarati documents?', a: 'Yes. Gujarati text and numerals are read and reported in English. Old handwritten registers are harder to read than computerised extracts, so check those entries with extra care.' },
    { q: 'What happens if a document is missing?', a: 'The report says so and lists it under documents required. It never assumes a document exists, and it does not certify a clear title without the EC and the revenue record.' },
]

export function Faq() {
    const from = Math.min(...useTiers().map(t => t.price))
    const faq = [...FAQ, { q: 'What does it cost?', a: 'Your first report is free. After that you buy a prepaid pack of reports, from ₹' + from.toLocaleString('en-IN') + ' per report, and the price falls with volume.' }]
    return (
        <section id="faq" className="py-24 md:py-32 px-6 md:px-12 bg-luxury-secondary border-y border-luxury-beige">
            <div className="max-w-7xl mx-auto grid lg:grid-cols-12 gap-12 lg:gap-16">
                <div className="lg:col-span-5">
                    <div className="lg:sticky lg:top-28">
                        <SectionHeading eyebrow="Questions • Before you try it" title={<>Before you <em className="font-medium text-luxury-gold">try it</em></>} />
                    </div>
                </div>
                <div className="lg:col-span-7 border-t border-luxury-espresso">
                    {faq.map(f => (
                        <details key={f.q} className="group border-b border-luxury-beige">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 font-serif text-2xl font-semibold text-luxury-text [&::-webkit-details-marker]:hidden">
                                {f.q}
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-luxury-beige text-luxury-text transition-all duration-300 group-open:rotate-45 group-open:bg-luxury-espresso group-open:border-luxury-espresso group-open:text-luxury-bg">
                                    <Plus className="w-4 h-4" />
                                </span>
                            </summary>
                            <p className="max-w-[64ch] pb-7 text-[15px] md:text-base leading-relaxed text-luxury-muted">{f.a}</p>
                        </details>
                    ))}
                </div>
            </div>
        </section>
    )
}
