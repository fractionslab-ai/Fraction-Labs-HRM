"use client";

import {
  CalendarClock,
  CheckCheck,
  Eye,
  Mail,
  MoreHorizontal,
  Paperclip,
  Plus,
  Search,
  Send,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useMemo, useState } from "react";

import {
  DataTableShell,
  Table,
  TableHead,
  Td,
  Th,
} from "@/components/data-table-shell";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/rich-text-editor";
import { api } from "@/lib/api";
import { demoCandidates, demoEmails } from "@/lib/demo-data";
import type { Candidate, EmailRecord, GeneratedDocument } from "@/lib/types";
import { formatDate, timeAgo } from "@/lib/utils";

function textToHtml(text: string): string {
  return text
    .split("\n")
    .map((line) => `<div>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") || "<br>"}</div>`)
    .join("");
}

const emailTemplates = {
  welcome: {
    subject: "Welcome to Fraction Labs, {{name}}!",
    body: "Hello {{name}},\n\nWelcome to Fraction Labs. Your mentor, {{mentor}}, will help you get started on {{joining_date}}.",
  },
  offer: {
    subject: "Your Fraction Labs offer",
    body: "Hello {{name}},\n\nWe are delighted to share your offer for the program beginning {{joining_date}}.",
  },
  certificate: {
    subject: "Your completion certificate",
    body: "Hello {{name}},\n\nCongratulations on completing your program with Fraction Labs.",
  },
  relieving: {
    subject: "Fraction Labs relieving letter",
    body: "Hello {{name}},\n\nPlease find the details of your completed engagement ending {{end_date}}.",
  },
};

