"use client"
import { useEffect, useRef, type ReactNode } from 'react'

// Fades its children in, once, the first time they scroll into view. `delay` staggers siblings.
// With reduced motion (or no JavaScript) the content is simply visible.
export default function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
    const ref = useRef<HTMLDivElement>(null)
    useEffect(() => {
        const el = ref.current
        if (!el) return
        const io = new IntersectionObserver(entries => {
            if (entries.some(e => e.isIntersecting)) { el.classList.add('in'); io.disconnect() }
        }, { rootMargin: '0px 0px -10% 0px', threshold: 0.1 })
        io.observe(el)
        return () => io.disconnect()
    }, [])
    return <div ref={ref} className={`reveal ${className}`} style={delay ? { '--reveal-delay': delay + 'ms' } as React.CSSProperties : undefined}>{children}</div>
}
