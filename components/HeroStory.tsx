"use client"
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, ArrowDown, Check } from 'lucide-react'
import ReportPreview from './ReportPreview'

// The five checks the story walks through. Each one lights up its part of the report page.
const CHECKS = [
    {
        title: 'Find the root of title',
        body: 'The chain starts at the oldest entry the revenue record shows. Mutation entries are read from the 7/12 and Village Form 6, with Gujarati numerals converted and every date kept day first.',
        facts: ['Source: revenue record', 'Entry 2302'],
    },
    {
        title: 'Follow every transfer',
        body: 'Each sale, inheritance and order becomes one event, in date order. A mutation entry and the deed it records describe the same transfer, so they are written once, not twice.',
        facts: ['2 transfers', 'Deed Sr. No. 6704'],
    },
    {
        title: 'Reach the present owner',
        body: 'Permissions, and finally the document in favour of the purchaser, are taken from the deeds themselves. Every page of every deed is read, including schedules and boundaries.',
        facts: ['Development permission', 'Sr. No. 3342'],
    },
    {
        title: 'Match each mortgage with its release',
        body: 'Encumbrances are read only from the file tagged as the EC. Each mortgage is paired with its release by lender and by date, so one bank’s release can never close another bank’s charge.',
        facts: ['2 EC rows', 'Charge discharged'],
    },
    {
        title: 'Give the verdict',
        body: 'A clear title is certified only when ownership, the chain, the encumbrances and the revenue record all stand. Anything still open is listed as a condition, never left out.',
        facts: ['Verdict: conditional', 'Conditions listed'],
    },
]

const NAV = 64                       // height of the sticky navigation the stage sits under
const INTRO = 0.1, OUTRO = 0.88      // share of the scroll used to grow the page in, and to let it go
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }

