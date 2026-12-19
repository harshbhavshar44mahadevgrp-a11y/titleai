"use client"
import { useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'

// The theme lives on <html data-theme>. Reading it through an external store keeps every toggle
// on the page in step and avoids a hydration mismatch (the server always renders "dark", the default).
const subscribe = (cb: () => void) => {
    const o = new MutationObserver(cb)
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => o.disconnect()
}
const getTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')

export default function ThemeToggle({ className = '' }: { className?: string }) {
    const theme = useSyncExternalStore(subscribe, getTheme, () => 'dark')

    const toggle = () => {
        const next = theme === 'dark' ? 'light' : 'dark'
        const root = document.documentElement
        root.classList.add('theme-switching')            // colours ease for one beat instead of snapping
        root.dataset.theme = next
        try { localStorage.setItem('tm-theme', next) } catch { }
        window.setTimeout(() => root.classList.remove('theme-switching'), 320)
    }

    return (
        <button type="button" onClick={toggle} className={`btn btn-ghost btn-sm !px-2 ${className}`}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'}>
            {theme === 'dark' ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
        </button>
    )
}
