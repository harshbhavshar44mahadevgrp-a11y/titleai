// The mark is the product's idea drawn flat: three links of a title chain, oldest to newest.
export function LogoMark({ size = 22 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden="true">
            <rect width="22" height="22" rx="6" fill="var(--color-ink)" />
            <path d="M7 6.5v9" stroke="var(--color-paper)" strokeWidth="1.25" strokeLinecap="round" opacity="0.55" />
            <circle cx="7" cy="6.5" r="1.75" fill="var(--color-paper)" />
            <circle cx="7" cy="11" r="1.75" fill="var(--color-paper)" />
            <circle cx="7" cy="15.5" r="1.75" fill="var(--color-logo-dot)" />
            <path d="M11.5 6.5h5M11.5 11h5M11.5 15.5h3" stroke="var(--color-paper)" strokeWidth="1.25" strokeLinecap="round" opacity="0.8" />
        </svg>
    )
}

export default function Logo({ size = 22 }: { size?: number }) {
    return (
        <span className="inline-flex items-center gap-2.5">
            <LogoMark size={size} />
            <span className="text-[16px] leading-none font-semibold tracking-[-0.01em] text-ink">TitleMatrix</span>
        </span>
    )
}
