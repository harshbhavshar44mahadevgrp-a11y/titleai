import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { serverSupabase } from '@/lib/supabaseServer'

export const dynamic = 'force-dynamic'

// DELETE /api/reports/<id> — removes a report the caller owns: its versions, its document rows,
// and every stored file that no OTHER report of theirs still uses. Files are kept until this runs.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ success: false, error: 'Bad report id.' }, { status: 400 })

    const sb = await serverSupabase()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return NextResponse.json({ success: false, error: 'Please sign in.' }, { status: 401 })

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return NextResponse.json({ success: false, error: 'Report storage is not configured on the server.' }, { status: 503 })
    const db = createClient(url, key)

    // ownership is checked with the user's id, on the server
    const { data: report } = await db.from('reports').select('id').eq('id', id).eq('user_id', user.id).maybeSingle()
    if (!report) return NextResponse.json({ success: false, error: 'That report was not found in your account.' }, { status: 404 })

    const { data: docs } = await db.from('report_documents').select('storage_path').eq('report_id', id)
    const paths = [...new Set((docs || []).map(d => d.storage_path).filter((p): p is string => !!p && p.startsWith(user.id + '/')))]

    const { error } = await db.from('reports').delete().eq('id', id).eq('user_id', user.id)   // versions + documents cascade
    if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 })

    let removed = 0
    if (paths.length) {
        const { data: still } = await db.from('report_documents').select('storage_path').eq('user_id', user.id).in('storage_path', paths)
        const inUse = new Set((still || []).map(d => d.storage_path))
        const orphans = paths.filter(p => !inUse.has(p))
        if (orphans.length) { const { error: se } = await db.storage.from('documents').remove(orphans); if (!se) removed = orphans.length; else console.log('report delete: storage cleanup failed:', se.message) }
    }
    console.log('DELETED report ' + id + ' (' + removed + ' stored file(s) removed)')
    return NextResponse.json({ success: true, filesRemoved: removed })
}
