import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AegisPR — Autonomous Multi-Agent PR Security Auditor",
  description:
    "Multi-agent pull request security auditing, exploit PoC synthesis, deterministic gate verification, and adversarial patch refinement powered by Gemini.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-obsidian-950 font-sans text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-100">
        {children}
      </body>
    </html>
  );
}
