"use client"
import { useState } from 'react'
import { FileText, Printer } from 'lucide-react'
import { printReport } from '@/lib/printReport'
import { downloadWord } from '@/lib/reportDocx'

// The two ways to take a finished report away: a PDF to send, and a Word file to edit.
export default function ReportDownloads({ html }: { html: string }) {
    const [state, setState] = useState<'' | 'busy' | 'failed'>('')
    const word = async () => {
        setState('busy')
        try { await downloadWord(html); setState('') } catch (e) { console.error('Word download:', e); setState('failed') }
    }
    return (
        <>
            {state === 'failed' && <span role="alert" className="text-[13px] leading-5 text-red-700">The Word file could not be made. Please try again.</span>}
            <button className="btn btn-secondary btn-sm" onClick={word} disabled={state === 'busy'}><FileText size={14} strokeWidth={1.5} />{state === 'busy' ? 'Preparing' : 'Download Word'}</button>
            <button className="btn btn-secondary btn-sm" onClick={() => printReport(html)}><Printer size={14} strokeWidth={1.5} />Save as PDF or print</button>
        </>
    )
}
