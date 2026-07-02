"use client";

import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  UserPlus,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useMemo, useState } from "react";

import {
  DataTableShell,
  Table,
  TableHead,
  Td,
  Th,
} from "@/components/data-table-shell";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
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
import { api } from "@/lib/api";
import type { Candidate, CandidateStatus, ImportValidation } from "@/lib/types";
import { cn, formatDate, initials } from "@/lib/utils";

interface CandidatePage {
  items: Candidate[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

const PAGE_SIZE = 20;

const emptyPage: CandidatePage = {
  items: [],
  total: 0,
  page: 1,
  page_size: PAGE_SIZE,
  pages: 1,
};

interface ImportRow {
  candidate_id: string;
  name: string;
  email: string;
  mentor: string;
  joining_date: string;
  end_date: string;
  status?: string;
  phone?: string | null;
  college?: string | null;
  department?: string | null;
  batch_name?: string | null;
  selected?: boolean;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// A row can be imported as long as it has a name or a valid email.
function isImportable(row: ImportRow): boolean {
  return Boolean((row.name || "").trim()) || EMAIL_RE.test((row.email || "").trim());
}

const importColumns: { key: keyof ImportRow; label: string; type?: string }[] = [
  { key: "candidate_id", label: "Candidate ID" },
  { key: "name", label: "Name" },
  { key: "email", label: "Email", type: "email" },
  { key: "mentor", label: "Mentor" },
  { key: "joining_date", label: "Joining date", type: "date" },
  { key: "end_date", label: "End date", type: "date" },
];

function CandidatesPageContent() {
  const searchParams = useSearchParams();
  const [candidates, setCandidates] = useState<CandidatePage>(emptyPage);
  const [connected, setConnected] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | CandidateStatus>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(searchParams.get("import") === "true");
  const [importResult, setImportResult] = useState<ImportValidation | null>(null);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectAllMatching, setSelectAllMatching] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Reset filters to default and jump to the newest (top) of page 1.
  const goToTopAndReload = useCallback(() => {
    setSearch("");
    setStatusFilter("all");
    setPage(1);
    setSelectedIds(new Set());
    setSelectAllMatching(false);
    setReloadKey((key) => key + 1);
  }, []);

  const importableCount = useMemo(() => importRows.filter(isImportable).length, [importRows]);
  const selectedCount = useMemo(
    () => importRows.filter((row) => row.selected && isImportable(row)).length,
    [importRows],
  );
  const allSelected = importableCount > 0 && selectedCount === importableCount;

  const items = candidates.items;
  const allOnPageSelected =
    items.length > 0 && items.every((candidate) => selectedIds.has(candidate.id));
  const selectionCount = selectAllMatching ? candidates.total : selectedIds.size;
  // Offer "select everything" once the whole page is ticked and more pages exist.
  const canSelectAllMatching =
    !selectAllMatching && allOnPageSelected && candidates.total > items.length;

  const refresh = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(PAGE_SIZE),
      });
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);
      const result = await api<CandidatePage>(`/candidates?${params.toString()}`);
      setCandidates(result);
      setConnected(true);
    } catch {
      setCandidates(emptyPage);
      setConnected(false);
    }
  }, [page, search, statusFilter]);

  // Fetch on page/search/status change (debounced so typing doesn't spam the API).
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 250);
    return () => clearTimeout(timer);
  }, [refresh, reloadKey]);

  // Reset to the first page and clear selection whenever the filter changes.
  useEffect(() => {
    setPage(1);
    setSelectAllMatching(false);
    setSelectedIds(new Set());
  }, [search, statusFilter]);

  // Drop selections that are no longer on the current page.
  useEffect(() => {
    setSelectedIds((prev) => {
      const onPage = new Set(items.map((candidate) => candidate.id));
      const next = new Set([...prev].filter((id) => onPage.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  function clearSelection() {
    setSelectedIds(new Set());
    setSelectAllMatching(false);
  }

  function toggleSelectCandidate(id: string) {
    setSelectAllMatching(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectPage() {
    setSelectAllMatching(false);
    setSelectedIds(() => (allOnPageSelected ? new Set() : new Set(items.map((c) => c.id))));
  }

  async function deleteSelected() {
    if (selectionCount === 0) return;
    if (
      !window.confirm(
        `Delete ${selectionCount} candidate(s)? This cannot be undone.`,
      )
    )
      return;
    setDeleting(true);
    try {
      const body = selectAllMatching
        ? {
            all: true,
            search: search.trim() || undefined,
            status: statusFilter !== "all" ? statusFilter : undefined,
          }
        : { ids: [...selectedIds] };
      await api<{ message: string }>("/candidates/bulk-delete", {
        method: "POST",
        body: JSON.stringify(body),
      });
      clearSelection();
      setPage(1);
      setReloadKey((key) => key + 1);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to delete candidates");
    } finally {
      setDeleting(false);
    }
  }

  function exportCsv() {
    const headers = ["candidate_id", "name", "email", "mentor", "joining_date", "end_date", "status"];
    const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = items.map((c) =>
      [c.candidate_id, c.name, c.email, c.mentor, c.joining_date, c.end_date, c.status]
        .map(escape)
        .join(","),
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `candidates-page-${page}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function createCandidate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const form = new FormData(event.currentTarget);
    try {
      await api<Candidate>("/candidates", {
        method: "POST",
        body: JSON.stringify({
          candidate_id: form.get("candidate_id"),
          name: form.get("name"),
          email: form.get("email"),
          mentor: form.get("mentor"),
          joining_date: form.get("joining_date"),
          end_date: form.get("end_date"),
          phone: form.get("phone") || null,
          college: form.get("college") || null,
          department: form.get("department") || null,
          status: "pending",
        }),
      });
      setCreateOpen(false);
      goToTopAndReload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create candidate");
    } finally {
      setBusy(false);
    }
  }

  async function uploadImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);
    try {
      const result = await api<ImportValidation>("/imports/upload", {
        method: "POST",
        body: formData,
      });
      setImportResult(result);
      const skippedRows = (result.errors ?? []).map(
        (error) => error.data as unknown as ImportRow,
      );
      const allRows = [...(result.rows as unknown as ImportRow[]), ...skippedRows];
      setImportRows(
        allRows.map((row) => {
          const normalized: ImportRow = {
            candidate_id: row.candidate_id ?? "",
            name: row.name ?? "",
            email: row.email ?? "",
            mentor: row.mentor ?? "",
            joining_date: row.joining_date ?? "",
            end_date: row.end_date ?? "",
            status: row.status ?? "pending",
            phone: row.phone ?? null,
            college: row.college ?? null,
            department: row.department ?? null,
            batch_name: row.batch_name ?? null,
          };
          // Pre-select rows that can already be imported.
          normalized.selected = isImportable(normalized);
          return normalized;
        }),
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to validate import");
    } finally {
      setBusy(false);
    }
  }

  function updateImportCell(index: number, key: keyof ImportRow, value: string) {
    setImportRows((rows) =>
      rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)),
    );
  }

  function toggleImportRow(index: number) {
    setImportRows((rows) =>
      rows.map((row, i) => (i === index ? { ...row, selected: !row.selected } : row)),
    );
  }

  function removeImportRow(index: number) {
    setImportRows((rows) => rows.filter((_, i) => i !== index));
  }

  function toggleSelectAll() {
    const next = !allSelected;
    setImportRows((rows) =>
      rows.map((row) => ({ ...row, selected: next && isImportable(row) })),
    );
  }

  function resetImport() {
    setImportResult(null);
    setImportRows([]);
    setMessage(null);
  }

  async function approveImport() {
    if (!importResult) return;
    const rows = importRows.filter((row) => row.selected && isImportable(row));
    if (rows.length === 0) {
      setMessage("Select at least one row with a name or a valid email to import.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await api(`/imports/${importResult.job_id}/approve`, {
        method: "POST",
        body: JSON.stringify({ skip_duplicates: true, rows }),
      });
      setImportOpen(false);
      resetImport();
      goToTopAndReload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to approve import");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] animate-fade-up">
      <PageHeader
        eyebrow="People directory"
        title="Candidates"
        description="Manage every candidate from first import through completion and offboarding."
        connected={connected}
        actions={
          <>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <UploadCloud className="size-4" /> Import
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" /> Add candidate
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-col gap-3 rounded-2xl border bg-card p-3 shadow-soft sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, ID, email, or mentor"
            className="border-0 bg-muted/60 pl-9 shadow-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "pending", "active", "completed", "offboarded"] as const).map(
            (status) => (
              <Button
                key={status}
                variant={statusFilter === status ? "secondary" : "ghost"}
                size="sm"
                className="capitalize"
                onClick={() => setStatusFilter(status)}
              >
                {status}
              </Button>
            ),
          )}
        </div>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={items.length === 0}>
          <Download className="size-3.5" /> Export
        </Button>
      </div>

      {(selectedIds.size > 0 || selectAllMatching) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-medium">
              {selectAllMatching
                ? `All ${candidates.total} candidates selected`
                : `${selectedIds.size} selected`}
            </span>
            {canSelectAllMatching && (
              <button
                onClick={() => setSelectAllMatching(true)}
                className="font-semibold text-primary underline-offset-2 hover:underline"
              >
                Select all {candidates.total}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={clearSelection}>
              Clear
            </Button>
            <Button variant="destructive" size="sm" onClick={deleteSelected} disabled={deleting}>
              <Trash2 className="size-3.5" />
              {deleting ? "Deleting…" : `Delete ${selectionCount}`}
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
                  aria-label="Select all on page"
                  className="size-4 rounded border-input align-middle"
                  checked={allOnPageSelected || selectAllMatching}
                  onChange={toggleSelectPage}
                />
              </Th>
              <Th>Candidate</Th>
              <Th>ID</Th>
              <Th>Mentor</Th>
              <Th>Duration</Th>
              <Th>Status</Th>
              <Th className="w-12" />
            </tr>
          </TableHead>
          <tbody className="divide-y">
            {items.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-14 text-center">
                  <p className="text-sm font-medium">No candidates found</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Import a file or add a candidate to get started.
                  </p>
                </td>
              </tr>
            )}
            {items.map((candidate) => (
              <tr
                key={candidate.id}
                className={cn(
                  "group transition-colors hover:bg-muted/35",
                  (selectAllMatching || selectedIds.has(candidate.id)) && "bg-primary/5",
                )}
              >
                <Td>
                  <input
                    type="checkbox"
                    aria-label="Select candidate"
                    className="size-4 rounded border-input align-middle"
                    checked={selectAllMatching || selectedIds.has(candidate.id)}
                    onChange={() => toggleSelectCandidate(candidate.id)}
                  />
                </Td>
                <Td>
                  <Link href={`/candidates/${candidate.id}`} className="flex items-center gap-3">
                    <div className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-blue-100 to-indigo-100 text-xs font-bold text-blue-700 dark:from-blue-500/15 dark:to-indigo-500/15 dark:text-blue-300">
                      {initials(candidate.name)}
                    </div>
                    <div>
                      <p className="font-bold group-hover:text-primary">
                        {candidate.name || "Unnamed candidate"}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {candidate.email || "No email"}
                      </p>
                    </div>
                  </Link>
                </Td>
                <Td>
                  <span className="rounded-lg bg-muted px-2.5 py-1 font-mono text-xs">
                    {candidate.candidate_id}
                  </span>
                </Td>
                <Td className="font-medium">{candidate.mentor || "—"}</Td>
                <Td>
                  <p className="font-medium">{formatDate(candidate.joining_date)}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    to {formatDate(candidate.end_date)}
                  </p>
                </Td>
                <Td>
                  <StatusBadge status={candidate.status} />
                </Td>
                <Td>
                  <Button variant="ghost" size="icon" asChild>
                    <Link href={`/candidates/${candidate.id}`} aria-label="View candidate">
                      <MoreHorizontal className="size-4" />
                    </Link>
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <div className="flex items-center justify-between border-t px-5 py-3.5">
          <p className="text-xs text-muted-foreground">
            Showing <strong className="text-foreground">{items.length}</strong> of{" "}
            {candidates.total} candidates
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="px-1 text-xs font-medium text-muted-foreground">
              Page {candidates.page} of {candidates.pages}
            </span>
            <Button
              variant="outline"
              size="icon"
              disabled={page >= candidates.pages}
              onClick={() => setPage((p) => p + 1)}
              aria-label="Next page"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      </DataTableShell>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a candidate</DialogTitle>
            <DialogDescription>
              Create an individual profile. Bulk records are faster through Import.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={createCandidate} className="grid gap-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="candidate-id">Candidate ID</Label>
                <Input id="candidate-id" name="candidate_id" placeholder="FL-2026-044" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="candidate-name">Full name</Label>
                <Input id="candidate-name" name="name" placeholder="Anaya Rao" required />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="candidate-email">Email</Label>
              <Input
                id="candidate-email"
                name="email"
                type="email"
                placeholder="anaya@example.com"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="candidate-mentor">Mentor</Label>
                <Input id="candidate-mentor" name="mentor" placeholder="Nisha Kapoor" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="candidate-phone">Phone</Label>
                <Input id="candidate-phone" name="phone" placeholder="+91 98765 43210" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="candidate-college">College</Label>
                <Input id="candidate-college" name="college" placeholder="IIT Bombay" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="candidate-department">Department</Label>
                <Input id="candidate-department" name="department" placeholder="Computer Science" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="joining-date">Joining date</Label>
                <Input id="joining-date" name="joining_date" type="date" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="end-date">End date</Label>
                <Input id="end-date" name="end_date" type="date" required />
              </div>
            </div>
            {message && <p className="text-sm text-destructive">{message}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                <UserPlus className="size-4" /> {busy ? "Creating…" : "Create candidate"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          setImportOpen(open);
          if (!open) resetImport();
        }}
      >
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Import candidates</DialogTitle>
            <DialogDescription>
              Upload CSV, XLSX, XLS, or PDF. A row imports with just a name or email — fill in
              any missing details below before approving.
            </DialogDescription>
          </DialogHeader>
          {!importResult ? (
            <form onSubmit={uploadImport} className="space-y-4">
              <label className="flex min-h-52 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-primary/25 bg-primary/[0.025] p-8 text-center transition-colors hover:bg-primary/[0.05]">
                <div className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <FileSpreadsheet className="size-6" />
                </div>
                <p className="mt-4 text-sm font-bold">Drop a candidate file here</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Only a Name or Email is required — anything else can be filled in after.
                </p>
                <Input
                  type="file"
                  name="file"
                  accept=".csv,.xlsx,.xls,.pdf"
                  required
                  className="mt-5 max-w-sm bg-card"
                />
              </label>
              {message && <p className="text-sm text-destructive">{message}</p>}
              <div className="flex justify-end">
                <Button type="submit" disabled={busy}>
                  <UploadCloud className="size-4" /> {busy ? "Validating…" : "Validate file"}
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border bg-muted/35 p-4">
                  <p className="text-2xl font-extrabold">{importRows.length}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Total rows</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/20 dark:bg-emerald-400/5">
                  <p className="text-2xl font-extrabold text-emerald-600">{importableCount}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="size-3" /> Ready to import
                  </p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/20 dark:bg-amber-400/5">
                  <p className="text-2xl font-extrabold text-amber-600">
                    {importRows.length - importableCount}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                    <XCircle className="size-3" /> Need a name or email
                  </p>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                Tick the rows to import, edit any cell to fill missing details (highlighted), or
                remove rows you don’t want. A blank Candidate ID is auto-generated.
              </p>

              <div className="max-h-[22rem] overflow-auto rounded-xl border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-muted">
                    <tr>
                      <th className="px-2 py-2">
                        <input
                          type="checkbox"
                          aria-label="Select all"
                          className="size-4 rounded border-input align-middle"
                          checked={allSelected}
                          onChange={toggleSelectAll}
                        />
                      </th>
                      {importColumns.map((col) => (
                        <th key={col.key} className="px-2 py-2 font-semibold">
                          {col.label}
                        </th>
                      ))}
                      <th className="px-2 py-2 font-semibold text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.map((row, index) => {
                      const ok = isImportable(row);
                      return (
                        <tr key={index} className={ok ? "" : "bg-amber-50/60 dark:bg-amber-400/5"}>
                          <td className="px-2 py-1.5 align-middle">
                            <input
                              type="checkbox"
                              aria-label="Select row"
                              disabled={!ok}
                              title={ok ? "Include in import" : "Needs a name or email first"}
                              className="size-4 rounded border-input align-middle disabled:opacity-40"
                              checked={Boolean(row.selected && ok)}
                              onChange={() => toggleImportRow(index)}
                            />
                          </td>
                          {importColumns.map((col) => {
                            const value = (row[col.key] as string) || "";
                            const empty = value.trim() === "";
                            return (
                              <td key={col.key} className="px-1 py-1">
                                <input
                                  type={col.type || "text"}
                                  value={value}
                                  onChange={(event) =>
                                    updateImportCell(index, col.key, event.target.value)
                                  }
                                  className={cn(
                                    "h-8 w-full min-w-[7rem] rounded-md border bg-card px-2 text-xs outline-none focus:ring-2 focus:ring-ring/30",
                                    empty
                                      ? "border-amber-300 bg-amber-50/40 dark:border-amber-500/30 dark:bg-amber-400/5"
                                      : "border-input",
                                  )}
                                />
                              </td>
                            );
                          })}
                          <td className="px-2 py-1 text-right align-middle">
                            <button
                              type="button"
                              aria-label="Remove row"
                              title="Remove this row"
                              onClick={() => removeImportRow(index)}
                              className="inline-grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {message && <p className="text-sm text-destructive">{message}</p>}
              <div className="flex justify-between">
                <Button variant="ghost" onClick={resetImport}>
                  Choose another file
                </Button>
                <Button onClick={approveImport} disabled={busy || selectedCount === 0}>
                  {busy ? "Importing…" : `Approve ${selectedCount} selected`}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function CandidatesPage() {
  return (
    <Suspense>
      <CandidatesPageContent />
    </Suspense>
  );
}
