"use client";
import { useCallback, useEffect, useState } from "react";

// Tiny stale-while-revalidate cache. The first visit to a screen still shows a
// loading state; every visit after that in the same session paints the last
// data instantly and refreshes in the background — kills the "Loading…" flash
// on back-and-forth navigation.
const mem = new Map<string, unknown>();

export function primeCache(key: string, value: unknown) {
  mem.set(key, value);
}

export function peekCache<T>(key: string): T | undefined {
  return mem.get(key) as T | undefined;
}

// Requests started ahead of time (prefetchCache). A screen that mounts while
// one is still running waits for it instead of starting a second request.
const inflight = new Map<string, Promise<void>>();

// Warm a screen's data before the user opens it (e.g. Explore's channels
// while they're still on the Feed tab). Skips keys already cached or loading.
export function prefetchCache(key: string, url: string) {
  if (mem.has(key) || inflight.has(key)) return;
  const p = fetch(url)
    .then((r) => (r.ok ? r.json() : undefined))
    .then((json) => { if (json !== undefined) mem.set(key, json); })
    .catch(() => {})
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
}

export function useCachedFetch<T>(key: string, url: string | null) {
  const [data, setData] = useState<T | undefined>(() => mem.get(key) as T | undefined);
  const [loading, setLoading] = useState(() => !mem.has(key) && !!url);

  const refetch = useCallback(async () => {
    if (!url) {
      setLoading(false);
      return;
    }
    const pending = inflight.get(key);
    if (pending) {
      await pending;
      if (mem.has(key)) {
        setData(mem.get(key) as T);
        setLoading(false);
        return;
      }
    }
    try {
      const res = await fetch(url);
      if (res.ok) {
        const json = (await res.json()) as T;
        mem.set(key, json);
        setData(json);
      }
    } catch {
      /* keep showing stale data */
    } finally {
      setLoading(false);
    }
  }, [key, url]);

  // When the key changes (e.g. a period filter), swap to that key's cached
  // value immediately and only show loading if it has none.
  useEffect(() => {
    setData(mem.get(key) as T | undefined);
    setLoading(!mem.has(key) && !!url);
  }, [key, url]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  // Update local state + the cache together (optimistic UI on top of the cache).
  const mutate = useCallback(
    (next: T | ((prev: T | undefined) => T)) => {
      setData((prev) => {
        const value = typeof next === "function" ? (next as (p: T | undefined) => T)(prev) : next;
        mem.set(key, value);
        return value;
      });
    },
    [key]
  );

  return { data, loading, refetch, mutate };
}
