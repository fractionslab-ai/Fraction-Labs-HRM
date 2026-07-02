"use client";

import {
  Activity as ActivityIcon,
  FileCheck2,
  KeyRound,
  Loader2,
  Mail,
  Trash2,
  Upload,
  UserCog,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useApiData } from "@/hooks/use-api-data";
import type { Activity } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

const filters = [
  { label: "All", value: "all" },
  { label: "Candidates", value: "candidate" },
  { label: "Documents", value: "document" },
  { label: "Emails", value: "email" },
  { label: "Credentials", value: "credential" },
  { label: "Imports", value: "import" },
  { label: "Settings", value: "settings" },
  { label: "Users", value: "user" },
];

const iconByEntity: Record<string, typeof ActivityIcon> = {
  candidate: Users,
  batch: ActivityIcon,
  document: FileCheck2,
  email: Mail,
  credential: KeyRound,
  import: Upload,
  user: UserCog,
  settings: UserCog,
};

function actionIcon(activity: Activity) {
  if (activity.action.includes("deleted")) return Trash2;
  return iconByEntity[activity.entity_type] || ActivityIcon;
}

export default function HistoryPage() {
  const { data, loading, connected } = useApiData<Activity[]>("/activities?limit=300", []);
  const [entity, setEntity] = useState("all");
  const [search, setSearch] = useState("");

  const visible = useMemo(() => {
    return data.filter((item) => {
      const matchesEntity = entity === "all" || item.entity_type === entity;
      const matchesSearch =
        !search ||
        `${item.description} ${item.user_name} ${item.action}`
          .toLowerCase()
          .includes(search.toLowerCase());
      return matchesEntity && matchesSearch;
    });
  }, [data, entity, search]);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow="Audit trail"
        title="History"
        description="Every action across the workspace — imports, edits, documents, emails, and logins."
        connected={connected}
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {filters.map((item) => (
            <button
              key={item.value}
              onClick={() => setEntity(item.value)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                entity === item.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:bg-muted",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <Input
          placeholder="Search activity…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="sm:max-w-xs"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="grid place-items-center py-16">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : visible.length === 0 ? (
            <div className="grid place-items-center gap-2 py-16 text-center">
              <ActivityIcon className="size-8 text-muted-foreground/50" />
              <p className="text-sm font-medium">No activity found</p>
              <p className="text-xs text-muted-foreground">
                Actions will appear here as your team works.
              </p>
            </div>
          ) : (
            <ol className="divide-y">
              {visible.map((activity) => {
                const Icon = actionIcon(activity);
                return (
                  <li key={activity.id} className="flex gap-4 p-4 hover:bg-muted/40">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                      <Icon className="size-[18px]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium leading-5">{activity.description}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide">
                          {activity.action}
                        </span>
                        <span>·</span>
                        <span>{activity.user_name}</span>
                        <span>·</span>
                        <span>{timeAgo(activity.timestamp)}</span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
