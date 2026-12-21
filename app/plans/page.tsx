import Link from 'next/link'
import Logo from '@/components/Logo'
import Pricing from '@/components/Pricing'

export const metadata = { title: 'Plans — TitleMatrix' }

// Public pricing page (also where the upload page sends a user whose free report is used).
export default function PlansPage() {
    return (
        <div className="min-h-screen bg-paper text-ink">
            <header className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6 md:px-12">
                <Link href="/" aria-label="TitleMatrix home"><Logo /></Link>
                <div className="flex items-center gap-3"><Link href="/upload" className="btn btn-primary">Open the app</Link></div>
            </header>
            <main className="mx-auto max-w-7xl px-6 pt-12 pb-24 md:px-12 lg:pt-16">
                <div className="rise max-w-[48rem]">
                    <div className="eyebrow mb-5">Plans • Pay per report</div>
                    <h1 className="display text-[44px] md:text-[60px]">Pay per report. <em className="font-medium text-seal">The more you run, the less each one costs</em></h1>
                    <p className="mt-5 text-[17px] leading-7 text-ink-2">No subscription and no lock-in. Start with a free report, then choose the volume that fits your practice</p>
                </div>
                <div className="rise-2 mt-12 max-w-4xl"><Pricing /></div>
            </main>
        </div>
    )
}
