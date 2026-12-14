import { z } from "zod";

import type {
  RichTextDocument,
  RichTextNode,
} from "@/content/rich-text/document";

import {
  createRichTextDocumentSchema,
  isRichTextEmpty,
  zodRichTextDocument,
} from "@/content/rich-text/document";
import { richTextToPlainText } from "@/content/rich-text/plain-text";

/**
 * Legal documents (Terms of Service and Privacy Policy): the browser-safe
 * contract shared by the API, the AdminCP and the public pages.
 *
 * A document has one editable draft and an append-only list of immutable
 * versions. A version is announced at `announcedAt` and becomes effective at
 * `effectiveAt`; every status (upcoming, effective, archived) is derived from
 * those timestamps against one clock, so activation never waits for a job.
 *
 * @module
 */

/** The legal documents VitNode manages. */
export const LEGAL_DOCUMENT_KINDS = ["terms", "privacy"] as const;

export type LegalDocumentKind = (typeof LEGAL_DOCUMENT_KINDS)[number];

export const zodLegalDocumentKind = z.enum(LEGAL_DOCUMENT_KINDS);

/**
 * What a Terms version asks of members who accepted an older one:
 * `inform` only tells them (the minimum accepted version stays), `require`
 * makes them accept it before protected member actions. Privacy Policy
 * versions are always `inform`.
 */
export const LEGAL_TERMS_ACTIONS = ["inform", "require"] as const;

export type LegalTermsAction = (typeof LEGAL_TERMS_ACTIONS)[number];

/** Limits of the authored text. */
export const LEGAL_LIMITS = {
  /** Acceptance statement shown beside the Terms checkbox and button. */
  acceptanceLabelMax: 300,
  /** Largest serialised body per language, in bytes. */
  bodyMaxBytes: 512 * 1024,
  /** Staff-written summary of what changed, per language. */
  summaryMax: 2000,
  titleMax: 200,
} as const;

/**
 * Node types a legal document may contain. Published versions are immutable
 * and must stay readable forever, so they hold text and structure only: no
 * uploaded files, images, embeds or mentions whose targets could be deleted
 * or edited after publication.
 */
export const LEGAL_RICH_TEXT_NODES = [
  "blockquote",
  "bulletList",
  "codeBlock",
  "doc",
  "hardBreak",
  "heading",
  "horizontalRule",
  "listItem",
  "orderedList",
  "paragraph",
  "table",
  "tableCell",
  "tableHeader",
  "tableRow",
  "text",
] as const;

/** Marks a legal document may contain. Links must be absolute or site-relative. */
export const LEGAL_RICH_TEXT_MARKS = [
  "bold",
  "code",
  "italic",
  "link",
  "strike",
  "subscript",
  "superscript",
  "textStyle",
  "underline",
] as const;

const allowedNodes = new Set<string>(LEGAL_RICH_TEXT_NODES);
const allowedMarks = new Set<string>(LEGAL_RICH_TEXT_MARKS);

/** The first node or mark type a legal document may not hold, or `null`. */
export const legalRichTextUnsupportedType = (
  doc: RichTextNode,
): null | string => {
  const stack: RichTextNode[] = [doc];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (!allowedNodes.has(node.type)) return node.type;
    for (const mark of node.marks ?? []) {
      if (!allowedMarks.has(mark.type)) return mark.type;
    }
    for (const child of node.content ?? []) stack.push(child);
  }

  return null;
};

const zodLegalBody = createRichTextDocumentSchema({
  maxBytes: LEGAL_LIMITS.bodyMaxBytes,
}).superRefine((doc, ctx) => {
  const type = legalRichTextUnsupportedType(doc);
  if (type) {
    ctx.addIssue({
      code: "custom",
      message: `Legal documents hold text only; "${type}" is not supported.`,
    });
  }
});