export default function HeroStory() {
    const track = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null)
    const textCol = useRef<HTMLDivElement>(null), heroText = useRef<HTMLDivElement>(null), outro = useRef<HTMLDivElement>(null)
    const sheet = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null)
    const [step, setStep] = useState(-1)   // -1 hero · 0-4 checks · 5 all passed

    useEffect(() => {
        const mq = window.matchMedia('(min-width: 1024px) and (prefers-reduced-motion: no-preference)')
        let raf = 0, dx = 0, s0 = 1, s1 = 1, last = -2

        const clear = () => {
            for (const el of [sheet.current, heroText.current, outro.current, panel.current]) if (el) el.removeAttribute('style')
            if (last !== -1) { last = -1; setStep(-1) }
        }
        const update = () => {
            raf = 0
            const t = track.current, st = stage.current, sh = sheet.current
            if (!t || !st || !sh || !mq.matches) return
            const total = t.offsetHeight - st.offsetHeight
            const p = total > 0 ? clamp((NAV - t.getBoundingClientRect().top) / total) : 0

            // m: 0 = the page sits in the hero, 1 = enlarged on the left for the checks
            const m = smooth(0, INTRO, p) * (1 - smooth(OUTRO + 0.02, 0.98, p))
            sh.style.transform = `translate3d(${-dx * m}px,0,0) scale(${s0 + (s1 - s0) * m})`

            const heroOut = smooth(0, INTRO * 0.7, p)
            if (heroText.current) { heroText.current.style.opacity = String(1 - heroOut); heroText.current.style.transform = `translate3d(${-24 * heroOut}px,0,0)`; heroText.current.style.pointerEvents = heroOut > 0.5 ? 'none' : '' }
            const outroIn = smooth(0.94, 1, p)
            if (outro.current) { outro.current.style.opacity = String(outroIn); outro.current.style.transform = `translate3d(0,${10 * (1 - outroIn)}px,0)`; outro.current.style.pointerEvents = outroIn > 0.5 ? '' : 'none' }
            const panelIn = smooth(INTRO * 0.8, INTRO * 1.25, p) * (1 - smooth(OUTRO, OUTRO + 0.03, p))
            if (panel.current) { panel.current.style.opacity = String(panelIn); panel.current.style.transform = `translate3d(${16 * (1 - panelIn)}px,0,0)`; panel.current.style.pointerEvents = panelIn > 0.5 ? '' : 'none' }

            const prog = clamp((p - INTRO) / (OUTRO - INTRO)) * CHECKS.length     // 0 … 5, fractional
            if (bar.current) bar.current.style.setProperty('--prog', prog.toFixed(3))
            const next = p < INTRO ? -1 : p >= OUTRO ? CHECKS.length : Math.min(CHECKS.length - 1, Math.floor(prog))
            if (next !== last) { last = next; setStep(next) }
        }
        const measure = () => {
            const st = stage.current, sh = sheet.current, tc = textCol.current, pn = panel.current
            if (!st || !sh || !tc || !pn) return
            if (!mq.matches) { clear(); return }
            sh.style.transform = 'none'
            dx = sh.getBoundingClientRect().left - tc.getBoundingClientRect().left
            // grow as far as the viewport allows; on a short screen the page is fitted instead of cut off
            const fit = (st.clientHeight - 56) / sh.offsetHeight
            s0 = Math.min(1, fit); s1 = Math.min(1.14, fit)
            pn.style.left = Math.round(tc.offsetLeft + sh.offsetWidth * s1 + 56) + 'px'
            update()
        }
        const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }

        measure()
        window.addEventListener('scroll', onScroll, { passive: true })
        window.addEventListener('resize', measure)
        mq.addEventListener('change', measure)
        // fonts arriving change the sheet's height
        document.fonts?.ready.then(measure).catch(() => { })
        return () => {
            window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', measure); mq.removeEventListener('change', measure)
            if (raf) cancelAnimationFrame(raf)
        }
    }, [])

    const current = step >= 0 && step < CHECKS.length ? CHECKS[step] : null
    const passed = clamp(step, 0, CHECKS.length)

    return (
        <>
            <section ref={track} className="story-track relative">
                <div ref={stage} className="story-stage">
                    <div className="relative mx-auto grid h-full max-w-[1200px] grid-cols-1 items-center gap-12 px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16 lg:px-8">
                        {/* left column: the hero text, and at the very end the closing line */}
                        <div ref={textCol} className="relative">
                            <div ref={heroText} className="will-change-transform"><div className="rise">
                                <div className="meta">Gujarat property titles</div>
                                <h1 className="display mt-4 text-[40px] text-ink md:text-[56px] lg:text-[60px]">Title search reports, drafted from the documents themselves</h1>
                                <p className="mt-6 max-w-[34rem] text-[18px] leading-7 text-ink-2">
                                    Upload the deeds, the Encumbrance Certificate and the 7/12. TitleMatrix reads every page and drafts the legal scrutiny report for an advocate to review and sign
                                </p>
                                <div className="mt-8 flex flex-wrap items-center gap-3">
                                    <Link href="/login?signup=1" className="btn btn-accent btn-lg">Start with one free report<ArrowRight size={16} strokeWidth={1.5} /></Link>
                                    <a href="#how" className="btn btn-secondary btn-lg">See how it works</a>
                                </div>
                                <div className="mt-10 hidden items-center gap-2 text-[13px] leading-5 text-ink-3 lg:flex motion-reduce:hidden">
                                    <ArrowDown size={14} strokeWidth={1.5} />Scroll to follow one report through its five checks
                                </div>
                            </div></div>
                            <div ref={outro} className="pointer-events-none absolute inset-0 hidden flex-col justify-center opacity-0 will-change-transform lg:flex" aria-hidden={step < CHECKS.length}>
                                <div className="tag tag-ok self-start"><Check size={12} strokeWidth={2.5} />Five checks passed</div>
                                <h2 className="display mt-5 text-[40px] text-ink lg:text-[48px]">That was one report. Yours takes three to five minutes</h2>
                                <p className="mt-5 max-w-[32rem] text-[17px] leading-7 text-ink-2">Every figure in it is there for you to check against the source before you sign</p>
                                <div className="mt-8"><Link href="/login?signup=1" className="btn btn-accent btn-lg" tabIndex={step < CHECKS.length ? -1 : 0}>Start with one free report<ArrowRight size={16} strokeWidth={1.5} /></Link></div>
                            </div>
                        </div>

                        {/* right column: the report page. On scroll it slides left and grows. */}
                        <div className="rise-2 lg:pl-4">
                            <div ref={sheet} className="origin-left will-change-transform">
                                <ReportPreview step={step} />
                            </div>
                            <div className="meta mt-6 pl-1 lg:hidden">Sample page, with invented particulars</div>
                        </div>

                        {/* the panel that explains the check in progress (wide screens only) */}
                        <div ref={panel} className="pointer-events-none absolute inset-y-0 right-6 hidden items-center opacity-0 will-change-transform lg:right-8 lg:flex" aria-live="polite">
                            <div className="w-full">
                                <div className="flex items-baseline justify-between">
                                    <span className="meta">Title check</span>
                                    <span className="reg text-[13px] leading-5 text-ink-2"><span className="text-ink">{passed}</span> / {CHECKS.length} passed</span>
                                </div>
                                {/* five segments; the one in progress fills as you scroll */}
                                <div ref={bar} className="mt-3 flex gap-1.5" style={{ '--prog': 0 } as React.CSSProperties}>
                                    {CHECKS.map((c, i) => (
                                        <span key={c.title} className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                                            <span className="block h-full origin-left rounded-full bg-seal" style={{ transform: `scaleX(clamp(0, calc(var(--prog) - ${i}), 1))` }} />
                                        </span>
                                    ))}
                                </div>

                                {current && (
                                    <div key={step} className="rise mt-10">
                                        <div className="flex items-center gap-3">
                                            <span className="reg flex h-7 w-7 flex-none items-center justify-center rounded-full border border-seal text-[12px] leading-none text-seal">{step + 1}</span>
                                            <span className="meta">Check {step + 1} of {CHECKS.length}</span>
                                        </div>
                                        <h2 className="display mt-4 text-[32px] text-ink xl:text-[36px]">{current.title}</h2>
                                        <p className="mt-4 text-[16px] leading-[26px] text-ink-2">{current.body}</p>
                                        <div className="mt-6 flex flex-wrap gap-2">
                                            {current.facts.map(f => <span key={f} className="tag">{f}</span>)}
                                        </div>
                                    </div>
                                )}

                                <ol className="mt-10 flex flex-col gap-2 border-t border-line pt-6">
                                    {CHECKS.map((c, i) => (
                                        <li key={c.title} className={`flex items-center gap-2.5 text-[13px] leading-5 transition-colors duration-300 ${i < passed ? 'text-ink-2' : i === step ? 'text-ink' : 'text-ink-3'}`}>
                                            <span className={`flex h-4 w-4 flex-none items-center justify-center rounded-full transition-colors duration-300 ${i < passed ? 'bg-seal text-on-seal' : i === step ? 'border border-seal' : 'border border-line-strong'}`}>
                                                {i < passed && <Check size={10} strokeWidth={3} className="pop" />}
                                            </span>
                                            {c.title}
                                        </li>
                                    ))}
                                </ol>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* the same five checks as a plain list: small screens, and anyone who prefers reduced motion */}
            <section className="story-fallback border-t border-line">
                <div className="mx-auto max-w-[1200px] px-6 py-16 lg:px-8">
                    <h2 className="display text-[32px]">Five checks on every report</h2>
                    <ol className="mt-8 flex flex-col gap-3">
                        {CHECKS.map((c, i) => (
                            <li key={c.title} className="card p-5">
                                <div className="meta">Check {i + 1} of {CHECKS.length}</div>
                                <h3 className="mt-2 text-[17px] leading-6 font-medium text-ink">{c.title}</h3>
                                <p className="mt-1.5 text-[15px] leading-[24px] text-ink-2">{c.body}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>
        </>
    )
}
