"use client";

import { Loader2, RefreshCw, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

import { checkHealth } from "@/lib/api";

const RELOAD_GUARD_KEY = "fraction_hrm_last_reload";
// Never auto-reload more than once per this window — prevents reload loops.
const RELOAD_THROTTLE_MS = 20000;

/**
 * Global connection watcher. When an API call reports the backend is
 * unreachable, this shows a banner and polls /health until the server is back,
 * then refreshes once (throttled) — instead of a dead "failed to fetch".
 */
export function ConnectionStatus() {
  const [status, setStatus] = useState<"online" | "offline" | "recovered">("online");

  useEffect(() => {
    const goOffline = () => setStatus((s) => (s === "online" ? "offline" : s));
    const goOnline = () => setStatus((s) => (s === "offline" ? "online" : s));
    window.addEventListener("api:offline", goOffline);
    window.addEventListener("api:online", goOnline);
    return () => {
      window.removeEventListener("api:offline", goOffline);
      window.removeEventListener("api:online", goOnline);
    };
  }, []);

  useEffect(() => {
    if (status !== "offline") return;
    let cancelled = false;
    const interval = setInterval(async () => {
      if (!(await checkHealth()) || cancelled) return;
      clearInterval(interval);
      // Backend is back. Auto-reload at most once per throttle window so a
      // flapping connection can never cause a reload loop.
      const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
      if (Date.now() - last > RELOAD_THROTTLE_MS) {
        sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
        window.location.reload();
      } else {
        setStatus("recovered");
      }
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [status]);

  if (status === "online") return null;

  const recovered = status === "recovered";

  return (
    <div
      className={`fixed inset-x-0 top-0 z-[100] flex items-center justify-center gap-2 px-4 py-2 text-center text-sm font-medium shadow-md ${
        recovered ? "bg-emerald-500 text-emerald-950" : "bg-amber-500 text-amber-950"
      }`}
    >
      {recovered ? (
        <>
          <span>Back online.</span>
          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-950/15 px-2 py-0.5 font-semibold hover:bg-emerald-950/25"
          >
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        </>
      ) : (
        <>
          <WifiOff className="size-4 shrink-0" />
          <span>Reconnecting to the server…</span>
          <Loader2 className="size-4 shrink-0 animate-spin" />
        </>
      )}
    </div>
  );
}
