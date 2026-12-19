import Link from 'next/link'
import Logo from '@/components/Logo'
import Pricing from '@/components/Pricing'
import ThemeToggle from '@/components/ThemeToggle'

export const metadata = { title: 'Plans — TitleMatrix' }

// Public pricing page (also where the upload page sends a user whose free report is used).
export default function PlansPage() {
    return (
        <div className="min-h-screen bg-paper text-ink">
            <header className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-6 lg:px-8">
                <Link href="/" aria-label="TitleMatrix home"><Logo /></Link>
                <div className="flex items-center gap-3"><ThemeToggle /><Link href="/upload" className="btn btn-primary">Open the app</Link></div>
            </header>
            <main className="mx-auto max-w-[1200px] px-6 pt-12 pb-24 lg:px-8 lg:pt-16">
                <div className="rise max-w-[44rem]">
                    <h1 className="display text-[40px] md:text-[52px]">Pay per report. The more you run, the less each one costs</h1>
                    <p className="mt-5 text-[18px] leading-7 text-ink-2">No subscription and no lock-in. Start with a free report, then choose the volume that fits your practice</p>
                </div>
                <div className="rise-2 mt-12"><Pricing /></div>
            </main>
        </div>
    )
}
