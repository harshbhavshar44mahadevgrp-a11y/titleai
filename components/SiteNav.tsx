"use client"
import { useEffect, useState } from 'react'
import Link from 'next/link'
import Logo from './Logo'
import ThemeToggle from './ThemeToggle'

// The landing page's navigation: stays at the top, and gains a hairline once the page has moved.
export default function SiteNav() {
    const [scrolled, setScrolled] = useState(false)
    useEffect(() => {
        const on = () => setScrolled(window.scrollY > 8)
        on()
        window.addEventListener('scroll', on, { passive: true })
        return () => window.removeEventListener('scroll', on)
    }, [])
    return (
        <header className={`sticky top-0 z-40 h-16 border-b bg-paper/90 backdrop-blur-sm transition-colors duration-300 ${scrolled ? 'border-line' : 'border-transparent'}`}>
            <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between px-6 lg:px-8">
                <Link href="/" aria-label="TitleMatrix home"><Logo /></Link>
                <nav className="hidden items-center gap-8 text-[14px] leading-5 text-ink-2 md:flex">
                    <a href="#how" className="transition-colors duration-150 hover:text-ink">How it works</a>
                    <a href="#report" className="transition-colors duration-150 hover:text-ink">The report</a>
                    <a href="#cases" className="transition-colors duration-150 hover:text-ink">Case types</a>
                    <a href="#plans" className="transition-colors duration-150 hover:text-ink">Plans</a>
                </nav>
                <div className="flex items-center gap-2 sm:gap-3">
                    <ThemeToggle />
                    <Link href="/login" className="hidden text-[14px] leading-5 text-ink-2 transition-colors duration-150 hover:text-ink sm:block">Sign in</Link>
                    <Link href="/login?signup=1" className="btn btn-primary">Get started</Link>
                </div>
            </div>
        </header>
    )
}
