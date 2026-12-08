import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { OPERATIONAL_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

/** A failed legal read, with the HTTP status for `404` handling. */
export class LegalRequestError extends Error {
  constructor(status: number, what: string) {
    super(`Could not load ${what} (${String(status)}).`);
    this.status = status;
  }

  readonly status: number;
}

/** Query keys of public legal reads, under one root so a publication refreshes them all. */
export const LEGAL_QUERY_ROOT = ["vitnode", "legal"] as const;

/**
 * The current text of a document and its upcoming version. Short-lived on
 * purpose: activation is time-based, and the API never lets caches keep it
 * past the activation moment either.
 */
export const legalCurrentQueryOptions = (
  kind: LegalDocumentKind,
  locale: string,
) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { kind }, query: { locale } },
        method: "get",
        module: "legal",
        path: "/{kind}",
      });
      if (!response.ok)
        throw new LegalRequestError(response.status, `the ${kind} document`);

      return await response.json();
    },
    queryKey: [...LEGAL_QUERY_ROOT, kind, "current", locale],
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });

/** Every announced version of a document. */
export const legalHistoryQueryOptions = (
  kind: LegalDocumentKind,
  locale: string,
) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { kind }, query: { locale } },
        method: "get",
        module: "legal",
        path: "/{kind}/versions",
      });
      if (!response.ok)
        throw new LegalRequestError(response.status, `the ${kind} history`);

      return await response.json();
    },
    queryKey: [...LEGAL_QUERY_ROOT, kind, "history", locale],
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });

/** One version by its permanent number. */
export const legalVersionQueryOptions = (
  kind: LegalDocumentKind,
  version: number,
  locale: string,
) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { kind, version }, query: { locale } },
        method: "get",
        module: "legal",
        path: "/{kind}/versions/{version}",
      });
      if (!response.ok) {
        throw new LegalRequestError(
          response.status,
          `${kind} version ${String(version)}`,
        );
      }

      return await response.json();
    },
    queryKey: [...LEGAL_QUERY_ROOT, kind, "version", version, locale],
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });

/** A version and an earlier one in one language, for the comparison page. */
export const legalChangesQueryOptions = (
  kind: LegalDocumentKind,
  version: number,
  from: number | undefined,
  locale: string,
) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: {
          params: { kind, version },
          query: { from, locale },
        },
        method: "get",
        module: "legal",
        path: "/{kind}/versions/{version}/changes",
      });
      if (!response.ok) {
        throw new LegalRequestError(
          response.status,
          `${kind} version ${String(version)} changes`,
        );
      }

      return await response.json();
    },
    queryKey: [
      ...LEGAL_QUERY_ROOT,
      kind,
      "changes",
      version,
      from ?? null,
      locale,
    ],
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });

/** Member-only, private: what the acceptance screen shows. */
export const termsAcceptanceQueryOptions = (locale: string) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query: { locale } },
        method: "get",
        module: "legal",
        path: "/terms/acceptance",
      });
      if (!response.ok)
        throw new LegalRequestError(response.status, "the Terms acceptance");

      return await response.json();
    },
    queryKey: [...LEGAL_QUERY_ROOT, "member", "acceptance", locale],
    retry: false,
    staleTime: 0,
  });

/** Member-only, private: accepted versions and dismissed notices. */
export const myLegalRecordsQueryOptions = (locale: string) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query: { locale } },
        method: "get",
        module: "legal",
        path: "/me",
      });
      if (!response.ok)
        throw new LegalRequestError(response.status, "your legal records");

      return await response.json();
    },
    queryKey: [...LEGAL_QUERY_ROOT, "member", "records", locale],
    retry: false,
    staleTime: 0,
  });

/** Outcome of an acceptance submission. */
export type AcceptTermsResult =
  | { effectiveVersion: null | number; status: "superseded" }
  | { httpStatus: number; status: "error" }
  | { status: "accepted" };

/** Accepts the exact Terms version and language the member was shown. */
export const acceptTerms = async ({
  languageCode,
  version,
}: {
  languageCode: string;
  version: number;
}): Promise<AcceptTermsResult> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { body: { accepted: true, languageCode, version } },
    method: "post",
    module: "legal",
    options: { credentials: "include" },
    path: "/terms/accept",
  });
  if (response.ok) return { status: "accepted" };
  if (response.status === 409) {
    const body = (await response.json().catch(() => null)) as null | {
      effectiveVersion?: null | number;
    };

    return {
      effectiveVersion: body?.effectiveVersion ?? null,
      status: "superseded",
    };
  }

  return { httpStatus: response.status, status: "error" };
};

/** Dismisses one Privacy Policy version's notice. Never an acceptance. */
export const dismissPrivacyNotice = async (
  version: number,
): Promise<boolean> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { body: { version } },
    method: "post",
    module: "legal",
    options: { credentials: "include" },
    path: "/privacy/dismiss",
  });

  return response.ok;
};
