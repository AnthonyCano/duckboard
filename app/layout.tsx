import type { Metadata } from "next";
import Link from "next/link";
import { Geist } from "next/font/google";
import { first, getUser, shortName } from "@/lib/db";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = { title: "duckboard" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getUser();
  const leads = await first("SELECT 1 FROM projects WHERE lead_id = ?", user.id);
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <nav className="flex items-center gap-5 border-b border-border px-4 py-3 text-sm">
          <Link href="/" className="font-semibold">duckboard</Link>
          <Link href="/">My work</Link>
          {!!leads && <Link href="/lead">Leading</Link>}
          {!!user.is_exec && <Link href="/exec">Exec</Link>}
          <span className="ml-auto text-muted">{shortName(user.email)}</span>
        </nav>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
