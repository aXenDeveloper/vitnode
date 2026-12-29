import type { AutoTranslateResponse } from "@vitnode/api/content/auto-translate";

import {
  autoTranslateFingerprint,
  autoTranslateSource,
  classifyTranslatableText,
} from "@vitnode/api/content/auto-translate";
import React from "react";

import type { AutoTranslateItemRequest } from "./query";

import { useAutoTranslateContext } from "./scope";
import { autoTranslateItemKey } from "./store";

const NO_EXCERPTS: Record<string, number> = {};
const subscribeToNothing = () => () => undefined;
const zero = () => 0;

/** One record's fields as the page should render them, and what the reader can do. */
export interface AutoTranslation<TFields extends Record<string, unknown>> {
  /** Whether translations are automatic for this reader (not a manual click). */
  automatic: boolean;
  /** A saved translation exists but the reader chose the original. */
  canShowTranslation: boolean;
  /** A Translate action makes sense: the site allows it and the text qualifies. */
  canTranslate: boolean;
  /** A lookup timed out or the model could not produce a usable answer. */
  failed?: boolean;
  isPending: boolean;
  /** At least one field shows a translation. */
  isTranslated: boolean;
  showOriginal: () => void;
  showTranslation: () => void;
  /** Language of the original, when known. */
  sourceLocale: null | string;
  translate: () => Promise<AutoTranslateResponse | null>;
  /** Each field: the translation when one is shown, otherwise the original. */
  values: TFields;
}

const HARD_STOPS = new Set([
  "acknowledgment",
  "locale",
  "no_text",
  "not_found",
  "unsupported_language",
]);

interface FieldFingerprints {
  entries: { fingerprint: string; name: string; value: unknown }[];
  recordLocale: null | string;
}

const fingerprintFields = (
  fields: Record<string, unknown>,
  recordLocale: null | string,
  previous?: FieldFingerprints,
): FieldFingerprints => ({
  entries: Object.entries(fields).map(([name, value]) => {
    const reusable =
      previous?.recordLocale === recordLocale
        ? previous.entries.find(entry => entry.name === name)
        : undefined;
    if (reusable && reusable.value === value) return reusable;

    return {
      fingerprint: autoTranslateFingerprint({
        field: name,
        sourceLocale: recordLocale,
        value,
      }),
      name,
      value,
    };
  }),
  recordLocale,
});

const isFingerprintCurrent = (
  current: FieldFingerprints,
  fields: Record<string, unknown>,
  recordLocale: null | string,
): boolean => {
  const names = Object.keys(fields);

  return (
    current.recordLocale === recordLocale &&
    current.entries.length === names.length &&
    current.entries.every(
      (entry, index) =>
        entry.name === names[index] && entry.value === fields[entry.name],
    )
  );
};

/**
 * Shows a record's fields in the reader's language inside an
 * `AutoTranslateScope`. Fingerprints are computed from the values the page
 * renders, so a translation is only shown for the exact text on screen; after
 * an edit or a live refresh the original returns until the new version is
 * translated. Outside a scope it returns the values unchanged.
 *
 * @example
 * ```tsx
 * import { useAutoTranslation } from "@vitnode/core/tanstack/auto-translate";
 *
 * const { elementRef, ...translation } = useAutoTranslation({
 *   contentTypeId: "forum.topic",
 *   id: topic.id,
 *   fields: { body: topic.body },
 * });
 *
 * <article ref={elementRef}>
 *   <RichTextContent content={translation.values.body} />
 * </article>;
 * ```
 */