/** One language of a draft or version. Browser-safe. */
export const zodLegalTranslation = z.object({
  languageCode: z.string().min(1).max(20),
  title: z.string().trim().max(LEGAL_LIMITS.titleMax),
  body: zodLegalBody,
  /** What changed, in a few sentences. Shown before the comparison and in the email. */
  summary: z.string().trim().max(LEGAL_LIMITS.summaryMax),
  /**
   * The exact statement a member accepts (Terms only), e.g. "I accept the
   * Terms of Service". Frozen with the version, so the record shows what
   * the member saw.
   */
  acceptanceLabel: z
    .string()
    .trim()
    .max(LEGAL_LIMITS.acceptanceLabelMax)
    .default(""),
});

export type LegalTranslation = z.output<typeof zodLegalTranslation>;

/** What the AdminCP sends to save a draft. Browser-safe. */
export const zodLegalDraftSave = z.object({
  /** The draft revision the form was loaded at; `0` before the first save. */
  revision: z.number().int().min(0),
  /** The version the draft started from, or `null` for a blank draft. */
  sourceVersion: z.number().int().min(1).nullable(),
  translations: z.array(zodLegalTranslation).max(100),
  /** `null` announces with immediate effect. */
  effectiveAt: z.iso.datetime({ offset: true }).nullable(),
  /** Terms only; ignored (stored as `inform`) for the Privacy Policy. */
  termsAction: z.enum(LEGAL_TERMS_ACTIONS),
});

export type LegalDraftSave = z.output<typeof zodLegalDraftSave>;

/** What the AdminCP sends to announce the draft. Browser-safe. */
export const zodLegalAnnounce = z.object({
  /** The draft revision staff reviewed; any other revision is a conflict. */
  draftRevision: z.number().int().min(1),
  /**
   * A key the client generates once per confirmation dialog. Retrying the
   * same request returns the version it already created.
   */
  requestKey: z.uuid(),
  /**
   * Only when replacing an upcoming version: `true` emails every member the
   * new text again (a fresh campaign), `false` updates it silently. A new
   * version is always emailed.
   */
  notifyMembers: z.boolean().default(false),
});

/** One version in lists and history: no bodies. Browser-safe. */
export const zodLegalVersionSummary = z.object({
  id: z.number().int(),
  kind: zodLegalDocumentKind,
  version: z.number().int(),
  title: z.string(),
  announcedAt: z.string(),
  effectiveAt: z.string(),
  action: z.enum(LEGAL_TERMS_ACTIONS),
  status: z.enum(["upcoming", "effective", "archived"]),
});

export type LegalVersionSummary = z.output<typeof zodLegalVersionSummary>;

/** A version's frozen text. Browser-safe. */
export const zodLegalVersionDetail = zodLegalVersionSummary.extend({
  defaultLanguageCode: z.string(),
  /** The language served, which may be the frozen fallback. */
  languageCode: z.string(),
  /** Whether `languageCode` is the fallback rather than the one asked for. */
  isFallback: z.boolean(),
  /** Every language the version was published in. */
  languages: z.array(z.string()),
  body: zodRichTextDocument,
  summary: z.string(),
  acceptanceLabel: z.string(),
});

export type LegalVersionDetail = z.output<typeof zodLegalVersionDetail>;

/** The timing facts status derivation needs from a version. */
export interface LegalVersionTiming {
  action: LegalTermsAction;
  effectiveAt: Date | string;
  version: number;
}

const timeOf = (value: Date | string): number =>
  value instanceof Date ? value.getTime() : Date.parse(value);

/** A version's status at `now`, derived from its timestamps. */
export const legalVersionStatus = (
  version: Pick<LegalVersionTiming, "effectiveAt" | "version">,
  effectiveVersion: null | number,
  now: Date,
): LegalVersionSummary["status"] => {
  if (timeOf(version.effectiveAt) > now.getTime()) return "upcoming";

  return version.version === effectiveVersion ? "effective" : "archived";
};

