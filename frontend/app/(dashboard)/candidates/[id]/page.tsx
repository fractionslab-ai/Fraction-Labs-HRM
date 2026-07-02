"use client";

import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Copy,
  FileCheck2,
  FileOutput,
  GraduationCap,
  KeyRound,
  Mail,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import type {
  Activity,
  Candidate,
  EmailRecord,
  GeneratedDocument,
} from "@/lib/types";
import { formatDate, initials, timeAgo } from "@/lib/utils";

type Detail = Candidate & {
  documents: GeneratedDocument[];
  emails: EmailRecord[];
  credential?: {
    id: string;
    username: string;
    must_reset: boolean;
    generated_at: string;
  } | null;
};

const tabs = ["Profile", "Documents", "Emails", "History"] as const;

export default function CandidateDetailPage() {
  const params = useParams<{ id: string }>();
  const [candidate, setCandidate] = useState<Detail | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>("Profile");
  const [loading, setLoading] = useState(true);
  const [credentialMessage, setCredentialMessage] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [detail, history] = await Promise.all([
          api<Detail>(`/candidates/${params.id}`),
          api<Activity[]>(`/activities?entity_id=${params.id}`),
        ]);
        setCandidate(detail);
        setActivities(history);
      } catch {
        setCandidate(null);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [params.id]);

  async function generateCredentials() {
    setCredentialMessage("Generating secure credentials…");
    try {
      const result = await api<{ username: string; temporary_password: string }>(
        "/credentials/generate",
        {
          method: "POST",
          body: JSON.stringify({
            candidate_id: candidate?.id,
            email_credentials: false,
          }),
        },
      );
      setCredentialMessage(
        `Username: ${result.username} · Temporary password: ${result.temporary_password}`,
      );
    } catch (error) {
      setCredentialMessage(
        error instanceof Error
          ? error.message
          : "Start the API to generate live credentials.",
      );
    }
  }

  if (loading) {
    return (
      <div className="grid min-h-[60vh] place-items-center">
        <div className="size-6 animate-spin rounded-full border-2 border-muted border-t-primary" />
      </div>
    );
  }

  if (!candidate) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <h1 className="text-lg font-bold">Candidate not found</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          This candidate may have been deleted, or the API is unavailable.
        </p>
        <Button variant="outline" asChild className="mt-4">
          <Link href="/candidates">
            <ArrowLeft className="size-4" /> Back to candidates
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1400px] animate-fade-up">
      <div className="mb-5">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/candidates">
            <ArrowLeft className="size-4" /> Back to candidates
          </Link>
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="h-28 bg-[radial-gradient(circle_at_top_left,_rgba(59,130,246,0.32),_transparent_45%),linear-gradient(120deg,#101827,#1e3a5f)] dot-grid" />
        <CardContent className="relative px-5 pb-5 sm:px-7">
          <div className="-mt-11 flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="grid size-24 shrink-0 place-items-center rounded-3xl border-4 border-card bg-gradient-to-br from-blue-100 to-indigo-100 text-2xl font-extrabold text-blue-700 shadow-lg dark:from-blue-500/20 dark:to-indigo-500/20 dark:text-blue-200">
              {initials(candidate.name)}
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-[family-name:var(--font-manrope)] text-2xl font-extrabold tracking-tight">
                  {candidate.name}
                </h1>
                <StatusBadge status={candidate.status} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {candidate.candidate_id} · {candidate.email}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline">
                <Pencil className="size-4" /> Edit
              </Button>
              <Button variant="outline" size="icon" aria-label="More actions">
                <MoreHorizontal className="size-4" />
              </Button>
            </div>
          </div>

          <div className="mt-6 flex gap-1 overflow-x-auto border-b">
            {tabs.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`relative whitespace-nowrap px-4 py-3 text-sm font-semibold transition-colors ${
                  activeTab === tab
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab}
                {activeTab === tab && (
                  <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary" />
                )}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {activeTab === "Profile" && (
        <div className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
          <Card>
            <CardHeader>
              <CardTitle>Candidate profile</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-6 sm:grid-cols-2">
              {[
                {
                  label: "Email address",
                  value: candidate.email,
                  icon: Mail,
                },
                {
                  label: "Mentor",
                  value: candidate.mentor,
                  icon: UserRound,
                },
                {
                  label: "Joining date",
                  value: formatDate(candidate.joining_date, "long"),
                  icon: CalendarDays,
                },
                {
                  label: "End date",
                  value: formatDate(candidate.end_date, "long"),
                  icon: CalendarDays,
                },
                {
                  label: "Phone",
                  value: candidate.phone || "Not provided",
                  icon: MessageSquareText,
                },
                {
                  label: "College",
                  value: candidate.college || "Not provided",
                  icon: GraduationCap,
                },
                {
                  label: "Department",
                  value: candidate.department || "Not provided",
                  icon: Building2,
                },
              ].map((item) => (
                <div key={item.label} className="flex gap-3">
                  <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                    <item.icon className="size-4" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
                    <p className="mt-1 text-sm font-semibold">{item.value}</p>
                  </div>
                </div>
              ))}
              <div className="sm:col-span-2">
                <p className="text-xs font-medium text-muted-foreground">Internal notes</p>
                <p className="mt-2 rounded-xl bg-muted/45 p-4 text-sm leading-6">
                  {candidate.notes ||
                    "No internal notes yet. Add context that helps mentors and HR support this candidate."}
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle>Quick actions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Button className="w-full justify-start" asChild>
                  <Link href={`/documents?candidate=${candidate.id}`}>
                    <FileOutput className="size-4" /> Generate document
                  </Link>
                </Button>
                <Button variant="outline" className="w-full justify-start" asChild>
                  <Link href={`/email-center?candidate=${candidate.id}`}>
                    <Mail className="size-4" /> Send email
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={generateCredentials}
                >
                  <KeyRound className="size-4" /> Generate credentials
                </Button>
                {credentialMessage && (
                  <div className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200">
                    {credentialMessage}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-emerald-500" /> Credential status
                </CardTitle>
              </CardHeader>
              <CardContent>
                {candidate.credential ? (
                  <div className="rounded-xl border bg-muted/35 p-4">
                    <p className="text-xs text-muted-foreground">Username</p>
                    <div className="mt-1 flex items-center justify-between">
                      <p className="font-mono text-sm font-semibold">
                        {candidate.credential.username}
                      </p>
                      <Button variant="ghost" size="icon">
                        <Copy className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm leading-6 text-muted-foreground">
                    No credentials generated. Temporary passwords are shown only once and stored
                    as a secure hash.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {activeTab === "Documents" && (
        <Card className="mt-5">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Generated documents</CardTitle>
            <Button asChild>
              <Link href={`/documents?candidate=${candidate.id}`}>
                <FileOutput className="size-4" /> Generate
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {candidate.documents.length ? (
              candidate.documents.map((document) => (
                <div
                  key={document.id}
                  className="flex items-center gap-4 rounded-xl border p-4"
                >
                  <div className="grid size-11 place-items-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300">
                    <FileCheck2 className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{document.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {document.generated_by} · {formatDate(document.created_at)}
                    </p>
                  </div>
                  <Badge variant="secondary">{document.document_type.toUpperCase()}</Badge>
                </div>
              ))
            ) : (
              <EmptyState message="No documents have been generated for this candidate." />
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === "Emails" && (
        <Card className="mt-5">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Email history</CardTitle>
            <Button asChild>
              <Link href={`/email-center?candidate=${candidate.id}`}>
                <Mail className="size-4" /> Compose
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {candidate.emails.length ? (
              candidate.emails.map((email) => (
                <div key={email.id} className="flex items-center gap-4 rounded-xl border p-4">
                  <div className="grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-400/10 dark:text-blue-300">
                    <Mail className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{email.subject}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {email.recipient} · {timeAgo(email.sent_at || email.created_at)}
                    </p>
                  </div>
                  <StatusBadge status={email.status} />
                </div>
              ))
            ) : (
              <EmptyState message="No emails have been sent to this candidate." />
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === "History" && (
        <Card className="mt-5">
          <CardHeader>
            <CardTitle>Candidate history</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="relative ml-3 border-l pl-7">
              {activities.map((activity) => (
                <div key={activity.id} className="relative pb-7 last:pb-0">
                  <span className="absolute -left-[34px] top-1.5 size-3 rounded-full border-2 border-card bg-primary" />
                  <p className="text-sm font-semibold">{activity.description}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {activity.user_name} · {timeAgo(activity.timestamp)}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="grid min-h-44 place-items-center rounded-xl border border-dashed text-center">
      <div>
        <FileOutput className="mx-auto size-6 text-muted-foreground" />
        <p className="mt-3 text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}
