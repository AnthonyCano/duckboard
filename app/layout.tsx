import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = { title: "duckboard" };
export const viewport: Viewport = { themeColor: "#f6f7f9" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      {/* suppressHydrationWarning: browser extensions (Grammarly etc.) add attributes to <body>. */}
      <body className="flex min-h-full flex-col font-sans text-sm" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
