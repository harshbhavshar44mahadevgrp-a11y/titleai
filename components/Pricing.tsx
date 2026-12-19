import { MessageCircle, Phone, Mail } from 'lucide-react'
import { TIERS } from '@/lib/costing'

// The one price list. Payment is arranged by contact until online payment is connected, so every
// "buy" action opens WhatsApp with the chosen tier named.
export const CONTACT = { phone: '+91 95122 69191', tel: '+919512269191', wa: '919512269191', email: 'info@titlematrixai.com' }

const waLink = (text: string) => 'https://wa.me/' + CONTACT.wa + '?text=' + encodeURIComponent(text)

export default function Pricing() {
    return (
        <div>
            <div className="card overflow-hidden">
                {/* the free report */}
                <div className="flex flex-col gap-1 border-b border-line bg-seal-soft/60 px-6 py-4 md:flex-row md:items-center md:justify-between">
                    <div className="text-[15px] leading-[22px] font-medium text-ink">Your first report is free</div>
                    <div className="text-[14px] leading-5 text-ink-2">Every new account includes one complete report, no payment needed</div>
                </div>

                {/* the rate card */}
                <div className="hidden grid-cols-[1.1fr_0.9fr_1fr_2.2fr_auto] gap-6 border-b border-line-strong px-6 py-2.5 text-[13px] leading-5 text-ink-3 lg:grid">
                    <span>Plan</span><span>Reports</span><span>Per report</span><span>Includes</span><span className="w-[132px]" />
                </div>
                {TIERS.map(t => (
                    <div key={t.name} className="grid grid-cols-2 items-center gap-x-6 gap-y-3 border-b border-line px-6 py-5 last:border-b-0 lg:grid-cols-[1.1fr_0.9fr_1fr_2.2fr_auto]">
                        <div className="text-[15px] leading-[22px] font-medium text-ink">{t.name}</div>
                        <div className="reg text-[14px] leading-5 text-ink-2 lg:text-left text-right">{t.range}</div>
                        <div className="flex items-baseline gap-2">
                            <span className="reg text-[24px] leading-8 font-medium text-ink">₹{t.price}</span>
                            {t.saving && <span className="reg text-[12px] leading-4 text-ok">{t.saving}</span>}
                        </div>
                        <div className="col-span-2 text-[14px] leading-[22px] text-ink-2 lg:col-span-1">{t.includes}</div>
                        <a className="btn btn-secondary col-span-2 lg:col-span-1 lg:w-[132px]" target="_blank" rel="noopener noreferrer"
                            href={waLink('Hello, I would like the TitleMatrix ' + t.name + ' plan (' + t.range + ' reports at Rs ' + t.price + ' per report).')}>
                            Request plan
                        </a>
                    </div>
                ))}
            </div>

            <p className="mt-4 text-[13px] leading-5 text-ink-3">Prices are per report, in rupees. The per-report price falls as the number of reports rises. For 1,000 reports or more, ask for a custom rate.</p>

            {/* contact */}
            <div className="mt-8 flex flex-col gap-4 border-t border-line pt-8 md:flex-row md:items-center md:justify-between">
                <div>
                    <h2 className="section-title">Buy a plan or ask a question</h2>
                    <p className="mt-1 text-[14px] leading-[22px] text-ink-2">Plans are activated by our team. Message us with the plan you need and the Google account you sign in with.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <a className="btn btn-accent" target="_blank" rel="noopener noreferrer" href={waLink('Hello, I have a question about TitleMatrix pricing.')}><MessageCircle size={16} strokeWidth={1.5} />WhatsApp</a>
                    <a className="btn btn-secondary" href={'tel:' + CONTACT.tel}><Phone size={16} strokeWidth={1.5} /><span className="reg">{CONTACT.phone}</span></a>
                    <a className="btn btn-secondary" href={'mailto:' + CONTACT.email}><Mail size={16} strokeWidth={1.5} />{CONTACT.email}</a>
                </div>
            </div>
        </div>
    )
}
