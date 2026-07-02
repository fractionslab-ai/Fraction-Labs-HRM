"use client";

import { Loader2, Mail, Save, SendHorizonal, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { SmtpSettings } from "@/lib/types";

const providerPresets: Record<string, { host: string; port: number }> = {
  gmail: { host: "smtp.gmail.com", port: 587 },
  outlook: { host: "smtp-mail.outlook.com", port: 587 },
  zoho: { host: "smtp.zoho.com", port: 587 },
};

interface FormState {
  provider: string;
  host: string;
  port: number;
  username: string;
  password: string;
  from_email: string;
  from_name: string;
  use_tls: boolean;
  is_active: boolean;
}

const emptyForm: FormState = {
  provider: "gmail",
  host: "smtp.gmail.com",
  port: 587,
  username: "",
  password: "",
  from_email: "",
  from_name: "Fraction Labs HR",
  use_tls: true,
  is_active: true,
};

export default function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [form, setForm] = useState<FormState>(emptyForm);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<SmtpSettings | null>("/settings/smtp");
      if (data) {
        setForm({ ...emptyForm, ...data, password: "" });
        setConfigured(true);
      }
    } catch {
      /* non-admins / errors fall through to the empty form */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void load();
    else setLoading(false);
  }, [isAdmin, load]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function chooseProvider(provider: string) {
    const preset = providerPresets[provider];
    setForm((prev) => ({
      ...prev,
      provider,
      ...(preset ? { host: preset.host, port: preset.port } : {}),
    }));
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { ...form };
      if (configured && !form.password) delete payload.password;
      const saved = await api<SmtpSettings>("/settings/smtp", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setForm({ ...emptyForm, ...saved, password: "" });
      setConfigured(true);
      setMessage("SMTP settings saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setError(null);
    setMessage(null);
    if (!testTo) {
      setError("Enter an email address to send the test to");
      return;
    }
    setTesting(true);
    try {
      const result = await api<{ message: string }>("/settings/smtp/test", {
        method: "POST",
        body: JSON.stringify({ to: testTo }),
      });
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test failed");
    } finally {
      setTesting(false);
    }
  }

  if (loading) {
    return (
      <div className="grid place-items-center py-20">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader eyebrow="Configuration" title="Settings" description="Workspace configuration." />
        <Card>
          <CardContent className="flex items-center gap-3 py-10">
            <ShieldAlert className="size-6 text-amber-500" />
            <div>
              <p className="text-sm font-semibold">Administrator access required</p>
              <p className="text-sm text-muted-foreground">
                Only administrators can manage workspace settings.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Configure outbound email using a free SMTP provider (Gmail, Outlook, or Zoho)."
        actions={
          <Badge variant={configured ? "success" : "secondary"}>
            {configured ? "SMTP configured" : "Not configured"}
          </Badge>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="size-4" /> SMTP / Email
          </CardTitle>
          <CardDescription>
            For Gmail and Zoho, use an app password (not your account password).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-5">
            <div className="space-y-2">
              <Label>Provider</Label>
              <div className="flex flex-wrap gap-2">
                {["gmail", "outlook", "zoho", "custom"].map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => chooseProvider(option)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                      form.provider === option
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
              <div className="space-y-2">
                <Label htmlFor="host">SMTP host</Label>
                <Input
                  id="host"
                  required
                  value={form.host}
                  onChange={(event) => update("host", event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="port">Port</Label>
                <Input
                  id="port"
                  type="number"
                  required
                  value={form.port}
                  onChange={(event) => update("port", Number(event.target.value))}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                required
                value={form.username}
                onChange={(event) => update("username", event.target.value)}
                placeholder="you@gmail.com"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">
                {configured ? "Password / app password (leave blank to keep)" : "Password / app password"}
              </Label>
              <Input
                id="password"
                type="password"
                required={!configured}
                value={form.password}
                onChange={(event) => update("password", event.target.value)}
                placeholder={configured ? "••••••••" : ""}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="from_email">From email</Label>
                <Input
                  id="from_email"
                  type="email"
                  required
                  value={form.from_email}
                  onChange={(event) => update("from_email", event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="from_name">From name</Label>
                <Input
                  id="from_name"
                  value={form.from_name}
                  onChange={(event) => update("from_name", event.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 rounded border-input"
                  checked={form.use_tls}
                  onChange={(event) => update("use_tls", event.target.checked)}
                />
                Use TLS / STARTTLS
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 rounded border-input"
                  checked={form.is_active}
                  onChange={(event) => update("is_active", event.target.checked)}
                />
                Active (use for sending)
              </label>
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

            <div className="flex items-center gap-2 border-t pt-4">
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}
                Save settings
              </Button>
            </div>
          </form>

          <div className="mt-6 rounded-xl border bg-muted/30 p-4">
            <p className="text-sm font-semibold">Send a test email</p>
            <p className="mb-3 text-xs text-muted-foreground">
              Saves are required first. Sends a test message using the active configuration.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                type="email"
                placeholder="recipient@example.com"
                value={testTo}
                onChange={(event) => setTestTo(event.target.value)}
              />
              <Button type="button" variant="outline" onClick={handleTest} disabled={testing}>
                {testing ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <SendHorizonal className="mr-2 size-4" />
                )}
                Send test
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
