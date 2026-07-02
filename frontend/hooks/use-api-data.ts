"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";

export function useApiData<T>(path: string, fallback: T) {
  const [data, setData] = useState<T>(fallback);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api<T>(path);
      setData(result);
      setConnected(true);
    } catch {
      setData(fallback);
      setConnected(false);
    } finally {
      setLoading(false);
    }
  }, [fallback, path]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { data, setData, loading, connected, refresh };
}
