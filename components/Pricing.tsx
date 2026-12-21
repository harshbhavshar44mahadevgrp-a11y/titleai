"use client"
import { ArrowUpRight, MessageCircle, Phone, Mail } from 'lucide-react'
import { savingOf } from '@/lib/costing'
import { useTiers } from '@/lib/tiers'

// The one price list. Payment is arranged by contact until online payment is connected, so every
// "buy" action opens WhatsApp with the chosen tier named.
export const CONTACT = { phone: '+91 95122 69191', tel: '+919512269191', wa: '919512269191', email: 'info@titlematrixai.com' }

const waLink = (text: string) => 'https://wa.me/' + CONTACT.wa + '?text=' + encodeURIComponent(text)

export default function Pricing() {
    const tiers = useTiers()
    return (
        <div className="rounded-2xl border border-luxury-beige bg-white shadow-luxury overflow-hidden">
            {/* the free report */}
            <div className="flex flex-col gap-1 border-b border-luxury-beige bg-luxury-secondary/60 px-7 md:px-10 py-5 md:flex-row md:items-center md:justify-between">
                <div className="font-serif text-2xl font-semibold text-luxury-text whitespace-nowrap">Your first report is <em className="text-luxury-gold">free</em></div>
                <div className="text-[13px] text-luxury-muted">Every new account includes one complete report, no payment needed</div>
            </div>

            {/* the rate card */}
            <div className="px-7 md:px-10">
                {tiers.map(t => (
                    <div key={t.name} className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 border-b border-luxury-beige py-6 last:border-b-0 sm:grid-cols-[1.3fr_1fr_auto]">
                        <div>
                            <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-luxury-gold-deep">{t.range} reports</div>
                            <div className="mt-1 font-serif text-[1.75rem] leading-tight font-semibold text-luxury-text">{t.name}</div>
                            <div className="mt-1 text-[13px] leading-relaxed text-luxury-muted">{t.includes}</div>
                        </div>
                        <div className="text-right sm:text-left">
                            <div className="font-serif text-4xl font-semibold leading-none text-luxury-text tabular-nums"><span className="text-luxury-gold">₹</span>{t.price}</div>
                            <div className="mt-1.5 font-mono text-[11px] text-luxury-muted">per report{savingOf(t, tiers) && <span className="ml-2 text-emerald-700">{savingOf(t, tiers)}</span>}</div>
                        </div>
                        <a target="_blank" rel="noopener noreferrer"
                            href={waLink('Hello, I would like the TitleMatrix ' + t.name + ' plan (' + t.range + ' reports at Rs ' + t.price + ' per report).')}
                            className="group col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-2 rounded-md border border-luxury-espresso/25 px-5 py-3 text-[13px] font-semibold text-luxury-text transition-colors hover:border-luxury-espresso hover:bg-luxury-espresso hover:text-luxury-bg">
                            Request plan <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                    </div>
                ))}
            </div>

            <p className="border-t border-luxury-beige px-7 md:px-10 py-4 text-[13px] leading-relaxed text-luxury-muted">
                Prices are per report, in rupees. The per-report price falls as the number of reports rises. For 1,000 reports or more, ask for a custom rate.
            </p>

            {/* contact */}
            <div className="flex flex-col gap-4 border-t border-luxury-beige bg-luxury-bg/60 px-7 md:px-10 py-6">
                <div>
                    <h3 className="font-serif text-xl font-semibold text-luxury-text">Buy a plan or ask a question</h3>
                    <p className="mt-1 text-[13px] leading-relaxed text-luxury-muted">Plans are activated by our team. Message us with the plan you need and the Google account you sign in with.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <a className="inline-flex items-center gap-2 rounded-md bg-luxury-espresso px-5 py-3 text-[13px] font-semibold text-luxury-bg transition-colors hover:bg-luxury-espresso-dark" target="_blank" rel="noopener noreferrer" href={waLink('Hello, I have a question about TitleMatrix pricing.')}>
                        <MessageCircle className="w-4 h-4" />WhatsApp
                    </a>
                    <a className="inline-flex items-center gap-2 rounded-md border border-luxury-espresso/25 px-5 py-3 text-[13px] font-semibold text-luxury-text transition-colors hover:border-luxury-espresso hover:bg-white/50" href={'tel:' + CONTACT.tel}>
                        <Phone className="w-4 h-4 text-luxury-gold" /><span className="font-mono">{CONTACT.phone}</span>
                    </a>
                    <a className="inline-flex items-center gap-2 rounded-md border border-luxury-espresso/25 px-5 py-3 text-[13px] font-semibold text-luxury-text transition-colors hover:border-luxury-espresso hover:bg-white/50" href={'mailto:' + CONTACT.email}>
                        <Mail className="w-4 h-4 text-luxury-gold" />{CONTACT.email}
                    </a>
                </div>
            </div>
        </div>
    )
}
