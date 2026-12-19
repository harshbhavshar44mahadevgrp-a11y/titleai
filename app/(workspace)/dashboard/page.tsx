"use client"
import Link from "next/link"
import { ArrowRight, Plus } from "lucide-react"
import { useAccount, usePlanName, useReports } from "@/lib/account"
import AppShell from "@/components/AppShell"
import { CASE_LABELS, verdictOf, fmtDate } from "@/lib/labels"

export default function DashboardPage() {
  // All three load side by side and are remembered between visits (lib/account.ts).
  const loaded = useReports()
  const reports = loaded || []
  const loading = loaded === undefined
  const account = useAccount()
  const planName = usePlanName() || ""

  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const thisMonth = reports.filter(r => new Date(r.created_at) >= monthStart).length
  const today = reports.filter(r => new Date(r.created_at) >= dayStart).length

  const verdicts = [
    { code: "CLEAR", label: "Clear", bar: "bg-ok", n: reports.filter(r => r.verdict === "CLEAR").length },
    { code: "CLEAR SUBJECT TO", label: "Subject to conditions", bar: "bg-bar-caution", n: reports.filter(r => r.verdict === "CLEAR SUBJECT TO").length },
    { code: "NOT CLEAR", label: "Not certified", bar: "bg-stop", n: reports.filter(r => r.verdict === "NOT CLEAR" || r.verdict === "PENDING").length },
  ]
  const total = reports.length
  const byCase = Object.entries(reports.reduce<Record<string, number>>((m, r) => { m[r.case_type] = (m[r.case_type] || 0) + 1; return m }, {}))
    .map(([k, n]) => ({ label: CASE_LABELS[k] || k, n })).sort((a, b) => b.n - a.n)
  const maxCase = Math.max(1, ...byCase.map(c => c.n))

  const plan = account?.is_admin ? "Admin" : planName || "Free"
  const planLine = account?.is_admin ? "Unlimited reports"
    : planName ? "Active plan"
      : account?.can_start === false ? "Free report used" : "1 free report included"

  return (
    <AppShell title="Overview" subtitle={now.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
      actions={<Link href="/upload" className="btn btn-primary"><Plus size={16} strokeWidth={1.5} />New report</Link>}>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[{ label: "Reports", n: total }, { label: "This month", n: thisMonth }, { label: "Today", n: today }].map(s => (
          <div key={s.label} className="card px-5 py-4">
            <dt className="text-[13px] leading-5 text-ink-3">{s.label}</dt>
            <dd className="reg mt-1 text-[28px] leading-8 font-medium text-ink">{loading ? "–" : s.n}</dd>
          </div>
        ))}
        <div className="card flex flex-col justify-between px-5 py-4">
          <dt className="text-[13px] leading-5 text-ink-3">Plan</dt>
          <dd className="mt-1 flex items-end justify-between gap-3">
            <span>
              <span className="block text-[20px] leading-7 font-medium text-ink">{plan}</span>
              <span className="block text-[13px] leading-5 text-ink-3">{planLine}</span>
            </span>
            {!account?.is_admin && !planName && <Link href="/plans" className="btn btn-secondary btn-sm">Plans</Link>}
          </dd>
        </div>
      </dl>

      <div className="mt-6 grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {/* recent reports */}
        <section className="card">
          <div className="flex items-center justify-between px-6 pt-5 pb-3">
            <h2 className="section-title">Recent reports</h2>
            {total > 0 && <Link href="/reports" className="inline-flex items-center gap-1 text-[13px] leading-5 text-ink-2 hover:text-ink transition-colors duration-150">All reports<ArrowRight size={14} strokeWidth={1.5} /></Link>}
          </div>
          {total === 0 ? (
            <div className="px-6 pb-8 pt-4">
              <p className="text-[14px] leading-[22px] text-ink-2">{loading ? "Loading" : "You have not generated a report yet."}</p>
              {!loading && <Link href="/upload" className="btn btn-accent mt-4">Generate a report</Link>}
            </div>
          ) : (
            <ul>
              {reports.slice(0, 6).map(r => {
                const v = verdictOf(r.verdict)
                return (
                  <li key={r.id} className="flex items-center gap-4 border-t border-line px-6 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] leading-5 font-medium text-ink">{r.applicant_name || "Unknown"}</div>
                      <div className="truncate text-[13px] leading-5 text-ink-3">{CASE_LABELS[r.case_type] || r.case_type} · {r.bank_name}</div>
                    </div>
                    <span className="reg hidden flex-none text-[13px] text-ink-3 sm:block">{fmtDate(r.created_at)}</span>
                    <span className={`tag tag-${v.tone} flex-none`}><span className="dot" />{v.short}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* verdicts: one stacked bar; case types: a ranked list */}
        <section className="card p-6">
          <h2 className="section-title">Verdicts</h2>
          <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-raised">
            {total > 0 && verdicts.map(v => v.n > 0 && <span key={v.code} className={v.bar} style={{ width: (v.n / total) * 100 + "%" }} />)}
          </div>
          <ul className="mt-4 flex flex-col gap-2">
            {verdicts.map(v => (
              <li key={v.code} className="flex items-center gap-2.5 text-[14px] leading-5">
                <span className={`h-2 w-2 flex-none rounded-full ${v.bar}`} />
                <span className="flex-1 text-ink-2">{v.label}</span>
                <span className="reg text-ink">{v.n}</span>
              </li>
            ))}
          </ul>

          <h2 className="section-title mt-8 border-t border-line pt-6">Case types</h2>
          {byCase.length === 0 ? <p className="mt-3 text-[14px] leading-5 text-ink-3">No reports yet</p> : (
            <ul className="mt-4 flex flex-col gap-3">
              {byCase.map(c => (
                <li key={c.label}>
                  <div className="flex items-baseline justify-between gap-3 text-[14px] leading-5">
                    <span className="truncate text-ink-2">{c.label}</span>
                    <span className="reg text-ink">{c.n}</span>
                  </div>
                  <div className="mt-1.5 h-1 rounded-full bg-raised"><div className="h-1 rounded-full bg-ink-2" style={{ width: (c.n / maxCase) * 100 + "%" }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  )
}
