import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, MessageCircle, Phone, Mail, Plus } from 'lucide-react'
import Logo from '@/components/Logo'
import HeroStory from '@/components/HeroStory'
import SiteNav from '@/components/SiteNav'
import Reveal from '@/components/Reveal'
import UploadPreview from '@/components/UploadPreview'
import Pricing, { CONTACT } from '@/components/Pricing'

const STEPS = [
    { title: 'Choose the type, add the document', text: 'For each paper you pick what it is first: the Encumbrance Certificate, the revenue record, a sale deed, an order, a permission. Then you add the file. The type decides which reader it goes to, so nothing is guessed from a file name.' },
    { title: 'Every page is read', text: 'Each file is read page by page at full resolution. Deed numbers, dates, areas and names are transcribed as printed, Gujarati included. A figure that cannot be read is reported as not legible, never guessed.' },
    { title: 'Review, then sign', text: 'In three to five minutes you have the draft: the title chain, the encumbrance position, the documents still required, and a verdict. Check it against the papers, then sign it as your own.' },
]

// The report's real contents page. Page numbers are those of the sample report.
const PARTS: [string, string, string][] = [
    ['I', 'Borrower, mortgagor and current ownership', '1'],
    ['II', 'Property description along with boundaries', '1'],
    ['III', 'Documents verified and scrutinised', '2'],
    ['IV', 'Chronological title chain', '3'],
    ['', 'Encumbrance Certificate, row by row', '5'],
    ['V', 'Alerts', '6'],
    ['VI', 'Legal opinion', '7'],
    ['VII', 'Documents required before disbursement', '8'],
    ['VIII', 'Documents required after disbursement', '8'],
    ['IX', 'Final recommendation', '9'],
]

const RULES = [
    { title: 'The EC comes only from the EC', text: 'Encumbrances are taken from the file you add as the Encumbrance Certificate. They are never rebuilt from the Boja column of a 7/12 or from a recital in a deed.' },
    { title: 'Mortgages are matched, not assumed', text: 'Each mortgage is paired with its release by lender and by date. A release by one bank cannot close another bank’s charge, and a release dated before the mortgage cannot close it either.' },
    { title: 'No clear title on missing papers', text: 'Without an EC or a revenue record, or while a charge subsists, the verdict is conditional. The system enforces this; it is not left to the drafting.' },
    { title: 'What was not read is marked', text: 'A mutation entry number that does not appear in the revenue record produced is flagged in the report itself, so it cannot pass as verified.' },
]

const CASES: [string, string][] = [
    ['Builder purchase', 'Builder’s title to the land · development permission and RERA · release of the unit from the project loan'],
    ['Resale', 'Seller’s acquisition deed · unbroken chain to the seller · discharge of earlier mortgages'],
    ['Balance transfer', 'Existing lender’s charge · original deeds it holds · release on takeover'],
    ['Seller balance transfer', 'Seller’s loan cleared from the sale consideration · release as a pre-disbursement condition'],
    ['Loan against property', 'Owner’s title and possession · subsisting charges · enforceability of the security'],
]

const FAQ = [
    { q: 'Is the report a final legal opinion?', a: 'No. It is a draft prepared from the documents you upload. An advocate must check it against the papers and sign it. TitleMatrix does not replace that review.' },
    { q: 'Which documents should I upload?', a: 'Whatever the file has: sale deeds and agreements, the Encumbrance Certificate, 7/12 and Village Form 6 mutation extracts, NA and other orders, development permission, RERA and release deeds. PDF, JPG and PNG are accepted, and every page is read.' },
    { q: 'Does it read Gujarati documents?', a: 'Yes. Gujarati text and numerals are read and reported in English. Old handwritten registers are harder to read than computerised extracts, so check those entries with extra care.' },
    { q: 'What happens if a document is missing?', a: 'The report says so and lists it under documents required. It never assumes a document exists, and it does not certify a clear title without the EC and the revenue record.' },
    { q: 'What does it cost?', a: 'Your first report is free. After that you pay per report, from ₹149, and the price falls with volume.' },
]

