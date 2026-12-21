'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence, useScroll } from 'framer-motion'
import { ArrowUpRight, LogIn, Menu, X } from 'lucide-react'
import Logo from '@/components/Logo'

export const NAV_LINKS = [
    { id: 'hero', label: 'Home' },
    { id: 'how', label: 'How it works' },
    { id: 'report', label: 'The report' },
    { id: 'cases', label: 'Case types' },
    { id: 'plans', label: 'Plans' },
    { id: 'faq', label: 'Questions' },
]

export function Header() {
    const [scrolled, setScrolled] = useState(false)
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
    const [activeId, setActiveId] = useState('hero')
    const { scrollYProgress } = useScroll()

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 40)
        handleScroll()
        window.addEventListener('scroll', handleScroll, { passive: true })
        return () => window.removeEventListener('scroll', handleScroll)
    }, [])

    // Scroll spy: the section crossing the middle of the viewport is the active one.
    useEffect(() => {
        const observer = new IntersectionObserver(
            entries => entries.forEach(e => e.isIntersecting && setActiveId(e.target.id)),
            { rootMargin: '-45% 0px -50% 0px' }
        )
        NAV_LINKS.forEach(({ id }) => {
            const el = document.getElementById(id)
            if (el) observer.observe(el)
        })
        return () => observer.disconnect()
    }, [])

    const goTo = (e: React.MouseEvent, id: string) => {
        setMobileMenuOpen(false)
        if (id !== 'hero') return // other links use the native anchor jump
        e.preventDefault()
        window.scrollTo({ top: 0, behavior: 'smooth' })
    }

    return (
        <motion.header
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${scrolled || mobileMenuOpen
                ? 'py-2.5 bg-luxury-bg/90 backdrop-blur-md shadow-[0_1px_0_#DCD4C5]'
                : 'py-5 bg-transparent'}`}
        >
            <div className="max-w-7xl mx-auto px-6 md:px-12 flex items-center justify-between gap-6">
                <a href="#hero" onClick={e => goTo(e, 'hero')} aria-label="TitleMatrix home" className="shrink-0">
                    <Logo size="md" />
                </a>

                <nav aria-label="Primary" className="hidden xl:flex items-center gap-1">
                    {NAV_LINKS.map(link => {
                        const active = activeId === link.id
                        return (
                            <a key={link.id} href={`#${link.id}`} onClick={e => goTo(e, link.id)}
                                aria-current={active ? 'true' : undefined}
                                className={`relative px-4 py-2 text-[13px] font-medium transition-colors ${active ? 'text-luxury-text' : 'text-luxury-muted hover:text-luxury-text'}`}>
                                {link.label}
                                {active && (
                                    <motion.span layoutId="nav-active" className="absolute left-4 right-4 -bottom-0.5 h-px bg-luxury-gold"
                                        transition={{ type: 'spring', stiffness: 400, damping: 34 }} />
                                )}
                            </a>
                        )
                    })}
                </nav>

                <div className="hidden xl:flex items-center gap-3">
                    <Link href="/login"
                        className="px-4 py-2.5 text-[13px] font-semibold text-luxury-text rounded-md border border-luxury-espresso/25 hover:border-luxury-espresso hover:bg-white/50 transition-colors inline-flex items-center gap-2">
                        <LogIn className="w-4 h-4 text-luxury-gold" /> Sign in
                    </Link>
                    <Link href="/login?signup=1"
                        className="group px-5 py-2.5 bg-luxury-espresso text-luxury-bg text-[13px] font-semibold rounded-md inline-flex items-center gap-2 hover:bg-luxury-espresso-dark transition-colors">
                        Start free report
                        <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </Link>
                </div>

                <button onClick={() => setMobileMenuOpen(o => !o)} aria-expanded={mobileMenuOpen}
                    aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'} className="xl:hidden p-2 -mr-2 text-luxury-text">
                    {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                </button>
            </div>

            {/* reading progress */}
            <motion.div style={{ scaleX: scrollYProgress }}
                className={`absolute bottom-0 left-0 right-0 h-px origin-left bg-luxury-gold transition-opacity ${scrolled ? 'opacity-100' : 'opacity-0'}`} />

            <AnimatePresence>
                {mobileMenuOpen && (
                    <motion.nav aria-label="Mobile" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="xl:hidden overflow-hidden">
                        <div className="px-6 pt-4 pb-6 flex flex-col">
                            {NAV_LINKS.map(link => (
                                <a key={link.id} href={`#${link.id}`} onClick={e => goTo(e, link.id)}
                                    className="font-serif text-2xl font-semibold text-luxury-text py-3 border-b border-luxury-beige/70">
                                    {link.label}
                                </a>
                            ))}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-6">
                                <Link href="/login" className="py-3.5 border border-luxury-espresso/30 text-luxury-text text-sm font-semibold rounded-md inline-flex items-center justify-center gap-2">
                                    <LogIn className="w-4 h-4 text-luxury-gold" /> Sign in
                                </Link>
                                <Link href="/login?signup=1" className="py-3.5 bg-luxury-espresso text-luxury-bg text-sm font-semibold rounded-md inline-flex items-center justify-center gap-2">
                                    Start free report <ArrowUpRight className="w-4 h-4" />
                                </Link>
                            </div>
                        </div>
                    </motion.nav>
                )}
            </AnimatePresence>
        </motion.header>
    )
}
