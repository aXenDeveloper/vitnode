"use client";

import type { ComponentProps } from "react";

import { useCallback, useEffect, useRef, useState } from "react";

interface Snapshot<T> {
  data?: T;
  failed: boolean;
  url: string;
}

async function readJson<Data>(url: string, signal: AbortSignal) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Read failed");

  return (await response.json()) as Data;
}

/** Read private JSON and refresh it after a successful mutation. No shared cache. */
export function useJsonResource<Data, Input>(url: string) {
  const [snapshot, setSnapshot] = useState<Snapshot<Data>>();
  const active = useRef<AbortController | null>(null);
  const sequence = useRef(0);

  const load = useCallback(
    async (signal: AbortSignal) => {
      const current = ++sequence.current;

      return readJson<Data>(url, signal).then(
        data => {
          if (signal.aborted || current !== sequence.current) return false;
          setSnapshot({ data, failed: false, url });

          return true;
        },
        () => {
          if (!signal.aborted && current === sequence.current)
            setSnapshot({ failed: true, url });

          return false;
        },
      );
    },
    [url],
  );

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    void load(controller.signal);

    return () => {
      controller.abort();
      active.current = null;
    };
  }, [load]);

  const write = useCallback(
    async (input: Input) => {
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
          // An earlier GET must not clear a newer submission error.
          sequence.current++;
          setSnapshot(previous => ({
            data: previous?.url === url ? previous.data : undefined,
            failed: true,
            url,
          }));
        }

        return false;
      }

      return load(controller.signal);
    },
    [load, url],
  );

  type OnSubmit = NonNullable<ComponentProps<"form">["onSubmit"]>;

  function submit(map: (fields: FormData) => Input): OnSubmit {
    return event => {
      event.preventDefault();
      const form = event.currentTarget;
      const fields = new FormData(form);

      void write(map(fields)).then(ok => {
        if (ok) form.reset();
      });
    };
  }

  return {
    data: snapshot?.url === url ? snapshot.data : undefined,
    failed: snapshot?.url === url && snapshot.failed,
    submit,
    write,
  };
}
