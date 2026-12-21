import { redirect } from 'next/navigation'
import { serverSupabase } from '@/lib/supabaseServer'

export const metadata = { title: 'Admin — TitleMatrix' }

// The admin panel is only drawn for admins: the database's own test decides (public.is_app_admin).
// Everyone else is sent to their overview. The API routes behind the panel check again themselves.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    const sb = await serverSupabase()
    const { data: isAdmin } = await sb.rpc('is_app_admin')
    if (isAdmin !== true) redirect('/dashboard')
    return children
}