/** Where one document stands at a moment. */
export interface LegalDocumentState<V extends LegalVersionTiming> {
  /** The newest version whose effective time has passed, or `null`. */
  effective: null | V;
  /**
   * Terms: the newest effective version marked `require`. Accepting it or
   * any later version clears a member. `null` while nothing is effective.
   */
  minimumAccepted: null | V;
  /** The announced version that is not effective yet, if any. */
  upcoming: null | V;
}

/**
 * Resolves a document's effective, upcoming and minimum-accepted versions at
 * `now`. Pure: the caller passes every announced version of one kind and the
 * authoritative (database) clock.
 *
 * @example
 * // v1 require (accepted), v2 require, v3 inform -> effective v3, minimum v2.
 */
export const resolveLegalDocumentState = <V extends LegalVersionTiming>(
  versions: readonly V[],
  now: Date,
): LegalDocumentState<V> => {
  let effective: null | V = null;
  let minimumAccepted: null | V = null;
  let upcoming: null | V = null;
  for (const version of versions) {
    if (timeOf(version.effectiveAt) > now.getTime()) {
      if (!upcoming || version.version > upcoming.version) upcoming = version;
      continue;
    }
    if (!effective || version.version > effective.version) effective = version;
    if (
      version.action === "require" &&
      (!minimumAccepted || version.version > minimumAccepted.version)
    ) {
      minimumAccepted = version;
    }
  }

  return { effective, minimumAccepted, upcoming };
};

/** A member's standing against the Terms. */
export type TermsStanding =
  /** No Terms version is effective: the feature is inactive. */
  | {
      effectiveVersion: number;
      /** `null` when the member never accepted any version. */
      lastAcceptedVersion: null | number;
      minimumVersion: number;
      status: "required";
    }
  | { effectiveVersion: number; lastAcceptedVersion: number; status: "cleared" }
  | { status: "inactive" };

/**
 * Whether a member with these accepted versions is cleared. Pure.
 *
 * A member is cleared when they accepted the minimum version or any later
 * one; informational versions released after it never block.
 */
export const resolveTermsStanding = (
  state: LegalDocumentState<LegalVersionTiming>,
  acceptedVersions: readonly number[],
): TermsStanding => {
  const { effective, minimumAccepted } = state;
  if (!effective) return { status: "inactive" };
  const lastAcceptedVersion = acceptedVersions.reduce<null | number>(
    (highest, version) =>
      version <= effective.version && (highest === null || version > highest)
        ? version
        : highest,
    null,
  );
  const minimumVersion = minimumAccepted?.version ?? effective.version;
  if (lastAcceptedVersion !== null && lastAcceptedVersion >= minimumVersion) {
    return {
      effectiveVersion: effective.version,
      lastAcceptedVersion,
      status: "cleared",
    };
  }

  return {
    effectiveVersion: effective.version,
    lastAcceptedVersion,
    minimumVersion,
    status: "required",
  };
};

/**
 * Where one Terms version stands for one member, as the AdminCP shows it:
 * - `accepted`: they accepted this version;
 * - `required`: the effective version, and they must accept it before going on;
 * - `upcoming`: announced, not in effect yet;
 * - `covered`: an older version they skipped but a later acceptance covers;
 * - `not_accepted`: never accepted and not blocking (informational, or
 *   effective while they are still cleared by an earlier acceptance).
 */
export const LEGAL_MEMBER_TERMS_STATES = [
  "accepted",
  "required",
  "upcoming",
  "covered",
  "not_accepted",
] as const;

export type LegalMemberTermsState = (typeof LEGAL_MEMBER_TERMS_STATES)[number];

/**
 * Each Terms version's state for a member with these accepted versions, in
 * the order given, plus their standing. Pure: pass every announced Terms
 * version and the authoritative clock.
 */
