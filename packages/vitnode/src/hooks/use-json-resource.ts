"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Snapshot<T> {
  data?: T;
  failed: boolean;
  url: string;
}

/** Read private JSON and refresh it after a successful mutation. No shared cache. */
export function useJsonResource<Data, Input>(url: string) {
  const [snapshot, setSnapshot] = useState<Snapshot<Data>>();
  const active = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const load = useCallback(async (signal: AbortSignal) => {
    const current = ++sequence.current;
    try {
      const response = await fetch(url, { cache: "no-store", signal });
      if (!response.ok) throw new Error("Read failed");
      const data = (await response.json()) as Data;
      if (!signal.aborted && current === sequence.current) setSnapshot({ data, failed: false, url });

      return !signal.aborted;
    } catch {
      if (!signal.aborted && current === sequence.current) setSnapshot({ failed: true, url });

      return false;
    }
  }, [url]);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    void load(controller.signal);

    return () => {
      controller.abort();
      active.current = null;
    };
  }, [load]);

  const write = useCallback(async (input: Input) => {
    const controller = active.current;
    if (!controller) return false;
    try {
      const response = await fetch(url, {
        body: JSON.stringify(input),
        headers: { "Content-Type": "application/json" },
        method: "POST",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Write failed");
    } catch {
      if (!controller.signal.aborted) {
        setSnapshot(previous => ({ data: previous?.url === url ? previous.data : undefined, failed: true, url }));
      }

      return false;
    }

    return load(controller.signal);
  }, [load, url]);

  return {
    data: snapshot?.url === url ? snapshot.data : undefined,
    failed: snapshot?.url === url && snapshot.failed,
    write,
  };
}
