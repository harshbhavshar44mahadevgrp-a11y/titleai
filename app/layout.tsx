import type { Metadata } from "next"
import { Cormorant_Garamond, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google"
import "./globals.css"

// Self-hosted by next/font. Cormorant Garamond: headlines. Plus Jakarta Sans: the interface.
// JetBrains Mono: register figures (deed numbers, dates, entry numbers) and eyebrows.
const serif = Cormorant_Garamond({ subsets: ["latin"], weight: ["400", "500", "600", "700"], style: ["normal", "italic"], variable: "--font-cormorant", display: "swap" })
const sans = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["300", "400", "500", "600", "700"], variable: "--font-jakarta", display: "swap" })
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--font-jetbrains", display: "swap" })

export const metadata: Metadata = {
  title: "TitleMatrix — Title search reports for bank advocates",
  description: "Legal scrutiny reports for Gujarat property titles, drafted from the documents you upload.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`scroll-smooth ${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body className="overflow-x-clip">
        <div className="paper-grain" aria-hidden="true" />
        {children}
      </body>
    </html>
  )
}
