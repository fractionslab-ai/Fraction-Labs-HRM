"use client";

import { Crop, Eye, ImageUp, Loader2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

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
import { Textarea } from "@/components/ui/textarea";
import { LogoCropper } from "@/components/logo-cropper";
import { api, fetchBlob } from "@/lib/api";
import type { Branding, LetterheadStyle } from "@/lib/types";
import { cn } from "@/lib/utils";

const fontOptions = [
  { value: "Helvetica", label: "Sans (Helvetica)" },
  { value: "Times-Roman", label: "Serif (Times)" },
  { value: "Courier", label: "Mono (Courier)" },
];

const styleOptions: { value: LetterheadStyle; label: string; hint: string }[] = [
  { value: "modern", label: "Modern", hint: "Logo left · name & tagline · contact right · accent rule" },
  { value: "classic", label: "Classic", hint: "Centered logo, company name & address — formal" },
  { value: "minimal", label: "Minimal", hint: "Small name, thin rule, lots of whitespace" },
];

interface FormState {
  company_name: string;
  tagline: string;
  address: string;
  email: string;
  phone: string;
  website: string;
  letterhead_style: LetterheadStyle;
  accent_color: string;
  logo_scale: number;
  body_font: string;
}

const emptyForm: FormState = {
  company_name: "Fraction Labs",
  tagline: "People Operations",
  address: "",
  email: "",
  phone: "",
  website: "",
  letterhead_style: "modern",
  accent_color: "#1d4ed8",
  logo_scale: 16,
  body_font: "Helvetica",
};

export function LetterheadDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [hasLogo, setHasLogo] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);

  const loadLogo = useCallback(async () => {
    try {
      const blob = await fetchBlob("/settings/branding/logo");
      setLogoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
    } catch {
      setLogoUrl(null);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const data = await api<Branding | null>("/settings/branding");
      if (data) {
        setForm({
          company_name: data.company_name ?? "",
          tagline: data.tagline ?? "",
          address: data.address ?? "",
          email: data.email ?? "",
          phone: data.phone ?? "",
          website: data.website ?? "",
          letterhead_style: data.letterhead_style ?? "modern",
          accent_color: data.accent_color ?? "#1d4ed8",
          logo_scale: data.logo_scale ?? 16,
          body_font: data.body_font ?? "Helvetica",
        });
        setHasLogo(data.has_logo);
        if (data.has_logo) void loadLogo();
      }
    } catch {
      setError("Could not load branding settings.");
    } finally {
      setLoading(false);
    }
  }, [loadLogo]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function save(): Promise<boolean> {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await api<Branding>("/settings/branding", {
        method: "PUT",
        body: JSON.stringify(form),
      });
      setMessage("Branding saved.");
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save branding.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  function onLogoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    // Open the cropper with the chosen file before uploading.
    setCropSrc((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  }

  async function editExistingLogo() {
    setError(null);
    try {
      const blob = await fetchBlob("/settings/branding/logo");
      setCropSrc((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
    } catch {
      setError("Could not load the logo to edit.");
    }
  }

  async function uploadCropped(blob: Blob) {
    const data = new FormData();
    data.append("file", new File([blob], "logo.png", { type: "image/png" }));
    try {
      await api<Branding>("/settings/branding/logo", { method: "POST", body: data });
      setHasLogo(true);
      await loadLogo();
      setMessage("Logo updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload logo.");
    } finally {
      if (cropSrc) URL.revokeObjectURL(cropSrc);
      setCropSrc(null);
    }
  }

  async function removeLogo() {
    try {
      await api<Branding>("/settings/branding/logo", { method: "DELETE" });
      setHasLogo(false);
      if (logoUrl) URL.revokeObjectURL(logoUrl);
      setLogoUrl(null);
    } catch {
      setError("Could not remove logo.");
    }
  }

  async function preview() {
    setPreviewing(true);
    setError(null);
    // Save first so the preview reflects the current form.
    if (!(await save())) {
      setPreviewing(false);
      return;
    }
    try {
      const blob = await fetchBlob("/settings/branding/preview");
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
    } catch {
      setError("Could not generate preview.");
    } finally {
      setPreviewing(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Company letterhead</DialogTitle>
          <DialogDescription>
            Upload your logo, choose a letterhead format, and set company details. These appear on
            every generated document.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="grid place-items-center py-12">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-5">
            {/* Logo */}
            <div className="space-y-2">
              <Label>Company logo</Label>
              <div className="flex items-center gap-4">
                <div className="grid h-20 w-32 place-items-center overflow-hidden rounded-xl border bg-muted/40">
                  {hasLogo && logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoUrl} alt="Logo" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span className="text-xs text-muted-foreground">No logo</span>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/gif,image/webp"
                      className="hidden"
                      onChange={onLogoChange}
                    />
                    <span className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border bg-card px-3 text-sm font-semibold hover:bg-muted">
                      <ImageUp className="size-4" /> {hasLogo ? "Replace logo" : "Upload logo"}
                    </span>
                  </label>
                  <div className="flex items-center gap-1">
                    {hasLogo && (
                      <Button variant="ghost" size="sm" onClick={editExistingLogo}>
                        <Crop className="size-3.5" /> Crop
                      </Button>
                    )}
                    {hasLogo && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={removeLogo}
                        className="text-destructive"
                      >
                        <Trash2 className="size-3.5" /> Remove
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">PNG, JPG, GIF or WEBP · up to 5 MB.</p>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <Label htmlFor="logo-scale">Logo size on letterhead</Label>
                  <span className="text-xs font-medium text-muted-foreground">
                    {form.logo_scale} mm
                  </span>
                </div>
                <input
                  id="logo-scale"
                  type="range"
                  min={8}
                  max={48}
                  step={1}
                  value={form.logo_scale}
                  onChange={(e) => update("logo_scale", Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>

            {/* Letterhead style */}
            <div className="space-y-2">
              <Label>Letterhead format</Label>
              <div className="grid gap-2 sm:grid-cols-3">
                {styleOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => update("letterhead_style", option.value)}
                    className={cn(
                      "rounded-xl border p-3 text-left transition-colors",
                      form.letterhead_style === option.value
                        ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                        : "bg-card hover:bg-muted",
                    )}
                  >
                    <p className="text-sm font-bold">{option.label}</p>
                    <p className="mt-1 text-[11px] leading-4 text-muted-foreground">{option.hint}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Company details */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="b-name">Company name</Label>
                <Input
                  id="b-name"
                  value={form.company_name}
                  onChange={(e) => update("company_name", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="b-tagline">Tagline</Label>
                <Input
                  id="b-tagline"
                  value={form.tagline}
                  onChange={(e) => update("tagline", e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="b-address">Address</Label>
              <Textarea
                id="b-address"
                rows={2}
                value={form.address}
                onChange={(e) => update("address", e.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="b-email">Email</Label>
                <Input id="b-email" value={form.email} onChange={(e) => update("email", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="b-phone">Phone</Label>
                <Input id="b-phone" value={form.phone} onChange={(e) => update("phone", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="b-website">Website</Label>
                <Input
                  id="b-website"
                  value={form.website}
                  onChange={(e) => update("website", e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="b-color">Accent color</Label>
              <div className="flex items-center gap-3">
                <input
                  id="b-color"
                  type="color"
                  value={form.accent_color}
                  onChange={(e) => update("accent_color", e.target.value)}
                  className="h-9 w-14 cursor-pointer rounded-lg border bg-card"
                />
                <span className="font-mono text-xs text-muted-foreground">{form.accent_color}</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="b-font">Document body font</Label>
              <select
                id="b-font"
                value={form.body_font}
                onChange={(e) => update("body_font", e.target.value)}
                className="h-10 w-full rounded-xl border bg-card px-3 text-sm"
              >
                {fontOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Applied to the body text of generated documents.
              </p>
            </div>

            {error && (
              <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
            {message && (
              <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-600 dark:text-emerald-400">
                {message}
              </p>
            )}

            {previewUrl && (
              <div className="space-y-2">
                <Label>Preview</Label>
                <iframe
                  title="Letterhead preview"
                  src={previewUrl}
                  className="h-[55vh] w-full rounded-xl border"
                />
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
              <Button variant="outline" onClick={preview} disabled={previewing || saving}>
                {previewing ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}
                Preview letterhead
              </Button>
              <Button onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save branding"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>

      {cropSrc && (
        <LogoCropper
          src={cropSrc}
          open={!!cropSrc}
          onCancel={() => {
            if (cropSrc) URL.revokeObjectURL(cropSrc);
            setCropSrc(null);
          }}
          onApply={uploadCropped}
        />
      )}
    </Dialog>
  );
}
