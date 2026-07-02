import { Circle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { CandidateStatus, EmailStatus } from "@/lib/types";

const styles: Record<
  CandidateStatus | EmailStatus,
  "secondary" | "success" | "warning" | "danger" | "info"
> = {
  pending: "warning",
  active: "success",
  completed: "info",
  offboarded: "secondary",
  draft: "secondary",
  scheduled: "warning",
  sent: "info",
  delivered: "success",
  opened: "success",
  failed: "danger",
};

export function StatusBadge({ status }: { status: CandidateStatus | EmailStatus }) {
  return (
    <Badge variant={styles[status]} className="gap-1.5 capitalize">
      <Circle className="size-1.5 fill-current" />
      {status}
    </Badge>
  );
}

