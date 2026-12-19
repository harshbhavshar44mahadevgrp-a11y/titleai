import type { Metadata } from "next"
import { IBM_Plex_Sans, IBM_Plex_Mono, Newsreader } from "next/font/google"
import "./globals.css"
import { THEME_SCRIPT } from "@/lib/theme"

// Self-hosted by next/font (no request to Google at runtime, no layout shift).
// Plex Sans: the interface. Plex Mono: register figures — deed numbers, dates, entry numbers.
// Newsreader: large headlines only.
const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-sans", display: "swap" })
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" })
const serif = Newsreader({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-newsreader", display: "swap" })

export const metadata: Metadata = {
  title: "TitleMatrix — Title search reports for bank advocates",
  description: "Legal scrutiny reports for Gujarat property titles, drafted from the documents you upload.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <head>
        {/* applies the saved theme before first paint, so there is no flash of the other one */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
