import type { ReactNode } from 'react'

// What every signed-in page puts inside the workspace frame: a page header (title, one line of
// context, optional actions) + content. Keeping it here is what makes spacing identical on every
// page. The sidebar is not here: it lives in app/(workspace)/layout.tsx so it is mounted once.
export default function AppShell({ title, subtitle, actions, children, width = 'max-w-[1120px]' }: {
    title: string
    subtitle?: ReactNode
    actions?: ReactNode
    children: ReactNode
    width?: string
}) {
    return (
        <div className={`mx-auto ${width} px-6 lg:px-8 pt-10 pb-24`}>
            <header className="flex flex-wrap items-end justify-between gap-4 pb-8">
                <div className="min-w-0">
                    <h1 className="page-title">{title}</h1>
                    {subtitle && <p className="mt-2 text-[15px] leading-[22px] text-ink-2 max-w-[60ch]">{subtitle}</p>}
                </div>
                {actions && <div className="flex items-center gap-2">{actions}</div>}
            </header>
            <div>{children}</div>
        </div>
    )
}
