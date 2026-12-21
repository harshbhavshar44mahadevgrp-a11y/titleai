'use client'

import { MotionConfig, motion } from 'framer-motion'
import { CheckCircle2, MessageCircle, Repeat } from 'lucide-react'
import { Header } from '@/components/landing/Header'
import { Hero } from '@/components/landing/Hero'
import { ChainOfTitle } from '@/components/landing/ChainOfTitle'
import { Statement, Numbers, HowItWorks, ReportContents, Faq } from '@/components/landing/Sections'
import { CaseTypes } from '@/components/landing/CaseTypes'
import { Footer } from '@/components/landing/Footer'
import { SectionHeading } from '@/components/landing/SectionHeading'
import Pricing from '@/components/Pricing'

const ASSURANCES = [
    { icon: CheckCircle2, text: 'Your first report is free, with every new account.' },
    { icon: Repeat, text: 'No subscription and no lock-in. Pay per report.' },
    { icon: MessageCircle, text: 'Plans are activated by our team on WhatsApp.' },
]

export default function Home() {
    return (
        <MotionConfig reducedMotion="user">
            <div className="relative min-h-screen bg-luxury-bg text-luxury-text">
                <Header />

                <main className="relative z-10">
                    <Hero />
                    <ChainOfTitle />
                    <HowItWorks />
                    <ReportContents />
                    <Statement />
                    <Numbers />
                    <CaseTypes />

                    {/* plans: heading and assurances beside the price list */}
                    <section id="plans" className="py-24 md:py-32 px-6 md:px-12 bg-luxury-bg border-t border-luxury-beige">
                        <div className="max-w-7xl mx-auto grid lg:grid-cols-12 gap-12 lg:gap-16">
                            <div className="lg:col-span-5">
                                <div className="lg:sticky lg:top-28">
                                    <SectionHeading eyebrow="Plans • Pay per report"
                                        title={<>The more you run, <em className="font-medium text-luxury-gold">the less each one costs</em></>}
                                        description="Start with a free report, then choose the volume that fits your practice." />
                                    <ul className="mt-10 border-t border-luxury-beige">
                                        {ASSURANCES.map(({ icon: Icon, text }) => (
                                            <li key={text} className="flex items-center gap-4 py-4 border-b border-luxury-beige text-[15px] text-luxury-text">
                                                <Icon className="w-5 h-5 text-luxury-gold shrink-0" strokeWidth={1.5} />{text}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                            <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-10% 0px' }}
                                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} className="lg:col-span-7">
                                <Pricing />
                            </motion.div>
                        </div>
                    </section>

                    <Faq />
                </main>

                <Footer />
            </div>
        </MotionConfig>
    )
}
