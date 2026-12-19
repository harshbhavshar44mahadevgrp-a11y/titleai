import { NextResponse } from 'next/server'
import { serverSupabase, quotaError, type Quota } from '@/lib/supabaseServer'

export const dynamic = 'force-dynamic'

// Who is signed in and what they may do — read by the upload page to show the plan banner. It is
// informational: /api/analyze enforces the same rules itself on every request.
export async function GET() {
    const supabase = await serverSupabase()
    // getClaims checks the token's signature here, without a round trip to the auth server; the
    // quota call below runs as this user in the database, which is where the rules are enforced.
    const { data: auth } = await supabase.auth.getClaims()
    const user = auth?.claims?.sub ? { email: auth.claims.email as string | undefined } : null
    if (!user) return NextResponse.json({ signedIn: false }, { status: 401 })
    const { data, error } = await supabase.rpc('report_quota')
    if (error) { const q = quotaError(error); return NextResponse.json({ signedIn: true, email: user.email, error: q.error }, { status: q.status }) }
    const quota = data as Quota
    return NextResponse.json({ signedIn: true, email: user.email, ...quota })
}
