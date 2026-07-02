"use client";

import {
  Braces,
  Eye,
  FileText,
  Pencil,
  Plus,
  Search,
  Stamp,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";

import { LetterheadDialog } from "@/components/letterhead-dialog";
import { RichTextEditor } from "@/components/rich-text-editor";
import { useAuth } from "@/lib/auth-context";

function textToHtml(text?: string | null): string {
  if (!text) return "";
  return text
    .split("\n")
    .map((line) => `<div>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") || "<br>"}</div>`)
    .join("");
}

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import type { Template } from "@/lib/types";
import { formatDate } from "@/lib/utils";

const categories = ["all", "onboarding", "internship", "completion", "offboarding"] as const;

const categoryStyle: Record<Template["category"], string> = {
  onboarding: "from-blue-500 to-indigo-500",
  internship: "from-amber-500 to-orange-500",
  completion: "from-emerald-500 to-teal-500",
  offboarding: "from-slate-500 to-slate-700",
};

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [connected, setConnected] = useState(false);
  const [category, setCategory] = useState<(typeof categories)[number]>("all");
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [mode, setMode] = useState<"editor" | "upload">("editor");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<Template | null>(null);
  const [editTemplate, setEditTemplate] = useState<Template | null>(null);
  const [letterheadOpen, setLetterheadOpen] = useState(false);
  const [createHtml, setCreateHtml] = useState("");
  const [editHtml, setEditHtml] = useState("");
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (editTemplate) {
      setEditHtml(editTemplate.body_html || textToHtml(editTemplate.body_text));
    }
  }, [editTemplate]);

  async function refresh() {
    try {
      const result = await api<Template[]>("/templates");
      setTemplates(result);
      setConnected(true);
    } catch {
      setTemplates([]);
      setConnected(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const filtered = useMemo(
    () =>
      templates.filter(
        (template) =>
          (category === "all" || template.category === category) &&
          template.name.toLowerCase().includes(search.toLowerCase()),
      ),
    [category, search, templates],
  );

  async function saveTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const form = new FormData(event.currentTarget);
    try {
      if (mode === "upload") {
        await api<Template>("/templates/upload", { method: "POST", body: form });
      } else {
        await api<Template>("/templates", {
          method: "POST",
          body: JSON.stringify({
            name: form.get("name"),
            category: form.get("category"),
            description: form.get("description"),
            body_html: createHtml,
          }),
        });
      }
      await refresh();
      setDialogOpen(false);
      setCreateHtml("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save template");
    } finally {
      setBusy(false);
    }
  }

  async function updateTemplate(event: FormEvent<HTMLFormElement>) {
    if (!editTemplate) return;
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const form = new FormData(event.currentTarget);
    try {
      await api<Template>(`/templates/${editTemplate.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.get("name"),
          category: form.get("category"),
          description: form.get("description"),
          body_html: editHtml,
        }),
      });
      await refresh();
      setEditTemplate(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update template");
    } finally {
      setBusy(false);
    }
  }

  async function deleteTemplate(template: Template) {
    if (!window.confirm(`Delete "${template.name}"? It will be removed from the library.`)) return;
    try {
      await api<{ message: string }>(`/templates/${template.id}`, { method: "DELETE" });
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to delete template");
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] animate-fade-up">
      <PageHeader
        eyebrow="Document library"
        title="Templates"
        description="Create repeatable, approved documents with candidate data merged automatically."
        connected={connected}
        actions={
          <>
            {isAdmin && (
              <Button variant="outline" onClick={() => setLetterheadOpen(true)}>
                <Stamp className="size-4" /> Letterhead
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                setMode("upload");
                setDialogOpen(true);
              }}
            >
              <UploadCloud className="size-4" /> Upload DOCX
            </Button>
            <Button
              onClick={() => {
                setMode("editor");
                setDialogOpen(true);
              }}
            >
              <Plus className="size-4" /> New template
            </Button>
          </>
        }
      />

      <div className="mb-5 flex flex-col gap-3 rounded-2xl border bg-card p-3 shadow-soft lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search templates"
            className="border-0 bg-muted/60 pl-9 shadow-none"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto">
          {categories.map((item) => (
            <Button
              key={item}
              size="sm"
              variant={category === item ? "secondary" : "ghost"}
              onClick={() => setCategory(item)}
              className="capitalize"
            >
              {item}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {filtered.length === 0 && (
          <Card className="md:col-span-2 xl:col-span-3">
            <CardContent className="grid place-items-center gap-1 py-16 text-center">
              <FileText className="size-8 text-muted-foreground/40" />
              <p className="text-sm font-medium">No templates found</p>
              <p className="text-xs text-muted-foreground">
                Create a template or upload a DOCX to get started.
              </p>
            </CardContent>
          </Card>
        )}
        {filtered.map((template) => (
          <Card
            key={template.id}
            className="group overflow-hidden transition-all hover:-translate-y-1 hover:border-primary/20"
          >
            <div className={`h-1.5 bg-gradient-to-r ${categoryStyle[template.category]}`} />
            <CardContent className="p-5">
              <div className="flex items-start gap-4">
                <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-muted text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary">
                  <FileText className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between">
                    <div>
                      <h2 className="font-[family-name:var(--font-manrope)] font-extrabold">
                        {template.name}
                      </h2>
                      <Badge variant="secondary" className="mt-2 capitalize">
                        {template.category}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        title="Preview"
                        aria-label="Preview template"
                        onClick={() => setPreviewTemplate(template)}
                      >
                        <Eye className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        title="Edit"
                        aria-label="Edit template"
                        onClick={() => setEditTemplate(template)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        title="Delete"
                        aria-label="Delete template"
                        onClick={() => deleteTemplate(template)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
              <p className="mt-4 line-clamp-2 min-h-10 text-sm leading-5 text-muted-foreground">
                {template.description}
              </p>
              <div className="mt-5 flex flex-wrap gap-1.5">
                {template.placeholders.slice(0, 4).map((placeholder) => (
                  <span
                    key={placeholder}
                    className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 font-mono text-[10px] text-muted-foreground"
                  >
                    <Braces className="size-2.5" />
                    {placeholder}
                  </span>
                ))}
                {template.placeholders.length > 4 && (
                  <span className="rounded-md bg-muted px-2 py-1 text-[10px]">
                    +{template.placeholders.length - 4}
                  </span>
                )}
              </div>
              <div className="mt-5 flex items-center justify-between border-t pt-4 text-xs text-muted-foreground">
                <span>{template.original_filename ? "DOCX template" : "Text template"}</span>
                <span>Updated {formatDate(template.updated_at)}</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mode === "upload" ? "Upload DOCX template" : "Create template"}</DialogTitle>
            <DialogDescription>
              Use placeholders like {"{{name}}"}, {"{{mentor}}"}, and {"{{joining_date}}"}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveTemplate} className="grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="template-name">Template name</Label>
              <Input id="template-name" name="name" placeholder="Offer Letter" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-category">Category</Label>
              <select
                id="template-category"
                name="category"
                required
                className="h-10 w-full rounded-xl border bg-card px-3 text-sm"
              >
                <option value="onboarding">Onboarding</option>
                <option value="internship">Internship</option>
                <option value="completion">Completion</option>
                <option value="offboarding">Offboarding</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="template-description">Description</Label>
              <Input
                id="template-description"
                name="description"
                placeholder="When and how this template is used"
              />
            </div>
            {mode === "upload" ? (
              <div className="space-y-2">
                <Label htmlFor="template-file">DOCX file</Label>
                <Input id="template-file" name="file" type="file" accept=".docx" required />
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Template body</Label>
                <RichTextEditor
                  value={createHtml}
                  onChange={setCreateHtml}
                  placeholder="Dear {{name}}, welcome to Fraction Labs…"
                />
                <p className="text-xs text-muted-foreground">
                  Format text with the toolbar. Use placeholders like {"{{name}}"}, {"{{mentor}}"},
                  {" "}
                  {"{{joining_date}}"}.
                </p>
              </div>
            )}
            {message && <p className="text-sm text-destructive">{message}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : mode === "upload" ? "Upload template" : "Create template"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Preview document content */}
      <Dialog open={!!previewTemplate} onOpenChange={(open) => !open && setPreviewTemplate(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{previewTemplate?.name}</DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="capitalize">
                {previewTemplate?.category}
              </Badge>
              <span>
                {previewTemplate?.original_filename
                  ? `DOCX · ${previewTemplate.original_filename}`
                  : "Text template"}
              </span>
            </DialogDescription>
          </DialogHeader>
          {previewTemplate?.placeholders && previewTemplate.placeholders.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {previewTemplate.placeholders.map((placeholder) => (
                <span
                  key={placeholder}
                  className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 font-mono text-[10px] text-muted-foreground"
                >
                  <Braces className="size-2.5" />
                  {placeholder}
                </span>
              ))}
            </div>
          )}
          <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap rounded-xl border bg-muted/40 p-4 text-sm leading-6">
            {previewTemplate?.body_text || "This template has no readable text content."}
          </pre>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPreviewTemplate(null)}>
              Close
            </Button>
            <Button
              onClick={() => {
                setEditTemplate(previewTemplate);
                setPreviewTemplate(null);
              }}
            >
              <Pencil className="size-4" /> Edit
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit template */}
      <Dialog open={!!editTemplate} onOpenChange={(open) => !open && setEditTemplate(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit template</DialogTitle>
            <DialogDescription>
              Update details and content. Placeholders like {"{{name}}"} are detected automatically.
            </DialogDescription>
          </DialogHeader>
          <form key={editTemplate?.id} onSubmit={updateTemplate} className="grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name">Template name</Label>
              <Input id="edit-name" name="name" defaultValue={editTemplate?.name} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-category">Category</Label>
              <select
                id="edit-category"
                name="category"
                defaultValue={editTemplate?.category}
                required
                className="h-10 w-full rounded-xl border bg-card px-3 text-sm"
              >
                <option value="onboarding">Onboarding</option>
                <option value="internship">Internship</option>
                <option value="completion">Completion</option>
                <option value="offboarding">Offboarding</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-description">Description</Label>
              <Input
                id="edit-description"
                name="description"
                defaultValue={editTemplate?.description ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label>Template body</Label>
              <RichTextEditor
                key={editTemplate?.id}
                value={editHtml}
                onChange={setEditHtml}
                placeholder="Dear {{name}}, …"
              />
              {editTemplate?.original_filename && (
                <p className="text-xs text-muted-foreground">
                  Editing here updates the merge content; the original DOCX file is kept as-is.
                </p>
              )}
            </div>
            {message && <p className="text-sm text-destructive">{message}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setEditTemplate(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <LetterheadDialog open={letterheadOpen} onOpenChange={setLetterheadOpen} />
    </div>
  );
}