export const resolveMemberTermsStates = <V extends LegalVersionTiming>(
  versions: readonly V[],
  acceptedVersions: readonly number[],
  now: Date,
): {
  standing: TermsStanding;
  versions: { state: LegalMemberTermsState; version: V }[];
} => {
  const standing = resolveTermsStanding(
    resolveLegalDocumentState(versions, now),
    acceptedVersions,
  );
  const accepted = new Set(acceptedVersions);
  const highestAccepted = Math.max(0, ...acceptedVersions);

  return {
    standing,
    versions: versions.map(version => {
      let state: LegalMemberTermsState = "not_accepted";
      if (accepted.has(version.version)) state = "accepted";
      else if (timeOf(version.effectiveAt) > now.getTime()) state = "upcoming";
      else if (
        standing.status === "required" &&
        version.version === standing.effectiveVersion
      ) {
        state = "required";
      } else if (version.version < highestAccepted) state = "covered";

      return { state, version };
    }),
  };
};

/** Typed error codes of the legal documents API. */
export const LEGAL_ERROR_CODES = {
  /** A protected member action while the member's Terms acceptance is pending. */
  termsAcceptanceRequired: "TERMS_ACCEPTANCE_REQUIRED",
  /** The Terms version submitted is no longer the effective one. */
  termsVersionSuperseded: "TERMS_VERSION_SUPERSEDED",
  /** The draft changed since it was loaded. */
  staleDraft: "STALE_DRAFT",
  /** Another version is already announced and not yet effective. */
  /** The effective time is in the past by the database clock. */
  backdated: "EFFECTIVE_AT_IN_PAST",
  /** Required text is missing in the default language, or a summary in another. */
  incomplete: "INCOMPLETE_TRANSLATIONS",
  /** No transactional email adapter, so the announcement cannot be mailed. */
  emailUnavailable: "EMAIL_UNAVAILABLE",
  /** Nothing to announce. */
  noDraft: "NO_DRAFT",
} as const;

/**
 * The body of `403 TERMS_ACCEPTANCE_REQUIRED`, returned by every protected
 * member action while the member has not accepted the required Terms.
 * Browser-safe.
 */
export const zodTermsAcceptanceRequiredError = z.object({
  code: z.literal(LEGAL_ERROR_CODES.termsAcceptanceRequired),
  /** The Terms version the member can accept now. */
  effectiveVersion: z.number().int(),
});

export type TermsAcceptanceRequiredError = z.output<
  typeof zodTermsAcceptanceRequiredError
>;

/** Whether a response body is {@link TermsAcceptanceRequiredError}. */
export const isTermsAcceptanceRequiredError = (
  body: unknown,
): body is TermsAcceptanceRequiredError =>
  zodTermsAcceptanceRequiredError.safeParse(body).success;

/** The body of a superseded acceptance (`409`). Browser-safe. */
export const zodTermsVersionSupersededError = z.object({
  code: z.literal(LEGAL_ERROR_CODES.termsVersionSuperseded),
  effectiveVersion: z.number().int().nullable(),
});

/** A translation chosen for a reader. */
export interface PickedLegalTranslation<T extends { languageCode: string }> {
  isFallback: boolean;
  translation: T;
}

/**
 * The translation in `languageCode`, else the version's frozen default
 * language, else the first one. Pure; `null` only for an empty list.
 */
export const pickLegalTranslation = <T extends { languageCode: string }>(
  translations: readonly T[],
  languageCode: null | string | undefined,
  defaultLanguageCode: string,
): null | PickedLegalTranslation<T> => {
  const exact = languageCode
    ? translations.find(t => t.languageCode === languageCode)
    : undefined;
  if (exact) return { isFallback: false, translation: exact };
  const fallback =
    translations.find(t => t.languageCode === defaultLanguageCode) ??
    translations[0];

  return fallback
    ? {
        isFallback: languageCode !== undefined && languageCode !== null,
        translation: fallback,
      }
    : null;
};

/** Why a draft cannot be announced yet. */
export type LegalDraftIssue =
  | {
      field: "acceptanceLabel" | "body" | "summary" | "title";
      languageCode: string;
    }
  | { field: "defaultLanguage"; languageCode: string };

