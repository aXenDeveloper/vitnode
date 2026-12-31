import React from "react";

import type { TranslationRow } from "../content-mutation";
import type { ContentFormProps } from "./content-form";

import { missingContentCollections } from "../form/diff";
import { useContentFormTransport } from "../form/transport";

/**
 * The record and its languages, with what the list left out read from the
 * server before the form opens.
 */
export const useContentFormRows = ({
  data,
  spec,
  translations,
}: Pick<ContentFormProps, "data" | "spec" | "translations">) => {
  const transport = useContentFormTransport();
  const localized = spec.defaultLocale !== null;
  const [loaded, setLoaded] = React.useState<null | readonly TranslationRow[]>(
    translations ?? (localized && data ? null : []),
  );
  const [attempt, setAttempt] = React.useState(0);
  const [failedAttempt, setFailedAttempt] = React.useState<null | number>(null);
  const [reloaded, setReloaded] = React.useState<null | {
    for: NonNullable<ContentFormProps["data"]>;
    row: NonNullable<ContentFormProps["data"]>;
  }>(null);
  const incomplete =
    data !== undefined && missingContentCollections(spec, data).length > 0;
  // A refetched row is read in the background: the form stays mounted on the
  // previous one, with what was typed into it.
  const row: ContentFormProps["data"] = !incomplete
    ? data
    : reloaded?.for.id === data.id
      ? reloaded.row
      : undefined;

  const contentTypeId = spec.contentTypeId;
  const itemId = data?.id;
  const pendingRow = data !== undefined && row === undefined;

  React.useEffect(() => {
    if (loaded !== null || itemId === undefined) return;

    let active = true;

    void transport.listTranslations(contentTypeId, itemId).then(list => {
      if (!active) return;
      if (list.error === undefined) setLoaded(list.edges);
      else setFailedAttempt(attempt);
    });

    return () => {
      active = false;
    };
  }, [attempt, contentTypeId, itemId, loaded, transport]);

  React.useEffect(() => {
    if (!incomplete || data === undefined || reloaded?.for === data) return;

    let active = true;

    void transport.reloadRow(contentTypeId, data.id).then(({ row: fresh }) => {
      if (!active) return;
      if (fresh) setReloaded({ for: data, row: { ...data, ...fresh } });
      else if (pendingRow) setFailedAttempt(attempt);
    });

    return () => {
      active = false;
    };
  }, [
    attempt,
    contentTypeId,
    data,
    incomplete,
    pendingRow,
    reloaded,
    transport,
  ]);

  const ready =
    loaded === null || pendingRow ? null : { row, translations: loaded };

  return {
    hasFailed: ready === null && failedAttempt !== null,
    isRetrying: attempt !== failedAttempt,
    /** `null` until the languages and the record are both read. */
    loaded: ready,
    retry: () => {
      setAttempt(attempt + 1);
    },
  };
};
