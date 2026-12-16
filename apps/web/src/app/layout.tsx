import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

export const metadata: Metadata = {
  title: "AtlasOps · Cost-overrun early warning for construction jobs",
  description: "Find active construction work orders that are running over budget, see why, and approve a governed action. Demo on synthetic data.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} h-full antialiased`}>
      <body className="min-h-full"><AppShell>{children}</AppShell></body>
    </html>
  );
}
