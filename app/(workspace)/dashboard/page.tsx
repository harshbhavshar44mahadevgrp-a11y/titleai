"use client"
import Link from "next/link"
import { ArrowRight, ArrowUpRight, Plus, Landmark } from "lucide-react"
import { useAccount, usePlanName, useReports } from "@/lib/account"
import AppShell from "@/components/AppShell"
import { CASE_LABELS, verdictOf, fmtDate } from "@/lib/labels"

// The colour of a verdict's stamp, by the tone lib/labels gives it.
const STAMP: Record<string, string> = {
  ok: "border-ok/70 text-ok",
  caution: "border-caution/70 text-caution",
  stop: "border-stop/70 text-stop",
}
const EYEBROW = "flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em]"
const DAY = 86400000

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
  const total = reports.length
  const hour = now.getHours()
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"

  // verdicts, for the ring
  const verdicts = [
    { code: "CLEAR", label: "Clear", color: "#047857", n: reports.filter(r => r.verdict === "CLEAR").length },
    { code: "CLEAR SUBJECT TO", label: "Subject to conditions", color: "#C9A96E", n: reports.filter(r => r.verdict === "CLEAR SUBJECT TO").length },
    { code: "NOT CLEAR", label: "Not certified", color: "#9B2C2C", n: reports.filter(r => r.verdict === "NOT CLEAR" || r.verdict === "PENDING").length },
  ]

  // the last 30 days, one bar a day
  const days = Array.from({ length: 30 }, (_, i) => {
    const start = new Date(dayStart.getTime() - (29 - i) * DAY)
    const end = new Date(start.getTime() + DAY)
    return { start, n: reports.filter(r => { const d = new Date(r.created_at); return d >= start && d < end }).length }
  })
  const maxDay = Math.max(1, ...days.map(d => d.n))
  const last30 = days.reduce((s, d) => s + d.n, 0)

  // case types and banks, ranked
  const rank = (key: (r: (typeof reports)[number]) => string) => Object.entries(reports.reduce<Record<string, number>>((m, r) => { const k = key(r); if (k) m[k] = (m[k] || 0) + 1; return m }, {}))
    .map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n)
  const byCase = rank(r => CASE_LABELS[r.case_type] || r.case_type)
  const byBank = rank(r => (r.bank_name || "").split(",")[0].trim()).slice(0, 4)
  const maxCase = Math.max(1, ...byCase.map(c => c.n))

  const plan = account?.is_admin ? "Admin" : planName || "No plan"
  const planLine = account?.is_admin ? "Unlimited reports"
    : account?.suspended ? "Account paused"
      : (account?.remaining ?? 0) + " of " + (account?.allowance ?? 0) + " reports left"

  return (
    <AppShell title="Overview" subtitle={now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}>

      {/* ── welcome band ── */}
      <section className="rise relative isolate overflow-hidden rounded-3xl bg-luxury-espresso-dark text-luxury-bg shadow-luxury">
        {/* the statue, faint, at the right edge */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/lady_justice_transparent.png" alt="" aria-hidden
          className="pointer-events-none absolute -right-6 -bottom-24 -z-10 hidden h-[430px] w-auto opacity-30 md:block" />
        <svg aria-hidden viewBox="0 0 600 600" className="pointer-events-none absolute -right-28 top-1/2 -z-10 hidden w-[520px] -translate-y-1/2 opacity-25 md:block">
          <circle cx="300" cy="300" r="296" fill="none" stroke="#C9A96E" strokeOpacity="0.5" />
          <circle cx="300" cy="300" r="281" fill="none" stroke="#C9A96E" strokeOpacity="0.6" strokeWidth="8" strokeDasharray="1 13" />
          <circle cx="300" cy="300" r="266" fill="none" stroke="#C9A96E" strokeOpacity="0.4" />
        </svg>

        <div className="grid gap-8 px-7 py-8 md:px-10 md:py-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:pr-[300px]">
          <div>
            <div className={EYEBROW + " text-luxury-gold-bright"}><span className="h-px w-8 bg-luxury-gold-bright/60" />{plan} · {planLine}</div>
            <h2 className="mt-4 font-serif text-[44px] font-semibold leading-[1.02] md:text-[56px]">
              {greeting}.<span className="block italic font-medium text-luxury-gold-bright">Every page read.</span>
            </h2>
            {account?.email && <p className="mt-3 font-mono text-[12px] text-luxury-beige/60">{account.email}</p>}
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/upload" className="group inline-flex items-center gap-2 rounded-md bg-luxury-bg px-5 py-3 text-[13px] font-semibold text-luxury-espresso-dark transition-colors hover:bg-white">
                <Plus size={16} strokeWidth={1.75} />New report
              </Link>
              <Link href="/reports" className="inline-flex items-center gap-2 rounded-md border border-white/25 px-5 py-3 text-[13px] font-semibold text-luxury-bg transition-colors hover:border-white hover:bg-white/10">
                My reports <ArrowUpRight size={15} strokeWidth={1.75} />
              </Link>
            </div>
          </div>

          <dl className="grid grid-cols-3 gap-0 border-t border-white/15 pt-6 lg:border-t-0 lg:pt-0">
            {[{ label: "Reports", n: total }, { label: "This month", n: thisMonth }, { label: "Today", n: today }].map(s => (
              <div key={s.label} className="border-r border-white/15 px-5 first:pl-0 last:border-r-0">
                <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-luxury-gold-bright/90">{s.label}</dt>
                <dd className="mt-2 font-serif text-[52px] font-semibold leading-none tabular-nums">{loading ? "–" : s.n}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── recent reports + verdicts ── */}
      <div className="mt-8 grid grid-cols-1 items-stretch gap-8 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="rise-2 overflow-hidden rounded-2xl border border-line bg-card shadow-luxury">
          <div className="flex items-end justify-between gap-4 px-7 pt-7 pb-4">
            <div>
              <div className={EYEBROW + " text-seal-deep"}><span className="h-px w-8 bg-seal" />Register</div>
              <h2 className="mt-2 font-serif text-[30px] font-semibold leading-tight text-ink">Recent <em className="font-medium text-seal">reports</em></h2>
            </div>
            {total > 0 && <Link href="/reports" className="group inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-ink-2 transition-colors hover:text-ink">All reports<ArrowRight size={14} strokeWidth={1.5} className="transition-transform group-hover:translate-x-0.5" /></Link>}
          </div>
          {total === 0 ? (
            <div className="mx-7 mb-7 flex flex-col items-center rounded-xl border border-dashed border-seal/40 bg-[#FFFDF8] px-6 py-12 text-center">
              <span className="relative grid h-16 w-16 place-items-center rounded-full border-2 border-seal/40">
                <span className="absolute inset-[5px] rounded-full border border-dashed border-seal/40" />
                <Plus size={22} strokeWidth={1.4} className="text-seal" />
              </span>
              <p className="mt-4 font-serif text-[24px] font-semibold text-ink">{loading ? "Loading" : "No reports yet"}</p>
              {!loading && <Link href="/upload" className="btn btn-primary mt-5">Generate your first report <ArrowUpRight size={15} strokeWidth={1.75} /></Link>}
            </div>
          ) : (
            <ul className="border-t-2 border-double border-luxury-espresso/25">
              {reports.slice(0, 6).map((r, i) => {
                const v = verdictOf(r.verdict)
                return (
                  <li key={r.id}>
                    <Link href={"/reports/" + r.id} className="group flex items-center gap-5 border-b border-dotted border-luxury-espresso/20 px-7 py-4 transition-colors last:border-b-0 hover:bg-paper">
                      <span className="reg w-6 flex-none text-[12px] font-bold text-seal-deep">{String(i + 1).padStart(2, "0")}</span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-serif text-[20px] font-semibold leading-6 text-ink">{r.applicant_name || "Unknown"}</div>
                        <div className="mt-0.5 truncate text-[13px] leading-5 text-ink-3">{CASE_LABELS[r.case_type] || r.case_type} · {r.bank_name}</div>
                      </div>
                      <span className="reg hidden flex-none text-[12px] text-ink-3 sm:block">{fmtDate(r.created_at)}</span>
                      <span className={`flex-none -rotate-2 rounded-[4px] border-[3px] border-double px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] ${STAMP[v.tone] || STAMP.caution}`}>{v.short}</span>
                      <ArrowUpRight size={16} strokeWidth={1.5} className="hidden flex-none text-ink-3 transition-all group-hover:rotate-45 group-hover:text-ink md:block" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="rise-2 flex flex-col rounded-2xl border border-line bg-card p-7 shadow-luxury">
          <div className={EYEBROW + " text-seal-deep"}><span className="h-px w-8 bg-seal" />Verdicts</div>
          <div className="mt-6 flex items-center gap-6">
            <VerdictRing parts={verdicts} total={total} />
            <ul className="flex min-w-0 flex-1 flex-col gap-3">
              {verdicts.map(v => (
                <li key={v.code} className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: v.color }} />
                  <span className="min-w-0 flex-1 truncate text-[13px] leading-5 text-ink-2">{v.label}</span>
                  <span className="font-serif text-[22px] font-semibold leading-none text-ink tabular-nums">{v.n}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-auto border-t border-line pt-4 text-[12px] leading-5 text-ink-3">
            {total ? Math.round((verdicts[0].n / total) * 100) + "% of your reports certify a clear and marketable title." : "Verdicts appear here as reports are generated."}
          </p>
        </section>
      </div>

      {/* ── activity + breakdown ── */}
      <div className="mt-8 grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="rise-3 rounded-2xl border border-line bg-card p-7 shadow-luxury">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className={EYEBROW + " text-seal-deep"}><span className="h-px w-8 bg-seal" />Activity</div>
              <h2 className="mt-2 font-serif text-[30px] font-semibold leading-tight text-ink">The last <em className="font-medium text-seal">30 days</em></h2>
            </div>
            <div className="text-right">
              <div className="font-serif text-[40px] font-semibold leading-none text-ink tabular-nums">{loading ? "–" : last30}</div>
              <div className="mt-1 font-mono text-[11px] text-ink-3">{last30 === 1 ? "report" : "reports"} generated</div>
            </div>
          </div>
          <div className="mt-7 flex h-40 items-end gap-[3px] border-b border-luxury-espresso/30" role="img" aria-label={last30 + " reports in the last 30 days"}>
            {days.map((d, i) => (
              <div key={i} className="group relative flex h-full flex-1 items-end" title={fmtDate(d.start.toISOString()) + ": " + d.n}>
                <div className={`w-full rounded-t-[3px] transition-colors duration-200 ${d.n ? "bg-seal group-hover:bg-luxury-espresso" : "bg-raised"}`}
                  style={{ height: d.n ? Math.max(8, (d.n / maxDay) * 100) + "%" : "4px" }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between font-mono text-[10px] uppercase tracking-[0.15em] text-ink-3">
            <span>{days[0].start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            <span>{days[15].start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            <span>Today</span>
          </div>
        </section>

        <div className="flex flex-col gap-8">
          {/* case types and banks */}
          <section className="rise-3 rounded-2xl bg-luxury-espresso-dark p-7 text-luxury-bg shadow-luxury">
            <div className={EYEBROW + " text-luxury-gold-bright"}><span className="h-px w-8 bg-luxury-gold-bright/60" />Case types</div>
            {byCase.length === 0 ? <p className="mt-4 text-[14px] leading-5 text-luxury-beige/60">No reports yet</p> : (
              <ul className="mt-5 flex flex-col gap-4">
                {byCase.map(c => (
                  <li key={c.label}>
                    <div className="flex items-baseline justify-between gap-3 text-[14px] leading-5">
                      <span className="truncate text-luxury-beige/85">{c.label}</span>
                      <span className="font-serif text-[20px] font-semibold leading-none tabular-nums">{c.n}</span>
                    </div>
                    <div className="mt-2 h-1 rounded-full bg-white/10"><div className="h-1 rounded-full bg-luxury-gold-bright" style={{ width: (c.n / maxCase) * 100 + "%" }} /></div>
                  </li>
                ))}
              </ul>
            )}

            <div className={EYEBROW + " mt-8 border-t border-white/15 pt-7 text-luxury-gold-bright"}><span className="h-px w-8 bg-luxury-gold-bright/60" />Banks</div>
            {byBank.length === 0 ? <p className="mt-4 text-[14px] leading-5 text-luxury-beige/60">No reports yet</p> : (
              <ul className="mt-4 flex flex-col">
                {byBank.map(b => (
                  <li key={b.label} className="flex items-center gap-3 border-b border-white/10 py-2.5 last:border-b-0">
                    <Landmark size={15} strokeWidth={1.5} className="flex-none text-luxury-gold-bright" />
                    <span className="min-w-0 flex-1 truncate text-[14px] text-luxury-beige/85">{b.label}</span>
                    <span className="font-mono text-[12px] text-luxury-beige/70">{b.n}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

        </div>
      </div>
    </AppShell>
  )
}

// A ring of the three verdicts, with the total in the middle.
function VerdictRing({ parts, total }: { parts: { code: string; color: string; n: number }[]; total: number }) {
  const R = 52, C = 2 * Math.PI * R
  let offset = 0
  return (
    <svg viewBox="0 0 128 128" className="h-32 w-32 flex-none -rotate-90" role="img" aria-label={total + " reports by verdict"}>
      <circle cx="64" cy="64" r={R} fill="none" stroke="var(--color-raised)" strokeWidth="12" />
      {total > 0 && parts.map(p => {
        if (!p.n) return null
        const len = (p.n / total) * C
        const el = <circle key={p.code} cx="64" cy="64" r={R} fill="none" stroke={p.color} strokeWidth="12" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} />
        offset += len
        return el
      })}
      <g className="rotate-90" style={{ transformOrigin: "64px 64px" }}>
        <text x="64" y="66" textAnchor="middle" className="fill-ink font-serif" fontSize="34" fontWeight="600">{total}</text>
        <text x="64" y="84" textAnchor="middle" className="fill-ink-3 font-mono" fontSize="8" letterSpacing="2">REPORTS</text>
      </g>
    </svg>
  )
}
