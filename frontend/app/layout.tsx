import type { Metadata } from "next";
import { Inter, Manrope } from "next/font/google";

import { Providers } from "@/app/providers";

import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope" });

export const metadata: Metadata = {
  title: {
    default: "Fraction HR | Hiring operations",
    template: "%s | Fraction HR",
  },
  description:
    "Candidate onboarding, document generation, communication, and batch operations for Fraction Labs.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} ${manrope.variable} font-sans`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

