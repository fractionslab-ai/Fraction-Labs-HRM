"use client";

import {
  Bell,
  ChevronLeft,
  FileOutput,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Moon,
  Search,
  Settings,
  Shield,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { AppLogo } from "@/components/app-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth-context";
import type { UserRole } from "@/lib/types";
import { cn, initials } from "@/lib/utils";

const baseNavigation = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Candidates", href: "/candidates", icon: Users },
  { label: "Templates", href: "/templates", icon: FileText },
  { label: "Documents", href: "/documents", icon: FileOutput },
  { label: "Email center", href: "/email-center", icon: Mail },
  { label: "History", href: "/history", icon: History },
];

const roleLabels: Record<UserRole, string> = {
  admin: "Administrator",
  hr_manager: "HR Manager",
  mentor: "Mentor",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);
  useEffect(() => setMobileOpen(false), [pathname]);

  const navigation = useMemo(() => {
    if (user?.role === "admin") {
      return [...baseNavigation, { label: "Team", href: "/team", icon: Shield }];
    }
    return baseNavigation;
  }, [user?.role]);

  function handleLogout() {
    logout();
    router.replace("/login");
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-20 items-center px-5", collapsed && "justify-center px-2")}>
        <AppLogo compact={collapsed} />
      </div>

      <nav className="subtle-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {!collapsed && (
          <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
            Workspace
          </p>
        )}
        {navigation.map((item) => {
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={cn(
                "group flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-400 transition-all hover:bg-white/5 hover:text-white",
                active && "bg-blue-500/15 text-blue-300 ring-1 ring-blue-400/10",
                collapsed && "justify-center px-0",
              )}
            >
              <item.icon
                className={cn(
                  "size-[18px] shrink-0 transition-colors",
                  active ? "text-blue-400" : "text-slate-500 group-hover:text-slate-300",
                )}
              />
              {!collapsed && <span>{item.label}</span>}
              {active && !collapsed && <span className="ml-auto size-1.5 rounded-full bg-blue-400" />}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/5 p-3">
        <Link
          href="/settings"
          className={cn(
            "flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white",
            pathname === "/settings" && "bg-white/5 text-white",
            collapsed && "justify-center px-0",
          )}
        >
          <Settings className="size-[18px]" />
          {!collapsed && "Settings"}
        </Link>
        {!collapsed ? (
          <div className="mt-3 rounded-xl bg-white/[0.04] p-3">
            <div className="flex items-center gap-3">
              <Link
                href="/profile"
                title="View profile"
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg transition-colors hover:opacity-80"
              >
                <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-500 text-xs font-bold text-slate-950">
                  {initials(user?.name || "?")}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">
                    {user?.name || "—"}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {user ? roleLabels[user.role] : ""}
                  </p>
                </div>
              </Link>
              <button
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
              >
                <LogOut className="size-4" />
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="mt-2 flex h-11 w-full items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
          >
            <LogOut className="size-[18px]" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden border-r border-white/5 bg-[#111827] transition-[width] duration-300 lg:block",
          collapsed ? "w-[76px]" : "w-[248px]",
        )}
      >
        {sidebar}
        <button
          onClick={() => setCollapsed((value) => !value)}
          className="absolute -right-3 top-8 grid size-6 place-items-center rounded-full border border-slate-700 bg-slate-800 text-slate-400 shadow-lg transition-colors hover:text-white"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <ChevronLeft className={cn("size-3.5 transition-transform", collapsed && "rotate-180")} />
        </button>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          />
          <aside className="relative h-full w-[280px] bg-[#111827] shadow-2xl">
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 text-slate-400"
            >
              <X className="size-5" />
            </Button>
            {sidebar}
          </aside>
        </div>
      )}

      <div
        className={cn(
          "transition-[padding] duration-300",
          collapsed ? "lg:pl-[76px]" : "lg:pl-[248px]",
        )}
      >
        <header className="sticky top-0 z-30 flex h-20 items-center border-b bg-background/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <Button
            size="icon"
            variant="ghost"
            className="mr-2 lg:hidden"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-5" />
          </Button>
          <div className="relative hidden w-full max-w-sm md:block">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search candidates, batches, documents…"
              className="border-transparent bg-muted/75 pl-9 shadow-none"
            />
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <div className="mr-2 hidden items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground sm:flex">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-50" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
              Operations online
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
            >
              {mounted && theme === "dark" ? (
                <Sun className="size-4.5" />
              ) : (
                <Moon className="size-4.5" />
              )}
            </Button>
            <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
              <Bell className="size-4.5" />
              <span className="absolute right-2 top-2 size-2 rounded-full border-2 border-background bg-rose-500" />
            </Button>
          </div>
        </header>
        <main className="min-h-[calc(100vh-5rem)] p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