const isBlank = (value: string) => value.trim().length === 0;

/**
 * Checks a draft's translations before announcement: the default language
 * needs a title, a body and a summary (and an acceptance statement for the
 * Terms); every other language that is published needs a title, a body and
 * a summary too. Pure; an empty list means it is complete.
 */
export const legalDraftIssues = (
  translations: readonly LegalTranslation[],
  {
    defaultLanguageCode,
    kind,
  }: { defaultLanguageCode: string; kind: LegalDocumentKind },
): LegalDraftIssue[] => {
  const issues: LegalDraftIssue[] = [];
  if (!translations.some(t => t.languageCode === defaultLanguageCode)) {
    issues.push({
      field: "defaultLanguage",
      languageCode: defaultLanguageCode,
    });
  }
  for (const translation of translations) {
    const { languageCode } = translation;
    if (isBlank(translation.title))
      issues.push({ field: "title", languageCode });
    if (isRichTextEmpty(translation.body)) {
      issues.push({ field: "body", languageCode });
    }
    if (isBlank(translation.summary)) {
      issues.push({ field: "summary", languageCode });
    }
    if (kind === "terms" && isBlank(translation.acceptanceLabel)) {
      issues.push({ field: "acceptanceLabel", languageCode });
    }
  }

  return issues;
};

/** One block of a comparison between two versions. */
export type LegalDiffBlock =
  | { after: RichTextNode; before: RichTextNode; kind: "changed" }
  | { after: RichTextNode; kind: "added" }
  | { before: RichTextNode; kind: "removed" }
  | { kind: "unchanged"; node: RichTextNode };

/**
 * Canonical form of a node for equality: keys sorted, `null`/`undefined`
 * values and empty objects dropped. Editors write defaults such as
 * `attrs: { textAlign: null }` and jsonb reorders keys, neither of which is
 * a change a reader can see.
 */
const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  const entries = Object.entries(value)
    .filter(([, item]) => item !== null && item !== undefined)
    .map(([key, item]) => [key, canonical(item)] as const)
    .filter(
      ([, item]) =>
        !(
          item !== null &&
          typeof item === "object" &&
          !Array.isArray(item) &&
          Object.keys(item).length === 0
        ),
    )
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));

  return Object.fromEntries(entries);
};

const blockKey = (node: RichTextNode): string =>
  JSON.stringify(canonical(node));

/** Text similarity of two blocks, 0..1, by shared words. */
const similarity = (a: RichTextNode, b: RichTextNode): number => {
  const words = (node: RichTextNode) =>
    richTextToPlainText({ type: "doc", content: [node] })
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
  const left = words(a);
  const right = words(b);
  if (left.length === 0 && right.length === 0) return 1;
  const counts = new Map<string, number>();
  for (const word of left) counts.set(word, (counts.get(word) ?? 0) + 1);
  let shared = 0;
  for (const word of right) {
    const count = counts.get(word) ?? 0;
    if (count > 0) {
      shared += 1;
      counts.set(word, count - 1);
    }
  }

  return (2 * shared) / (left.length + right.length);
};

/** Blocks at or above this similarity pair up as one edited block. */
const EDIT_SIMILARITY = 0.4;

/** Above this many blocks per side, the LCS table is skipped for a linear fallback. */
const MAX_DIFF_BLOCKS = 2000;

/**
 * Compares two documents block by block (top-level paragraphs, headings,
 * lists, tables). Equal blocks are `unchanged`; a removed block followed by
 * a similar added one is one `changed` block; the rest are `added` or
 * `removed`. Pure and output-safe: it returns rich-text nodes for the normal
 * sanitized renderer, never HTML.
 */
