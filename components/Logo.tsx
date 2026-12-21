// TitleMatrix wordmark, in the cast-bronze tones of the Lady Justice statue.
const BRONZE = 'linear-gradient(100deg, #3E2614 0%, #7A4D27 28%, #C08A52 47%, #E2B67E 52%, #8E5C30 70%, #4A2E17 100%)'
const SIZES = { sm: 'text-[26px]', md: 'text-[30px]', lg: 'text-4xl' }

export default function Logo({ size = 'md', className = '' }: { size?: keyof typeof SIZES; className?: string }) {
    return (
        <span aria-label="TitleMatrix" className={`inline-flex select-none items-center ${className}`}>
            <span style={{ backgroundImage: BRONZE, WebkitBackgroundClip: 'text', backgroundClip: 'text' }}
                className={`${SIZES[size]} font-serif font-bold leading-none tracking-[0.02em] text-transparent drop-shadow-[0_1px_1px_rgba(38,30,20,0.25)]`}>
                Title<span className="italic font-semibold">Matrix</span>
            </span>
        </span>
    )
}
