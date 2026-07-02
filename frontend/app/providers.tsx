"use client";

import { ThemeProvider } from "next-themes";

import { ConnectionStatus } from "@/components/connection-status";
import { AuthProvider } from "@/lib/auth-context";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
      <AuthProvider>
        <ConnectionStatus />
        {children}
      </AuthProvider>
    </ThemeProvider>
  );
}
