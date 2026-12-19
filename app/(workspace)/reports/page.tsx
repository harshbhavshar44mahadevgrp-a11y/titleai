"use client"
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Plus, FileText, ChevronRight } from 'lucide-react'
import { useReports } from '@/lib/account'
import AppShell from '@/components/AppShell'
import { CASE_LABELS, verdictOf, fmtDate } from '@/lib/labels'

export default function ReportsPage() {
  const loaded = useReports()   // remembered between visits, refreshed in the background
  const reports = loaded || []
  const loading = loaded === undefined
  const [filter, setFilter] = useState('all')
  const router = useRouter()

  const filtered = filter === 'all' ? reports : reports.filter(r => r.case_type === filter)
  const usedTypes = [...new Set(reports.map(r => r.case_type))]
  const count = (code: string) => reports.filter(r => r.verdict === code).length

  const stats = [
    { label: 'Reports', n: reports.length },
    { label: 'Clear', n: count('CLEAR') },
    { label: 'Subject to conditions', n: count('CLEAR SUBJECT TO') },
    { label: 'Not certified', n: count('NOT CLEAR') + count('PENDING') },
  ]

  return (
    <AppShell title="My reports" subtitle="Every legal scrutiny report you have generated, newest first. Open one to see its documents, checks and versions."
      actions={<Link href="/upload" className="btn btn-primary"><Plus size={16} strokeWidth={1.5} />New report</Link>}>

      {loading && <div className="card p-10 text-center text-[14px] text-ink-3">Loading reports</div>}

      {!loading && reports.length === 0 && (
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-raised text-ink-3"><FileText size={20} strokeWidth={1.5} /></span>
          <h2 className="mt-5 text-[17px] leading-6 font-medium text-ink">No reports yet</h2>
          <p className="mt-1.5 max-w-[40ch] text-[14px] leading-[22px] text-ink-2">Reports you generate are kept here, so you can reopen or print them at any time.</p>
          <Link href="/upload" className="btn btn-accent mt-6">Generate a report</Link>
        </div>
      )}

      {!loading && reports.length > 0 && (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map(s => (
              <div key={s.label} className="card px-5 py-4">
                <dt className="text-[13px] leading-5 text-ink-3">{s.label}</dt>
                <dd className="reg mt-1 text-[28px] leading-8 font-medium text-ink">{s.n}</dd>
              </div>
            ))}
          </dl>

          {usedTypes.length > 1 && (
            <div className="mt-6 inline-flex flex-wrap gap-0.5 rounded-lg border border-line-strong bg-sheet p-0.5" role="group" aria-label="Filter by case type">
              {[['all', 'All'] as const, ...usedTypes.map(t => [t, CASE_LABELS[t] || t] as const)].map(([id, label]) => (
                <button key={id} onClick={() => setFilter(id)} aria-pressed={filter === id}
                  className={`h-7 cursor-pointer rounded-md px-3 text-[13px] leading-5 transition-colors duration-150 ${filter === id ? 'bg-seal-soft text-seal font-medium' : 'text-ink-2 hover:bg-raised'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="card mt-4 overflow-x-auto">
            <table className="table min-w-[760px]">
              <thead>
                <tr><th>Applicant</th><th>Case type</th><th>Bank</th><th>Date</th><th>Checks</th><th>Verdict</th><th aria-label="Open" /></tr>
              </thead>
              <tbody>
                {filtered.map(r => {
                  const v = verdictOf(r.verdict)
                  return (
                    <tr key={r.id} className="cursor-pointer" onClick={() => router.push('/reports/' + r.id)} tabIndex={0}
                      onKeyDown={e => { if (e.key === 'Enter') router.push('/reports/' + r.id) }}>
                      <td>
                        <div className="font-medium">{r.applicant_name || 'Unknown'}</div>
                        <div className="max-w-[320px] truncate text-[13px] text-ink-3" title={r.property_address}>{r.property_address || '—'}</div>
                      </td>
                      <td className="text-ink-2">{CASE_LABELS[r.case_type] || r.case_type}</td>
                      <td className="text-ink-2">{r.bank_name}</td>
                      <td className="reg text-[13px] text-ink-2 whitespace-nowrap">{fmtDate(r.updated_at || r.created_at)}{(r.version || 1) > 1 ? ' · v' + r.version : ''}</td>
                      <td className="reg text-[13px] text-ink-2 whitespace-nowrap">{r.summary ? r.summary.established + ' of ' + r.summary.total : '—'}</td>
                      <td><span className={`tag tag-${v.tone} whitespace-nowrap`}><span className="dot" />{v.short}</span></td>
                      <td className="w-8 text-ink-3"><ChevronRight size={16} strokeWidth={1.5} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </AppShell>
  )
}
