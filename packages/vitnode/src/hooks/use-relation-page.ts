"use client";

import type { ResourceContract } from "@vitnode/api/lib/resource-contract";

import { useState } from "react";

import { useJsonResource } from "./use-json-resource";

export interface Page<Row, Meta> {
  meta?: Meta;
  rows: Row[];
  next?: string | null;
}

/** Preserve plugin filters and keep a cursor local to its endpoint. */
export function useCursor(url: string) {
  const [position, setPosition] = useState<{ base: string; cursor: string }>();
  const cursor = position?.base === url ? position.cursor : undefined;
  const separator = url.includes("?") ? "&" : "?";

  return {
    url: cursor
      ? `${url}${separator}cursor=${encodeURIComponent(cursor)}`
      : url,
    advance: (next?: string | null) => {
      if (next) setPosition({ base: url, cursor: next });
    },
    reset: () => setPosition(undefined),
  };
}

/** A page of server-authorized rows. The caller owns all rendering and actions. */
export function useRelationPage<
  Row = Record<string, unknown>,
  Input = Record<string, unknown>,
  Meta = unknown,
>(url: string, contract?: ResourceContract<Input, Page<Row, Meta>, unknown>) {
  const cursor = useCursor(url);
  const resource = useJsonResource<Page<Row, Meta>, Input>(
    cursor.url,
    contract,
  );
  const next = resource.data?.next ?? null;

  return {
    ...resource,
    rows: resource.data?.rows,
    meta: resource.data?.meta,
    next,
    advance: () => cursor.advance(next),
    reset: cursor.reset,
  };
}
