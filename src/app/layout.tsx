import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AegisPR — Autonomous Multi-Agent PR Security Workbench",
  description:
    "Forensic pull request security auditing, exploit PoC synthesis, deterministic gate verification, and adversarial patch refinement powered by Gemini.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-carbon-950 font-sans text-slate-100 antialiased selection:bg-emerald-500/25 selection:text-emerald-100">
        {children}
      </body>
    </html>
  );
}
