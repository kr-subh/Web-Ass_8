import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CrawlIQ — AI Web-to-Knowledge Workspace",
  description:
    "Turn any webpage into clean LLM-ready Markdown, structured JSON schemas, and grounded AI insights. Inspired by Firecrawl.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body
        className="min-h-full bg-zinc-950 text-zinc-100 font-sans"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
