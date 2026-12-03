import type { ReactNode } from "react"
import "./globals.css"

export const metadata = { title: "Week 14 문구 쇼핑몰" }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