export const useAutoTranslation = <TFields extends Record<string, unknown>>({
  contentTypeId,
  excerpts = NO_EXCERPTS,
  fields,
  id,
  readOnly = false,
  recordLocale = null,
}: {
  contentTypeId: string;
  /**
   * Rich-text fields shown as a plain-text excerpt, by name, with the length
   * the excerpt was cut to. `fields` then holds the excerpt, and so does the
   * translation. Declare the object outside the component.
   */
  excerpts?: Record<string, number>;
  /** Field name to the rich-text value the page renders, e.g. `{ body }`. */
  fields: TFields;
  id: number | string;
  /**
   * Only shows what the scope already knows, and never asks for it: for a
   * second, smaller mention of a record another component translates.
   */
  readOnly?: boolean;
  /**
   * On a localized content type, the record's public `locale`: the language
   * it was served in. An editorial translation in the reader's language is
   * never machine-translated; the default language served in its place is.
   */
  recordLocale?: null | string;
}): AutoTranslation<TFields> & {
  /** Attach as `ref` to the element that holds the record, so it is translated once on screen. */
  elementRef: (element: Element | null) => void;
} => {
  const context = useAutoTranslateContext();
  // Shared HTML and disabled sites render originals. Defer rich-text hashing
  // and classification until the viewer's settings actually enable them.
  const enabled = context?.settings.enabled === true;
  const activeFields = enabled ? fields : {};
  // Hashing is not free, so fingerprints are kept from the previous render and
  // recomputed (during render, React's "previous render" pattern) only for
  // fields whose value or locale changed.
  const [cached, setCached] = React.useState(() =>
    fingerprintFields(activeFields, recordLocale),
  );
  let fingerprints = cached;
  if (!isFingerprintCurrent(cached, activeFields, recordLocale)) {
    fingerprints = fingerprintFields(activeFields, recordLocale, cached);
    setCached(fingerprints);
  }
  const signature = fingerprints.entries
    .map(field => `${field.name}:${field.fingerprint}`)
    .join("|");
  const target = React.useMemo<AutoTranslateItemRequest>(
    () => ({
      contentTypeId,
      fields:
        signature === ""
          ? []
          : signature.split("|").map(entry => {
              const at = entry.lastIndexOf(":");

              const name = entry.slice(0, at);

              return {
                ...(name in excerpts ? { excerpt: excerpts[name] } : {}),
                fingerprint: entry.slice(at + 1),
                name,
              };
            }),
      id,
    }),
    [contentTypeId, excerpts, id, signature],
  );
  const item = autoTranslateItemKey(contentTypeId, id);

  React.useSyncExternalStore(
    context?.store.subscribe ?? subscribeToNothing,
    context?.store.getVersion ?? zero,
    context?.store.getVersion ?? zero,
  );

  React.useEffect(
    () => (enabled && !readOnly ? context?.register(target) : undefined),
    [context, enabled, readOnly, target],
  );

  const [element, setElement] = React.useState<Element | null>(null);
  React.useEffect(
    () =>
      enabled && !readOnly && element && context
        ? context.observe(element, item)
        : undefined,
    [context, element, enabled, item, readOnly],
  );

  const translatable = React.useMemo(
    () =>
      enabled &&
      Object.values(fields).some(
        value =>
          classifyTranslatableText(autoTranslateSource(value).plain).kind !==
          "hard_skip",
      ),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- recomputed when the text changes
    [enabled, signature],
  );

  if (!context?.settings.enabled) {
    return {
      automatic: false,
      canShowTranslation: false,
      canTranslate: false,
      isPending: false,
      isTranslated: false,
      elementRef: setElement,
      showOriginal: () => undefined,
      showTranslation: () => undefined,
      sourceLocale: null,
      translate: async () => await Promise.resolve(null),
      values: fields,
    };
  }

  const { auto, locale, store } = context;
  const manual = store.isManual(locale, item);
  const original = store.isShowingOriginal(item);
  const results = target.fields.map(field => ({
    name: field.name,
    result: store.get(locale, item, field.name, field.fingerprint),
  }));
  const failed = results.some(({ result }) => result?.reason === "failed");
  // A topic has one control. Keep the original together until every
  // requested field has settled, even if its title finished immediately.
  const softSkipped = results.some(
    ({ result }) =>
      result?.reason === "single_word" ||
      result?.reason === "uncertain_language",
  );

  const unfinished =
    softSkipped ||
    results.some(
      ({ result }) =>
        !result ||
        result.state === "pending" ||
        result.state === "missing" ||
        result.state === "unavailable",
    );
  const active = (auto || manual) && !original && !unfinished;
  const values: Record<string, unknown> = { ...fields };
  let sourceLocale: null | string = null;
  let isTranslated = false;
  for (const { name, result } of results) {
    if (result?.state === "ready" && result.value !== undefined) {
      sourceLocale ??= result.sourceLocale ?? null;
      if (active) {
        values[name] = result.value;
        isTranslated = true;
      }
    } else if (result?.state === "original" || result?.state === "skipped") {
      sourceLocale ??= result.sourceLocale ?? null;
    }
  }
  const hasReady =
    !unfinished && results.some(({ result }) => result?.state === "ready");
  const isPending =
    manual && results.some(({ result }) => result?.state === "pending");
  const blocked = results.every(
    ({ result }) =>
      result?.state === "original" ||
      (result?.reason !== undefined && HARD_STOPS.has(result.reason)),
  );
  return {
    automatic: auto && !manual,
    failed,
    canShowTranslation: hasReady && !isTranslated,
    canTranslate:
      translatable &&
      !isTranslated &&
      !hasReady &&
      !isPending &&
      !blocked &&
      (!auto || softSkipped || context.settings.canGenerate),
    isPending,
    isTranslated,
    elementRef: setElement,
    showOriginal: () => {
      store.setShowingOriginal(item, true);
    },
    showTranslation: () => {
      if (!auto) store.setManual(locale, item);
      store.setShowingOriginal(item, false);
    },
    sourceLocale,
    translate: async () => await context.translate(target),
    values: values as TFields,
  };
};
