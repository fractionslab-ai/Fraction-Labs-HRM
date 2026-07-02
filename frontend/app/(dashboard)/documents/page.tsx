"use client";

import {
  Download,
  Eye,
  FileCheck2,
  FileOutput,
  Files,
  Loader2,
  Plus,
  Search,
  Trash2,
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
import { Badge } from "@/components/ui/badge";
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
import { api, fetchBlob } from "@/lib/api";
import type { Candidate, GeneratedDocument, Template } from "@/lib/types";
import { cn, formatDate } from "@/lib/utils";

function DocumentsPageContent() {
  const searchParams = useSearchParams();
  const [documents, setDocuments] = useState<GeneratedDocument[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [connected, setConnected] = useState(false);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(Boolean(searchParams.get("candidate")));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ doc: GeneratedDocument; url: string } | null>(null);

  async function refresh() {
    try {
      const [documentData, candidateData, templateData] = await Promise.all([
        api<GeneratedDocument[]>("/documents"),
        api<{ items: Candidate[] }>("/candidates?page_size=100"),
        api<Template[]>("/templates"),
      ]);
      setDocuments(documentData);
      setCandidates(candidateData.items);
      setTemplates(templateData);
      setConnected(true);
    } catch {
      setConnected(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const filtered = useMemo(
    () =>
      documents.filter((document) =>
        `${document.name} ${document.metadata_json.candidate || ""} ${
          document.metadata_json.template || ""
        }`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [documents, search],
  );

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((d) => selectedIds.has(d.id));

  const thisMonthCount = useMemo(() => {
    const now = new Date();
    return documents.filter((d) => {
      const created = new Date(d.created_at);
      return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear();
    }).length;
  }, [documents]);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const form = new FormData(event.currentTarget);
    const candidateIds = form.getAll("candidate_ids").map(String);
    try {
      await api<GeneratedDocument[]>("/documents/generate", {
        method: "POST",
        body: JSON.stringify({
          candidate_ids: candidateIds,
          template_id: form.get("template_id"),
          output_format: form.get("output_format"),
        }),
      });
      await refresh();
      setDialogOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to generate the document");
    } finally {
      setBusy(false);
    }
  }

  async function downloadDoc(doc: GeneratedDocument) {
    setPendingId(doc.id);
    try {
      const blob = await fetchBlob(`/documents/${doc.id}/file`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = doc.name;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setMessage("Unable to download this document.");
    } finally {
      setPendingId(null);
    }
  }

  async function openPreview(doc: GeneratedDocument) {
    if (doc.document_type !== "pdf") {
      // DOCX can't render in a browser frame — download instead.
      await downloadDoc(doc);
      return;
    }
    setPendingId(doc.id);
    try {
      const blob = await fetchBlob(`/documents/${doc.id}/file`);
      setPreview({ doc, url: URL.createObjectURL(blob) });
    } catch {
      setMessage("Unable to preview this document.");
    } finally {
      setPendingId(null);
    }
  }

  function closePreview() {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
  }

  async function deleteOne(doc: GeneratedDocument) {
    if (!window.confirm(`Delete "${doc.name}"?`)) return;
    try {
      await api<{ message: string }>(`/documents/${doc.id}`, { method: "DELETE" });
      await refresh();
    } catch {
      setMessage("Unable to delete this document.");
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds(() => (allFilteredSelected ? new Set() : new Set(filtered.map((d) => d.id))));
  }

  async function deleteSelected() {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Delete ${selectedIds.size} document(s)? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await api<{ message: string }>("/documents/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ ids: [...selectedIds] }),
      });
      setSelectedIds(new Set());
      await refresh();
    } catch {
      setMessage("Unable to delete the selected documents.");
    } finally {
      setDeleting(false);
    }
  }

  const stats = [
    { label: "Generated", value: documents.length, icon: Files, color: "text-blue-600" },
    {
      label: "PDF files",
      value: documents.filter((d) => d.document_type === "pdf").length,
      icon: FileCheck2,
      color: "text-rose-600",
    },
    { label: "This month", value: thisMonthCount, icon: FileOutput, color: "text-emerald-600" },
  ];

  return (
    <div className="mx-auto max-w-[1500px] animate-fade-up">
      <PageHeader
        eyebrow="Generated assets"
        title="Documents"
        description="Merge approved templates with candidate data, generate in bulk, and retain a complete audit trail."
        connected={connected}
        actions={
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="size-4" /> Generate documents
          </Button>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        {stats.map((item) => (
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
            placeholder="Search documents or candidates"
            className="border-0 bg-muted/60 pl-9 shadow-none"
          />
        </div>
      </div>

      {selectedIds.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3">
          <p className="text-sm font-medium">{selectedIds.size} selected</p>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
              Clear
            </Button>
            <Button variant="destructive" size="sm" onClick={deleteSelected} disabled={deleting}>
              {deleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
              {deleting ? "Deleting…" : `Delete ${selectedIds.size}`}
            </Button>
          </div>
        </div>
      )}

      <DataTableShell>
        <Table>
          <TableHead>
            <tr>
              <Th className="w-10">
                <input
                  type="checkbox"
                  aria-label="Select all"
                  className="size-4 rounded border-input align-middle"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAll}
                />
              </Th>
              <Th>Document</Th>
              <Th>Candidate</Th>
              <Th>Template</Th>
              <Th>Generated</Th>
              <Th>Format</Th>
              <Th className="w-32" />
            </tr>
          </TableHead>
          <tbody className="divide-y">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-14 text-center">
                  <p className="text-sm font-medium">No documents yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Use “Generate documents” to merge a template with candidate data.
                  </p>
                </td>
              </tr>
            )}
            {filtered.map((document) => (
              <tr
                key={document.id}
                className={cn(
                  "transition-colors hover:bg-muted/35",
                  selectedIds.has(document.id) && "bg-primary/5",
                )}
              >
                <Td>
                  <input
                    type="checkbox"
                    aria-label="Select document"
                    className="size-4 rounded border-input align-middle"
                    checked={selectedIds.has(document.id)}
                    onChange={() => toggleSelect(document.id)}
                  />
                </Td>
                <Td>
                  <div className="flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300">
                      <FileCheck2 className="size-4.5" />
                    </div>
                    <div>
                      <p className="max-w-xs truncate font-bold">{document.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {document.generated_by}
                      </p>
                    </div>
                  </div>
                </Td>
                <Td className="font-medium">{document.metadata_json.candidate || "Candidate"}</Td>
                <Td>{document.metadata_json.template || "Template"}</Td>
                <Td>{formatDate(document.created_at)}</Td>
                <Td>
                  <Badge variant="secondary">{document.document_type.toUpperCase()}</Badge>
                </Td>
                <Td>
                  <div className="flex">
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Preview"
                      aria-label="Preview document"
                      onClick={() => openPreview(document)}
                      disabled={pendingId === document.id}
                    >
                      {pendingId === document.id ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Download"
                      aria-label="Download document"
                      onClick={() => downloadDoc(document)}
                      disabled={pendingId === document.id}
                    >
                      <Download className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Delete"
                      aria-label="Delete document"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => deleteOne(document)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </DataTableShell>

      {/* Generate dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generate documents</DialogTitle>
            <DialogDescription>
              Select one or more candidates. Each output is stored and logged automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={generate} className="grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="document-template">Template</Label>
              <select
                id="document-template"
                name="template_id"
                required
                className="h-10 w-full rounded-xl border bg-card px-3 text-sm"
              >
                <option value="">Select a template</option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name} · {template.category}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="document-candidates">Candidates</Label>
              <select
                id="document-candidates"
                name="candidate_ids"
                multiple
                required
                defaultValue={
                  searchParams.get("candidate") ? [searchParams.get("candidate") as string] : []
                }
                className="min-h-36 w-full rounded-xl border bg-card p-2 text-sm"
              >
                {candidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id} className="rounded p-2">
                    {candidate.candidate_id} · {candidate.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Hold Ctrl or Cmd to select multiple candidates.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="document-format">Output format</Label>
              <select
                id="document-format"
                name="output_format"
                className="h-10 w-full rounded-xl border bg-card px-3 text-sm"
              >
                <option value="pdf">PDF</option>
                <option value="docx">DOCX</option>
              </select>
            </div>
            {message && <p className="text-sm text-destructive">{message}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                <FileOutput className="size-4" /> {busy ? "Generating…" : "Generate"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* PDF preview dialog */}
      <Dialog open={!!preview} onOpenChange={(open) => !open && closePreview()}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate">{preview?.doc.name}</DialogTitle>
            <DialogDescription>
              {preview?.doc.metadata_json.template} · {preview?.doc.metadata_json.candidate}
            </DialogDescription>
          </DialogHeader>
          {preview && (
            <iframe
              title="Document preview"
              src={preview.url}
              className="h-[70vh] w-full rounded-xl border"
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={closePreview}>
              Close
            </Button>
            {preview && (
              <Button onClick={() => downloadDoc(preview.doc)}>
                <Download className="size-4" /> Download
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function DocumentsPage() {
  return (
    <Suspense>
      <DocumentsPageContent />
    </Suspense>
  );
}
