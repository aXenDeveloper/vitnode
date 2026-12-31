import type {
  AutoTranslateFieldResult,
  AutoTranslateResponse,
} from "@vitnode/api/content/auto-translate";

import {
  autoTranslateFingerprint,
  autoTranslateSource,
  classifyTranslatableText,
} from "@vitnode/api/content/auto-translate";
import React from "react";

import type { AutoTranslateItemRequest } from "./query";
import type { AutoTranslateStore } from "./store";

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
 * Hashing is not free, so fingerprints are kept from the previous render and
 * recomputed (during render, React's "previous render" pattern) only for
 * fields whose value or locale changed.
 */
const useFieldFingerprints = (
  fields: Record<string, unknown>,
  recordLocale: null | string,
): FieldFingerprints => {
  const [cached, setCached] = React.useState(() =>
    fingerprintFields(fields, recordLocale),
  );
  if (isFingerprintCurrent(cached, fields, recordLocale)) return cached;
  const next = fingerprintFields(fields, recordLocale, cached);
  setCached(next);

  return next;
};

/**
 * Lets the scope ask for a record's translations once its element is on
 * screen. Returns the `ref` for that element.
 */
const useTranslationRequest = ({
  item,
  scope,
  target,
}: {
  item: string;
  /** `null` while nothing should be asked for. */
  scope: ReturnType<typeof useAutoTranslateContext>;
  target: AutoTranslateItemRequest;
}) => {
  React.useEffect(() => scope?.register(target), [scope, target]);

  const [element, setElement] = React.useState<Element | null>(null);
  // `observe` returns the cleanup, and the effect hands it to React.
  // react-doctor-disable-next-line react-doctor/effect-needs-cleanup
  React.useEffect(
    () => (element ? scope?.observe(element, item) : undefined),
    [element, item, scope],
  );

  return setElement;
};

/** Re-renders when the scope's store has a new answer. */
const useStoreUpdates = (store: AutoTranslateStore | undefined) => {
  React.useSyncExternalStore(
    store?.subscribe ?? subscribeToNothing,
    store?.getVersion ?? zero,
    store?.getVersion ?? zero,
  );
};

interface FieldResult {
  name: string;
  result: AutoTranslateFieldResult | undefined;
}

const UNFINISHED_STATES = new Set<string>([
  "missing",
  "pending",
  "unavailable",
]);

/**
 * What the answers for a record's fields add up to. A topic has one control:
 * keep the original together until every requested field has settled, even if
 * its title finished immediately.
 */
const summarizeResults = (results: readonly FieldResult[]) => {
  const softSkipped = results.some(
    ({ result }) =>
      result?.reason === "single_word" ||
      result?.reason === "uncertain_language",
  );
  const unfinished =
    softSkipped ||
    results.some(
      ({ result }) => !result || UNFINISHED_STATES.has(result.state),
    );

  return {
    blocked: results.every(
      ({ result }) =>
        result?.state === "original" ||
        (result?.reason !== undefined && HARD_STOPS.has(result.reason)),
    ),
    failed: results.some(({ result }) => result?.reason === "failed"),
    hasPending: results.some(({ result }) => result?.state === "pending"),
    hasReady:
      !unfinished && results.some(({ result }) => result?.state === "ready"),
    softSkipped,
    unfinished,
  };
};

/** The fields with their translations put in when `active`, and the original's language. */
const applyResults = (
  fields: Record<string, unknown>,
  results: readonly FieldResult[],
  active: boolean,
) => {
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

  return { isTranslated, sourceLocale, values };
};

/** What the scope knows about a record right now, and what the reader can do. */
const resolveTranslation = <TFields extends Record<string, unknown>>({
  context,
  fields,
  item,
  target,
  translatable,
}: {
  context: NonNullable<ReturnType<typeof useAutoTranslateContext>>;
  fields: TFields;
  item: string;
  target: AutoTranslateItemRequest;
  /** The text is worth translating at all. */
  translatable: boolean;
}): AutoTranslation<TFields> => {
  const { auto, locale, store } = context;
  const manual = store.isManual(locale, item);
  const results = target.fields.map(field => ({
    name: field.name,
    result: store.get(locale, item, field.name, field.fingerprint),
  }));
  const { blocked, failed, hasPending, hasReady, softSkipped, unfinished } =
    summarizeResults(results);
  const { isTranslated, sourceLocale, values } = applyResults(
    fields,
    results,
    (auto || manual) && !store.isShowingOriginal(item) && !unfinished,
  );
  const isPending = manual && hasPending;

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
  const fingerprints = useFieldFingerprints(activeFields, recordLocale);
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

  useStoreUpdates(context?.store);

  const elementRef = useTranslationRequest({
    item,
    scope: enabled && !readOnly ? context : null,
    target,
  });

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
      elementRef,
      showOriginal: () => undefined,
      showTranslation: () => undefined,
      sourceLocale: null,
      translate: async () => await Promise.resolve(null),
      values: fields,
    };
  }

  return {
    ...resolveTranslation({ context, fields, item, target, translatable }),
    elementRef,
  };
};