// One section of the page: a margin label on the left (numbered like the sections of a deed) and
// the content on the right. The margin is what stops every section looking like the same block.
function Section({ n, label, id, deep, children }: { n: number; label: string; id?: string; deep?: boolean; children: ReactNode }) {
    return (
        <section id={id} className={`scroll-mt-16 border-t border-line ${deep ? 'bg-paper-deep' : ''}`}>
            <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-x-12 gap-y-6 px-6 py-20 lg:grid-cols-[148px_minmax(0,1fr)] lg:px-8 lg:py-28">
                <div className="meta lg:pt-3.5"><span className="text-seal">§ {n}</span><span className="ml-3">{label}</span></div>
                <div className="min-w-0">{children}</div>
            </div>
        </section>
    )
}

export default function Home() {
    return (
        <div className="min-h-screen bg-paper text-ink">
            <SiteNav />

            {/* hero + scroll story: the report page pins, grows, and five checks play out on it */}
            <HeroStory />

            {/* § 1 — how it works: the steps beside the real screen */}
            <Section n={1} label="How it works" id="how">
                <Reveal><h2 className="display max-w-[20ch] text-[34px] md:text-[44px]">From a bundle of papers to a report you can check</h2></Reveal>
                <div className="mt-14 grid grid-cols-1 items-start gap-12 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                    <div role="list">
                        {STEPS.map((s, i) => (
                            <Reveal key={s.title} delay={i * 80}>
                                <div role="listitem" className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-2 border-t border-line-strong py-6">
                                    <span className="font-serif text-[28px] leading-8 text-ink-3">{i + 1}</span>
                                    <div>
                                        <h3 className="text-[18px] leading-7 font-medium">{s.title}</h3>
                                        <p className="mt-2 text-[15px] leading-[25px] text-ink-2">{s.text}</p>
                                    </div>
                                </div>
                            </Reveal>
                        ))}
                    </div>
                    <Reveal delay={120}>
                        <UploadPreview />
                        <p className="meta mt-4">The New report screen, with sample files</p>
                    </Reveal>
                </div>
            </Section>

            {/* § 2 — the report: its contents page */}
            <Section n={2} label="The report" id="report" deep>
                <div className="grid grid-cols-1 items-start gap-12 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                    <Reveal>
                        <h2 className="display text-[34px] md:text-[44px]">Nine parts, always in the same order</h2>
                        <p className="mt-6 max-w-[32rem] text-[16px] leading-[26px] text-ink-2">
                            The title chain is built from the revenue record and the registered deeds, oldest entry first. The EC is set out row by row with the status of every charge. What is missing is listed, not glossed over.
                        </p>
                        <p className="mt-4 max-w-[32rem] text-[16px] leading-[26px] text-ink-2">
                            Open the report in the browser, print it, or save it as a PDF.
                        </p>
                    </Reveal>
                    {/* a paper page, so it keeps paper colours in the dark theme too */}
                    <Reveal delay={120}>
                        <div data-theme="light" className="rounded-[6px] border border-line-strong bg-white px-8 py-8 md:px-10" style={{ boxShadow: 'var(--shadow-sheet)' }}>
                            <div className="flex items-baseline justify-between border-b-2 border-ink pb-3">
                                <span className="font-serif text-[20px] leading-7 text-ink">Contents</span>
                                <span className="meta">Legal scrutiny report</span>
                            </div>
                            <ol className="mt-3">
                                {PARTS.map(([n, label, page]) => (
                                    <li key={label} className={`flex items-baseline gap-3 py-2 ${n ? '' : 'pl-11'}`}>
                                        {n && <span className="reg w-8 flex-none text-[12px] leading-5 text-ink-3">{n}</span>}
                                        <span className={`font-serif leading-6 whitespace-nowrap ${n ? 'text-[16px] text-ink' : 'text-[15px] text-ink-2'}`}>{label}</span>
                                        <span className="mb-1 min-w-6 flex-1 self-end border-b border-dotted border-ink-3/50" aria-hidden="true" />
                                        <span className="reg flex-none text-[13px] leading-5 text-ink-2">{page}</span>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </Reveal>
                </div>
            </Section>

            {/* § 3 — the rules, and what a flag looks like in a real report */}
            <Section n={3} label="Safeguards">
                <Reveal><h2 className="display max-w-[22ch] text-[34px] md:text-[44px]">A wrong digit invalidates a report, so the rules are strict</h2></Reveal>
                <div className="mt-14">
                    {RULES.map((r, i) => (
                        <Reveal key={r.title} delay={i * 60}>
                            <div className="grid grid-cols-1 gap-x-10 gap-y-2 border-t border-line-strong py-6 md:grid-cols-[72px_minmax(0,4fr)_minmax(0,6fr)]">
                                <span className="reg text-[13px] leading-7 text-seal">Rule {i + 1}</span>
                                <h3 className="text-[18px] leading-7 font-medium">{r.title}</h3>
                                <p className="text-[15px] leading-[25px] text-ink-2">{r.text}</p>
                            </div>
                        </Reveal>
                    ))}
                </div>
                <Reveal>
                    <figure className="mt-10 grid grid-cols-1 gap-x-10 gap-y-4 md:grid-cols-[72px_minmax(0,1fr)]">
                        <figcaption className="meta md:col-start-2">How rule 4 appears in a report</figcaption>
                        <blockquote data-theme="light" className="rounded-[6px] border border-line-strong bg-white px-6 py-5 font-serif text-[15.5px] leading-[26px] text-ink md:col-start-2" style={{ boxShadow: 'var(--shadow-sheet)' }}>
                            Thereafter, as per the Mutation Entry No. 9871{' '}
                            <mark className="rounded-[3px] bg-caution-soft px-1 py-0.5 font-sans text-[13.5px] text-caution">[not found in the Revenue Record produced — to be verified]</mark>{' '}
                            dated 12.03.2019 of the revenue records, it transpires that the said land was sold, conveyed and transferred unto and in favour of the developer.
                        </blockquote>
                    </figure>
                </Reveal>
                <Reveal><p className="note mt-10 max-w-[60rem]">TitleMatrix prepares a draft. It does not replace the advocate: every report must be reviewed against the source documents before it is signed or relied on.</p></Reveal>
            </Section>

            {/* § 4 — case types, as a schedule */}
            <Section n={4} label="Case types" id="cases" deep>
                <Reveal><h2 className="display max-w-[20ch] text-[34px] md:text-[44px]">Five case types, each with its own checks</h2></Reveal>
                <Reveal delay={100}>
                    <div className="mt-12 border-b border-line-strong">
                        <div className="hidden grid-cols-[minmax(0,3fr)_minmax(0,8fr)] gap-10 border-t border-line-strong py-3 text-[13px] leading-5 text-ink-3 md:grid">
                            <span>Case type</span><span>What the report verifies</span>
                        </div>
                        {CASES.map(([name, checks]) => (
                            <div key={name} className="grid grid-cols-1 gap-x-10 gap-y-1 border-t border-line-strong py-5 md:grid-cols-[minmax(0,3fr)_minmax(0,8fr)]">
                                <h3 className="text-[17px] leading-7 font-medium">{name}</h3>
                                <p className="text-[15px] leading-7 text-ink-2">{checks}</p>
                            </div>
                        ))}
                    </div>
                </Reveal>
            </Section>

            {/* § 5 — plans: the one price list */}
            <Section n={5} label="Plans" id="plans">
                <Reveal>
                    <h2 className="display max-w-[22ch] text-[34px] md:text-[44px]">Pay per report. The more you run, the less each one costs</h2>
                    <p className="mt-5 max-w-[40rem] text-[16px] leading-[26px] text-ink-2">No subscription and no lock-in. Start with a free report, then choose the volume that fits your practice.</p>
                </Reveal>
                <Reveal delay={100}><div className="mt-12"><Pricing /></div></Reveal>
            </Section>

            {/* § 6 — questions */}
            <Section n={6} label="Questions">
                <Reveal><h2 className="display text-[34px] md:text-[44px]">Before you try it</h2></Reveal>
                <Reveal delay={100}>
                    <div className="mt-10 max-w-[820px] border-b border-line-strong">
                        {FAQ.map(f => (
                            <details key={f.q} className="group border-t border-line-strong">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[17px] leading-7 font-medium text-ink [&::-webkit-details-marker]:hidden">
                                    {f.q}
                                    <Plus size={18} strokeWidth={1.5} className="flex-none text-ink-3 transition-transform duration-200 group-open:rotate-45" />
                                </summary>
                                <p className="max-w-[64ch] pb-6 text-[15px] leading-[25px] text-ink-2">{f.a}</p>
                            </details>
                        ))}
                    </div>
                </Reveal>
            </Section>

            {/* closing action */}
            <section className="border-t border-line bg-paper-deep">
                <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-8 px-6 py-20 md:flex-row md:items-end lg:px-8 lg:py-24">
                    <div>
                        <h2 className="display text-[40px] md:text-[56px]">Try it on a real file</h2>
                        <p className="mt-4 max-w-[36rem] text-[17px] leading-7 text-ink-2">Your first report is free. Sign in with Google, upload the documents, and compare the draft with your own reading of the papers</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <Link href="/login?signup=1" className="btn btn-accent btn-lg">Start with one free report<ArrowRight size={16} strokeWidth={1.5} /></Link>
                        <a href="#plans" className="btn btn-secondary btn-lg">See plans</a>
                    </div>
                </div>
            </section>

            <footer className="border-t border-line">
                <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-6 py-14 md:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,4fr)] lg:px-8">
                    <div>
                        <Logo />
                        <p className="mt-4 max-w-[34ch] text-[14px] leading-[22px] text-ink-2">Legal scrutiny reports for Gujarat property titles, drafted from the documents and reviewed by an advocate.</p>
                    </div>
                    <nav className="flex flex-col gap-2.5 text-[14px] leading-5 text-ink-2" aria-label="Footer">
                        <a href="#how" className="self-start transition-colors duration-150 hover:text-ink">How it works</a>
                        <a href="#report" className="self-start transition-colors duration-150 hover:text-ink">The report</a>
                        <a href="#cases" className="self-start transition-colors duration-150 hover:text-ink">Case types</a>
                        <a href="#plans" className="self-start transition-colors duration-150 hover:text-ink">Plans</a>
                        <Link href="/login" className="self-start transition-colors duration-150 hover:text-ink">Sign in</Link>
                    </nav>
                    <div className="flex flex-col gap-2.5 text-[14px] leading-5 text-ink-2">
                        <a className="inline-flex items-center gap-2.5 self-start transition-colors duration-150 hover:text-ink" href={'tel:' + CONTACT.tel}><Phone size={15} strokeWidth={1.5} className="text-ink-3" /><span className="reg">{CONTACT.phone}</span></a>
                        <a className="inline-flex items-center gap-2.5 self-start transition-colors duration-150 hover:text-ink" href={'mailto:' + CONTACT.email}><Mail size={15} strokeWidth={1.5} className="text-ink-3" />{CONTACT.email}</a>
                        <a className="inline-flex items-center gap-2.5 self-start transition-colors duration-150 hover:text-ink" target="_blank" rel="noopener noreferrer" href={'https://wa.me/' + CONTACT.wa}><MessageCircle size={15} strokeWidth={1.5} className="text-ink-3" />WhatsApp</a>
                    </div>
                </div>
                <div className="border-t border-line">
                    <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-6 py-5 md:flex-row md:items-center md:justify-between lg:px-8">
                        <span className="meta">© 2026 TitleMatrix · Gujarat, India</span>
                        <span className="meta">Reports are drafts for review by a qualified advocate</span>
                    </div>
                </div>
            </footer>
        </div>
    )
}
