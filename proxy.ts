import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabaseConfig'

// Runs before every page request. Two jobs only (Next 16 Proxy is for quick checks, not for
// authorisation — the API routes and the database enforce the real rules):
//   1. keep the Supabase session cookie fresh (refreshes an expired access token);
//   2. send a signed-out visitor on a private page to /login, and back here afterwards.
const PUBLIC = new Set(['/', '/login', '/signup', '/plans'])

export async function proxy(request: NextRequest) {
    let response = NextResponse.next({ request })
    const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        cookies: {
            getAll: () => request.cookies.getAll(),
            setAll: (list) => {
                list.forEach(({ name, value }) => request.cookies.set(name, value))
                response = NextResponse.next({ request })
                list.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
            },
        },
    })
    // getClaims verifies the token's signature (unlike getSession, which only reads the cookie).
    const { data } = await supabase.auth.getClaims()
    const signedIn = !!data?.claims?.sub

    const path = request.nextUrl.pathname
    if (!signedIn && !PUBLIC.has(path) && !path.startsWith('/auth/')) {
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        url.search = '?next=' + encodeURIComponent(path + request.nextUrl.search)
        return NextResponse.redirect(url)
    }
    if (signedIn && (path === '/login' || path === '/signup')) {
        const url = request.nextUrl.clone()
        url.pathname = '/upload'
        url.search = ''
        return NextResponse.redirect(url)
    }
    return response
}

export const config = {
    // Every page, but not static files and not the JSON API routes (those check the session
    // themselves and answer 401 instead of redirecting).
    matcher: ['/((?!_next/static|_next/image|favicon.ico|api/analyze|api/word|api/account|api/admin/|api/reports/|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml)$).*)'],
}
