import "./globals.css"
import { Theme } from "@radix-ui/themes"
import type { Metadata, Viewport } from "next"
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google"
import { SITE_URL } from "@/lib/site"

const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans", display: "swap" })
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono", display: "swap" })

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Fairlead: a remote MCP server for clinic bookings", template: "%s · Fairlead" },
  description: "A remote MCP server that lets AI assistants check a sample physiotherapy clinic's diary and, with a key, book and cancel appointments. Every change waits for the person to confirm. Docs and a browser playground included.",
  openGraph: { type: "website", siteName: "Fairlead", images: [{ url: "/og.png", width: 1200, height: 630, alt: "Fairlead, a remote MCP server for clinic bookings" }] },
  twitter: { card: "summary_large_image" },
}

export const viewport: Viewport = { themeColor: "#111110", colorScheme: "dark" }

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${sans.variable} ${mono.variable} dark`} style={{ colorScheme: "dark" }}>
      <body>
        <Theme appearance="dark" accentColor="amber" grayColor="sand" radius="medium" panelBackground="solid">
          {children}
        </Theme>
      </body>
    </html>
  )
}
