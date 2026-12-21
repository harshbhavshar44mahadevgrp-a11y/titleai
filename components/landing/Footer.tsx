'use client'

import Link from 'next/link'
import { ArrowUp, ArrowUpRight, Mail, MessageCircle, Phone } from 'lucide-react'
import Logo from '@/components/Logo'
import { CONTACT } from '@/components/Pricing'

const QUICK_LINKS = [
    { href: '#how', label: 'How it works' },
    { href: '#report', label: 'The report' },
    { href: '#cases', label: 'Case types' },
    { href: '#plans', label: 'Plans' },
    { href: '#faq', label: 'Questions' },
]

export function Footer() {
    return (
        <footer className="bg-luxury-espresso-dark text-luxury-bg relative pt-24 overflow-hidden">
            <div className="max-w-7xl mx-auto px-6 md:px-12 relative z-10">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-12 pb-16">
                    <div className="md:col-span-5">
                        <Logo size="lg" className="mb-6 brightness-[1.9]" />
                        <p className="text-[15px] text-luxury-beige/75 max-w-sm leading-relaxed">
                            Legal scrutiny reports for Gujarat property titles, drafted from the documents and reviewed by an advocate.
                        </p>
                        <ul className="mt-8 space-y-3 text-[15px] text-luxury-beige">
                            <li><a href={'tel:' + CONTACT.tel} className="inline-flex items-center gap-3 hover:text-white transition-colors"><Phone className="w-4 h-4 text-luxury-gold-bright" /><span className="font-mono text-[14px]">{CONTACT.phone}</span></a></li>
                            <li><a href={'mailto:' + CONTACT.email} className="inline-flex items-center gap-3 hover:text-white transition-colors"><Mail className="w-4 h-4 text-luxury-gold-bright" />{CONTACT.email}</a></li>
                            <li><a href={'https://wa.me/' + CONTACT.wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-3 hover:text-white transition-colors"><MessageCircle className="w-4 h-4 text-luxury-gold-bright" />WhatsApp</a></li>
                        </ul>
                    </div>

                    <nav aria-label="Footer" className="md:col-span-3">
                        <h4 className="font-mono text-[11px] uppercase tracking-[0.22em] text-luxury-gold-bright mb-6">Quick links</h4>
                        <ul className="space-y-3 text-[15px] text-luxury-beige">
                            {QUICK_LINKS.map(link => <li key={link.href}><a href={link.href} className="hover:text-white transition-colors">{link.label}</a></li>)}
                            <li><Link href="/login" className="hover:text-white transition-colors">Sign in</Link></li>
                        </ul>
                    </nav>

                    <div className="md:col-span-4">
                        <h4 className="font-mono text-[11px] uppercase tracking-[0.22em] text-luxury-gold-bright mb-6">Try it on a real file</h4>
                        <p className="font-serif text-2xl text-luxury-bg leading-snug mb-6">
                            Your first report is free. Upload the documents and compare the draft with your own reading of the papers.
                        </p>
                        <Link href="/login?signup=1" className="group px-6 py-3.5 bg-luxury-bg text-luxury-espresso-dark text-sm font-semibold rounded-md inline-flex items-center gap-2 hover:bg-white transition-colors">
                            Start with one free report
                            <ArrowUpRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                        </Link>
                    </div>
                </div>

                <div className="py-6 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-luxury-beige/70">
                    <div>© {new Date().getFullYear()} TitleMatrix · Gujarat, India</div>
                    <div className="flex items-center gap-6">
                        <span>Reports are drafts for review by a qualified advocate</span>
                        <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Back to top"
                            className="p-2.5 border border-white/20 hover:border-white rounded-full text-luxury-bg hover:bg-white/10 transition-colors">
                            <ArrowUp className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </div>

            {/* brand wordmark, cropped by the bottom edge */}
            <div aria-hidden className="pointer-events-none select-none text-center font-serif font-semibold uppercase leading-[0.72] text-[12.5vw] tracking-[-0.02em] whitespace-nowrap text-luxury-bg/[0.07] -mb-[1.5vw]">
                TitleMatrix
            </div>
        </footer>
    )
}
