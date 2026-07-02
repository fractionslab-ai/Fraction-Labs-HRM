"use client";

import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  FileOutput,
  MailCheck,
  Sparkles,
  UserMinus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useApiData } from "@/hooks/use-api-data";
import { useAuth } from "@/lib/auth-context";
import type { DashboardData } from "@/lib/types";
import { timeAgo } from "@/lib/utils";

const emptyDashboard: DashboardData = {
  stats: {
    total_candidates: 0,
    active_candidates: 0,
    completed_candidates: 0,
    offboarded_candidates: 0,
    emails_sent: 0,
    documents_generated: 0,
  },
  recent_activity: [],
  batch_summary: [],
};

const statConfig = [
  {
    key: "total_candidates",
    label: "Total candidates",
    icon: Users,
    color: "bg-blue-50 text-blue-600 dark:bg-blue-400/10 dark:text-blue-300",
  },
  {
    key: "active_candidates",
    label: "Active candidates",
    icon: Sparkles,
    color: "bg-cyan-50 text-cyan-600 dark:bg-cyan-400/10 dark:text-cyan-300",
  },
  {
    key: "completed_candidates",
    label: "Completed",
    icon: CheckCircle2,
    color: "bg-emerald-50 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300",
  },
  {
    key: "offboarded_candidates",
    label: "Offboarded",
    icon: UserMinus,
    color: "bg-slate-100 text-slate-600 dark:bg-slate-400/10 dark:text-slate-300",
  },
  {
    key: "emails_sent",
    label: "Emails sent",
    icon: MailCheck,
    color: "bg-violet-50 text-violet-600 dark:bg-violet-400/10 dark:text-violet-300",
  },
  {
    key: "documents_generated",
    label: "Documents",
    icon: FileOutput,
    color: "bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300",
  },
] as const;

const activityIcons: Record<string, typeof FileCheck2> = {
  document_generated: FileCheck2,
  candidates_imported: Users,
  email_sent: MailCheck,
  credentials_generated: Sparkles,
  candidate_updated: CheckCircle2,
};

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, connected, loading } = useApiData<DashboardData>(
    "/dashboard/stats",
    emptyDashboard,
  );

  // Date/greeting are computed client-side to avoid SSR hydration mismatches.
  const [today, setToday] = useState("");
  const [greeting, setGreeting] = useState("Welcome back");
  useEffect(() => {
    const date = new Date();
    setToday(
      date.toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" }),
    );
    const hour = date.getHours();
    setGreeting(hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");
  }, []);

  const firstName = user?.name?.split(" ")[0] ?? "";
  const pipelineTotal =
    data.stats.active_candidates +
    data.stats.completed_candidates +
    data.stats.offboarded_candidates;

  return (
    <div className="mx-auto max-w-[1500px] animate-fade-up">
      <PageHeader
        eyebrow={today}
        title={firstName ? `${greeting}, ${firstName}` : greeting}
        description="Here’s the pulse of candidate operations across Fraction Labs."
        connected={connected}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/candidates">View candidates</Link>
            </Button>
            <Button asChild>
              <Link href="/candidates?import=true">Import candidates</Link>
            </Button>
          </>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {statConfig.map((item, index) => {
          const Icon = item.icon;
          return (
            <Card
              key={item.key}
              className="group overflow-hidden transition-all hover:-translate-y-0.5 hover:border-primary/20"
              style={{ animationDelay: `${index * 45}ms` }}
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div className={`grid size-10 place-items-center rounded-xl ${item.color}`}>
                    <Icon className="size-[18px]" />
                  </div>
                </div>
                <p className="mt-5 font-[family-name:var(--font-manrope)] text-3xl font-extrabold tracking-tight">
                  {data.stats[item.key]}
                </p>
                <p className="mt-1 text-sm font-semibold">{item.label}</p>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section className="mt-5">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Candidate pipeline</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">Current status distribution</p>
            </div>
            <span className="rounded-lg bg-muted px-2.5 py-1 text-xs font-semibold">
              {pipelineTotal} tracked
            </span>
          </CardHeader>
          <CardContent>
            <div className="flex h-5 overflow-hidden rounded-full bg-muted">
              {[
                {
                  value: data.stats.active_candidates,
                  color: "bg-blue-500",
                },
                {
                  value: data.stats.completed_candidates,
                  color: "bg-emerald-500",
                },
                {
                  value: data.stats.offboarded_candidates,
                  color: "bg-slate-400",
                },
              ].map((segment, index) => (
                <div
                  key={index}
                  className={`${segment.color} transition-all`}
                  style={{
                    width: `${pipelineTotal ? (segment.value / pipelineTotal) * 100 : 0}%`,
                  }}
                />
              ))}
            </div>
            <div className="mt-6 space-y-4">
              {[
                {
                  label: "Active",
                  value: data.stats.active_candidates,
                  color: "bg-blue-500",
                },
                {
                  label: "Completed",
                  value: data.stats.completed_candidates,
                  color: "bg-emerald-500",
                },
                {
                  label: "Offboarded",
                  value: data.stats.offboarded_candidates,
                  color: "bg-slate-400",
                },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-3">
                  <span className={`size-2.5 rounded-full ${item.color}`} />
                  <span className="flex-1 text-sm text-muted-foreground">{item.label}</span>
                  <span className="text-sm font-bold">{item.value}</span>
                  <span className="w-10 text-right text-xs text-muted-foreground">
                    {pipelineTotal ? Math.round((item.value / pipelineTotal) * 100) : 0}%
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="mt-5">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent activity</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                A live audit trail of team actions
              </p>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/history">
                Full history <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="grid gap-x-8 md:grid-cols-2">
            {data.recent_activity.length === 0 ? (
              <div className="col-span-full grid place-items-center gap-1 py-10 text-center">
                <Sparkles className="size-7 text-muted-foreground/40" />
                <p className="text-sm font-medium">
                  {loading ? "Loading activity…" : "No activity yet"}
                </p>
                {!loading && (
                  <p className="text-xs text-muted-foreground">
                    Actions across the workspace will appear here.
                  </p>
                )}
              </div>
            ) : (
              data.recent_activity.slice(0, 6).map((activity) => {
                const Icon = activityIcons[activity.action] || Sparkles;
                return (
                  <div
                    key={activity.id}
                    className="flex gap-3 border-t py-4 first:border-t-0 md:nth-[2]:border-t-0"
                  >
                    <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                      <Icon className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-5">{activity.description}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {activity.user_name} · {timeAgo(activity.timestamp)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
