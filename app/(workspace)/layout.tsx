import Sidebar from '@/components/Sidebar'

// The frame shared by every signed-in page. Because it is a layout, the sidebar is mounted once
// and stays mounted while the user moves between pages: only the page content changes.
// "(workspace)" is a route group — it does not appear in any URL.
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="min-h-screen bg-paper">
            <Sidebar />
            <main className="lg:pl-[248px] pt-14 lg:pt-0">{children}</main>
        </div>
    )
}
