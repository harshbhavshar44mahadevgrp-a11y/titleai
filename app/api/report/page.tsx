import { redirect } from 'next/navigation'

// The report list lives at /reports. This old address is kept only so saved links still work.
export default function LegacyReportsPage() {
    redirect('/reports')
}
