import { NextResponse, type NextRequest } from 'next/server'
import { serverSupabase } from '@/lib/supabaseServer'
import { safeNext } from '@/lib/supabaseConfig'

// Google sends the user back here (via Supabase) with a one-time authorization code. It is
// exchanged for a session on the SERVER, using the PKCE verifier the browser stored in a cookie
// when sign-in began — a stolen code is useless without that verifier.
export async function GET(request: NextRequest) {
    const url = new URL(request.url)
    const code = url.searchParams.get('code')
    const next = safeNext(url.searchParams.get('next'))
    if (code) {
        const supabase = await serverSupabase()
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (!error) {
            // An admin who did not ask for a particular page lands on the admin panel.
            const asked = url.searchParams.get('next')
            if (!asked || asked === '/upload') {
                const { data: isAdmin } = await supabase.rpc('is_app_admin')
                if (isAdmin === true) return NextResponse.redirect(new URL('/admin', url.origin))
            }
            return NextResponse.redirect(new URL(next, url.origin))
        }
        console.log('auth callback: code exchange failed:', error.message)
    }
    return NextResponse.redirect(new URL('/login?error=auth&next=' + encodeURIComponent(next), url.origin))
}