export const diffLegalDocuments = (
  before: null | RichTextDocument | undefined,
  after: null | RichTextDocument | undefined,
): LegalDiffBlock[] => {
  const a = before?.content ?? [];
  const b = after?.content ?? [];
  const keysA = a.map(blockKey);
  const keysB = b.map(blockKey);

  // Longest common subsequence of identical blocks.
  const ops: (
    | { a: number; b: number; kind: "same" }
    | { index: number; kind: "added" }
    | { index: number; kind: "removed" }
  )[] = [];
  if (a.length <= MAX_DIFF_BLOCKS && b.length <= MAX_DIFF_BLOCKS) {
    const table: Uint32Array[] = Array.from(
      { length: a.length + 1 },
      () => new Uint32Array(b.length + 1),
    );
    for (let i = a.length - 1; i >= 0; i--) {
      const row = table[i];
      const next = table[i + 1];
      for (let j = b.length - 1; j >= 0; j--) {
        row[j] =
          keysA[i] === keysB[j]
            ? next[j + 1] + 1
            : Math.max(next[j], row[j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && keysA[i] === keysB[j]) {
        ops.push({ a: i++, b: j++, kind: "same" });
      } else if (
        j < b.length &&
        (i >= a.length || table[i][j + 1] >= table[i + 1][j])
      ) {
        ops.push({ index: j++, kind: "added" });
      } else {
        ops.push({ index: i++, kind: "removed" });
      }
    }
  } else {
    for (let i = 0; i < a.length; i++) ops.push({ index: i, kind: "removed" });
    for (let j = 0; j < b.length; j++) ops.push({ index: j, kind: "added" });
  }

  // Pair each run of removals with the following run of additions.
  const blocks: LegalDiffBlock[] = [];
  let k = 0;
  while (k < ops.length) {
    const op = ops[k];
    if (op.kind === "same") {
      blocks.push({ kind: "unchanged", node: a[op.a] });
      k++;
      continue;
    }
    const removed: RichTextNode[] = [];
    const added: RichTextNode[] = [];
    while (k < ops.length && ops[k].kind !== "same") {
      const current = ops[k];
      if (current.kind === "removed") removed.push(a[current.index]);
      if (current.kind === "added") added.push(b[current.index]);
      k++;
    }
    const pairs = Math.min(removed.length, added.length);
    for (let p = 0; p < pairs; p++) {
      const left = removed[p];
      const right = added[p];
      if (
        left.type === right.type &&
        similarity(left, right) >= EDIT_SIMILARITY
      ) {
        blocks.push({ after: right, before: left, kind: "changed" });
      } else {
        blocks.push({ before: left, kind: "removed" });
        blocks.push({ after: right, kind: "added" });
      }
    }
    for (const node of removed.slice(pairs))
      blocks.push({ before: node, kind: "removed" });
    for (const node of added.slice(pairs))
      blocks.push({ after: node, kind: "added" });
  }

  return blocks;
};

/** Counts of a comparison, for headings and screen readers. */
export const legalDiffStats = (blocks: readonly LegalDiffBlock[]) => ({
  added: blocks.filter(block => block.kind === "added").length,
  changed: blocks.filter(block => block.kind === "changed").length,
  removed: blocks.filter(block => block.kind === "removed").length,
});

/**
 * The page-cache tag of every render that shows a current legal document
 * (the `/terms` and `/privacy` pages, the footer links). Versioned and
 * comparison pages carry no tag: their text never changes, but their status
 * does, so they share the same short `legalPublicCacheControl` lifetime.
 */
export const LEGAL_PAGE_CACHE_TAG = "core:legal";

/** Public path of a document's current text. */
export const legalDocumentPath = (kind: LegalDocumentKind) => `/${kind}`;

/** Public path of one immutable version. */
export const legalVersionPath = (kind: LegalDocumentKind, version: number) =>
  `/${kind}/versions/${String(version)}`;

/** Public path of a version compared with an earlier one (default: the preceding version). */
export const legalComparePath = (
  kind: LegalDocumentKind,
  version: number,
  from?: number,
) =>
  `/${kind}/versions/${String(version)}/changes${from === undefined ? "" : `?from=${String(from)}`}`;
