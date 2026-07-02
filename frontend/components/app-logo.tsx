import { Blocks } from "lucide-react";

import { cn } from "@/lib/utils";

export function AppLogo({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-500/20">
        <Blocks className="size-5" strokeWidth={2.4} />
      </div>
      {!compact && (
        <div>
          <div className="font-[family-name:var(--font-manrope)] text-base font-extrabold tracking-tight">
            Fraction HR
          </div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
            People operations
          </div>
        </div>
      )}
    </div>
  );
}

