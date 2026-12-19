import { Check } from 'lucide-react'

// The landing page's one rich moment: a page of the report itself, drawn in code.
// Particulars are invented for the sample — no real party, survey or deed is shown.
//
// `step` drives the scroll story:  -1 = the plain page (hero, small screens)
//                                  0-4 = that check is in progress (its part is lit, later parts wait)
//                                  5   = every check passed
// Which check each part of the page belongs to:
const CHAIN = [
    { check: 0, tag: 'Entry 2302', date: '14.02.1995', text: 'The holder died; the names of his legal heirs were mutated in the revenue record.' },
    { check: 1, tag: 'Entry 2933', date: '25.05.2004', text: 'Sale of the land admeasuring 14366 Sq. Mtrs. to the housing society, registered under Sr. No. 6704.' },
    { check: 1, tag: 'Entry 5815', date: '30.06.2021', text: 'Survey No. 148 divided; New Survey No. 148/001 recorded in the name of the developer.' },
    { check: 2, tag: 'Order', date: '20.01.2022', text: 'Development Permission granted and construction plans approved.' },
    { check: 2, tag: 'Sr. No. 3342', date: '05.02.2026', text: 'Agreement for sale of Flat No. 401 unto and in favour of the proposed purchaser.' },
]
const EC_CHECK = 3, VERDICT_CHECK = 4

type State = 'plain' | 'waiting' | 'active' | 'done'
const stateOf = (step: number, check: number): State => step < 0 ? 'plain' : step < check ? 'waiting' : step === check ? 'active' : 'done'
const partClass = (s: State) => 'story-part ' + (s === 'waiting' ? 'opacity-25' : s === 'done' ? 'opacity-70' : 'opacity-100')

export default function ReportPreview({ step = -1 }: { step?: number }) {
    const ec = stateOf(step, EC_CHECK), verdict = stateOf(step, VERDICT_CHECK)
    const story = step >= 0
    return (
        // data-theme="light": this is a paper document, so it keeps paper and ink inside a dark page
        <div data-theme="light" className="relative select-none" aria-label="Sample page of a legal scrutiny report">
            {/* the sheet underneath */}
            <div className="absolute inset-0 translate-x-3 translate-y-3 rounded-[6px] border border-line bg-[#fbf8f2]" />
            <div className="relative rounded-[6px] border border-line-strong bg-white px-8 pt-7 pb-24" style={{ boxShadow: 'var(--shadow-sheet)' }}>
                <div className="flex items-start justify-between gap-6 border-b-2 border-ink pb-3">
                    <div>
                        <div className="text-[15px] font-semibold leading-5 text-ink">TitleMatrix</div>
                        <div className="meta mt-0.5">Legal scrutiny report</div>
                    </div>
                    <div className="meta text-right leading-[18px]">
                        <div>Ref. TM/2026/0412</div>
                        <div>Report date 09.02.2026</div>
                    </div>
                </div>

                <div className="mt-5 bg-ink px-3 py-1.5 text-[12px] leading-4 font-medium text-paper">Part IV — Chronological title chain and history of property</div>

                {/* the chain of title: the product's signature line */}
                <ol className="relative mt-3">
                    <span className="absolute left-[13px] top-4 bottom-4 w-px bg-line-strong" aria-hidden="true" />
                    {CHAIN.map((c, i) => {
                        const s = stateOf(step, c.check)
                        const filled = s === 'done' || (s === 'plain' && i === CHAIN.length - 1)
                        return (
                            <li key={c.tag} className={`relative flex gap-4 rounded-md px-2 py-1.5 ${partClass(s)} ${s === 'active' ? 'bg-seal-soft' : 'bg-transparent'}`}>
                                <span className={`relative mt-[5px] flex h-[11px] w-[11px] flex-none items-center justify-center rounded-full border-2 transition-colors duration-300 ${filled ? 'border-seal bg-seal' : s === 'active' ? 'border-seal bg-white' : 'border-ink-2 bg-white'}`}>
                                    {s === 'done' && <Check key="tick" size={7} strokeWidth={4} className="pop text-white" />}
                                </span>
                                <div className="min-w-0">
                                    <div className="reg text-[11px] leading-4 text-ink-3">{c.tag} · {c.date}</div>
                                    <div className="font-serif text-[13.5px] leading-[19px] text-ink">{c.text}</div>
                                </div>
                            </li>
                        )
                    })}
                </ol>

                <div className={`mt-3 rounded-md px-2 py-1.5 ${partClass(ec)} ${ec === 'active' ? 'bg-seal-soft' : 'bg-transparent'}`}>
                    <div className="text-[12px] leading-4 font-medium text-ink">Details of Encumbrance Certificate</div>
                    <table className="mt-2 w-full border-collapse text-[11.5px] leading-4">
                        <thead>
                            <tr className="bg-raised text-left text-ink-2">
                                <th className="px-2 py-1.5 font-medium">Type</th>
                                <th className="px-2 py-1.5 font-medium">Deed no.</th>
                                <th className="px-2 py-1.5 font-medium">Date</th>
                                <th className="px-2 py-1.5 font-medium">Status</th>
                            </tr>
                        </thead>
                        <tbody className="text-ink">
                            <tr className="border-b border-line">
                                <td className="px-2 py-1.5">Mortgage Deed</td><td className="reg px-2 py-1.5">37424</td><td className="reg px-2 py-1.5">24.08.2022</td>
                                <td className="px-2 py-1.5 text-ok">Discharged vide No. 41210</td>
                            </tr>
                            <tr>
                                <td className="px-2 py-1.5">Reconveyance Deed</td><td className="reg px-2 py-1.5">41210</td><td className="reg px-2 py-1.5">11.12.2025</td>
                                <td className="px-2 py-1.5 text-ok">Charge released</td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                {/* the verdict: in the story it lands only when the last check is reached */}
                {(!story || verdict !== 'waiting') && (
                    <div className="absolute bottom-7 right-10">
                        <span key={story ? 'slam' : 'plain'} className={`stamp relative bg-white/80 ${story ? 'stamp-slam' : ''}`}>
                            {story && <span className="stamp-ring" aria-hidden="true" />}
                            <span>Clear title</span>
                            <span>subject to conditions</span>
                        </span>
                    </div>
                )}
            </div>
        </div>
    )
}