function EmailCenterPageContent() {
  const searchParams = useSearchParams();
  const [emails, setEmails] = useState<EmailRecord[]>(demoEmails);
  const [candidates, setCandidates] = useState<Candidate[]>(demoCandidates);
  const [documents, setDocuments] = useState<GeneratedDocument[]>([]);
  const [connected, setConnected] = useState(false);
  const [search, setSearch] = useState("");
  const [composeOpen, setComposeOpen] = useState(Boolean(searchParams.get("candidate")));
  const [selectedTemplate, setSelectedTemplate] = useState<keyof typeof emailTemplates>("welcome");
  const [bodyHtml, setBodyHtml] = useState(textToHtml(emailTemplates.welcome.body));
  const [selectedDocs, setSelectedDocs] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function refresh() {
    try {
      const [emailData, candidateData, documentData] = await Promise.all([
        api<EmailRecord[]>("/emails"),
        api<{ items: Candidate[] }>("/candidates?page_size=100"),
        api<GeneratedDocument[]>("/documents"),
      ]);
      setEmails(emailData);
      setCandidates(candidateData.items);
      setDocuments(documentData);
      setConnected(true);
    } catch {
      setConnected(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  // When the message template changes, load its body into the editor.
  useEffect(() => {
    setBodyHtml(textToHtml(emailTemplates[selectedTemplate].body));
  }, [selectedTemplate]);

  function toggleDoc(id: string) {
    setSelectedDocs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const filtered = useMemo(
    () =>
      emails.filter((email) =>
        `${email.recipient} ${email.subject} ${email.template_name || ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [emails, search],
  );

  async function sendEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const form = new FormData(event.currentTarget);
    const scheduledAt = String(form.get("scheduled_at") || "");
    try {
      await api<EmailRecord[]>("/emails/send", {
        method: "POST",
        body: JSON.stringify({
          candidate_ids: form.getAll("candidate_ids").map(String),
          subject: form.get("subject"),
          body_html: bodyHtml,
          template_name: form.get("template_name"),
          scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
          document_ids: [...selectedDocs],
        }),
      });
      await refresh();
      setComposeOpen(false);
      setSelectedDocs(new Set());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to send email");
    } finally {
      setBusy(false);
    }
  }

  const sent = emails.filter((email) =>
    ["sent", "delivered", "opened"].includes(email.status),
  ).length;
  const delivered = emails.filter((email) =>
    ["delivered", "opened"].includes(email.status),
  ).length;
  const opened = emails.filter((email) => email.status === "opened").length;

  return (
    <div className="mx-auto max-w-[1500px] animate-fade-up">
      <PageHeader
        eyebrow="Candidate communications"
        title="Email center"
        description="Send personalized messages one-to-one or in bulk, schedule delivery, and follow engagement."
        connected={connected}
        actions={
          <Button onClick={() => setComposeOpen(true)}>
            <Plus className="size-4" /> Compose email
          </Button>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Sent", value: sent, icon: Send, color: "text-blue-600" },
          { label: "Delivered", value: delivered, icon: CheckCheck, color: "text-emerald-600" },
          { label: "Opened", value: opened, icon: Eye, color: "text-violet-600" },
          {
            label: "Scheduled",
            value: emails.filter((email) => email.status === "scheduled").length,
            icon: CalendarClock,
            color: "text-amber-600",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-soft"
          >
            <div className={`grid size-11 place-items-center rounded-xl bg-muted ${item.color}`}>
              <item.icon className="size-5" />
            </div>
            <div>
              <p className="text-2xl font-extrabold">{item.value}</p>
              <p className="text-xs text-muted-foreground">{item.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mb-4 flex rounded-2xl border bg-card p-3 shadow-soft">
        <div className="relative w-full max-w-md">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search subject or recipient"
            className="border-0 bg-muted/60 pl-9 shadow-none"
          />
        </div>
      </div>

      <DataTableShell>
        <Table>
          <TableHead>
            <tr>
              <Th>Message</Th>
              <Th>Recipient</Th>
              <Th>Template</Th>
              <Th>Status</Th>
              <Th>Activity</Th>
              <Th className="w-12" />
            </tr>
          </TableHead>
          <tbody className="divide-y">
            {filtered.map((email) => (
              <tr key={email.id} className="transition-colors hover:bg-muted/35">
                <Td>
                  <div className="flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-400/10 dark:text-blue-300">
                      <Mail className="size-4" />
                    </div>
                    <div>
                      <p className="flex items-center gap-1.5 max-w-sm truncate font-bold">
                        {email.subject}
                        {(email.attachment_document_ids?.length ?? 0) > 0 && (
                          <span
                            title={`${email.attachment_document_ids?.length} attachment(s)`}
                            className="inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground"
                          >
                            <Paperclip className="size-3" />
                            {email.attachment_document_ids?.length}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {timeAgo(email.created_at)}
                      </p>
                    </div>
                  </div>
                </Td>
                <Td>{email.recipient}</Td>
                <Td>{email.template_name || "Custom"}</Td>
                <Td>
                  <StatusBadge status={email.status} />
                </Td>
                <Td className="text-xs text-muted-foreground">
                  {email.opened_at
                    ? `Opened ${timeAgo(email.opened_at)}`
                    : email.delivered_at
                      ? `Delivered ${timeAgo(email.delivered_at)}`
                      : email.scheduled_at
                        ? `Due ${formatDate(email.scheduled_at)}`
                        : "Queued"}
                </Td>
                <Td>
                  <Button variant="ghost" size="icon">
                    <MoreHorizontal className="size-4" />
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </DataTableShell>

      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Compose email</DialogTitle>
            <DialogDescription>
              Personalize every recipient with candidate placeholders and optionally schedule.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={sendEmail} className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="email-template">Message template</Label>
                <select
                  id="email-template"
                  name="template_name"
                  value={selectedTemplate}
                  onChange={(event) =>
                    setSelectedTemplate(event.target.value as keyof typeof emailTemplates)
                  }
                  className="h-10 w-full rounded-xl border bg-card px-3 text-sm"
                >
                  <option value="welcome">Welcome Mail</option>
                  <option value="offer">Offer Mail</option>
                  <option value="certificate">Certificate Mail</option>
                  <option value="relieving">Relieving Mail</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="email-schedule">Schedule (optional)</Label>
                <Input id="email-schedule" name="scheduled_at" type="datetime-local" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email-candidates">Recipients</Label>
              <select
                id="email-candidates"
                name="candidate_ids"
                multiple
                required
                defaultValue={
                  searchParams.get("candidate") ? [searchParams.get("candidate") as string] : []
                }
                className="min-h-28 w-full rounded-xl border bg-card p-2 text-sm"
              >
                {candidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id} className="rounded p-2">
                    {candidate.name} · {candidate.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email-subject">Subject</Label>
              <Input
                key={`subject-${selectedTemplate}`}
                id="email-subject"
                name="subject"
                defaultValue={emailTemplates[selectedTemplate].subject}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Message</Label>
              <RichTextEditor value={bodyHtml} onChange={setBodyHtml} placeholder="Hello {{name}}, …" />
              <p className="text-xs text-muted-foreground">
                Format with the toolbar. Placeholders: {"{{name}}"}, {"{{candidate_id}}"},{" "}
                {"{{mentor}}"}, {"{{joining_date}}"}, {"{{end_date}}"}
              </p>
            </div>

            <div className="space-y-2">
              <Label>Attach documents (optional)</Label>
              <div className="max-h-36 space-y-1 overflow-auto rounded-xl border p-2">
                {documents.length === 0 ? (
                  <p className="px-1 py-2 text-xs text-muted-foreground">
                    No generated documents yet — create them in the Documents section.
                  </p>
                ) : (
                  documents.map((doc) => (
                    <label
                      key={doc.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-1.5 py-1 text-sm hover:bg-muted"
                    >
                      <input
                        type="checkbox"
                        className="size-4 rounded border-input"
                        checked={selectedDocs.has(doc.id)}
                        onChange={() => toggleDoc(doc.id)}
                      />
                      <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{doc.name}</span>
                      <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">
                        {String(doc.metadata_json?.candidate || "")}
                      </span>
                    </label>
                  ))
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Each document is attached only to its own candidate&apos;s email
                {selectedDocs.size > 0 ? ` (${selectedDocs.size} selected).` : "."}
              </p>
            </div>
            {message && <p className="text-sm text-destructive">{message}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setComposeOpen(false)}>
                Save draft
              </Button>
              <Button type="submit" disabled={busy}>
                <Send className="size-4" /> {busy ? "Sending…" : "Send or schedule"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function EmailCenterPage() {
  return (
    <Suspense>
      <EmailCenterPageContent />
    </Suspense>
  );
}
