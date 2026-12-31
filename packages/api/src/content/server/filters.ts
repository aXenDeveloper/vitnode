import type { Context } from "hono";

import type {
  FilterReason,
  NewMemberLinkPolicy,
} from "../../lib/moderation/spam/const";
import type {
  CompiledWordFilter,
  WordFilterHit,
} from "../../lib/moderation/spam/matcher";
import type { RichTextNode } from "../rich-text/document";
import type { AnyContentTypeDefinition } from "../types";

import { filterMatchedEvent } from "../../events/spam";
import { CONFIG } from "../../lib/config";
import {
  filterPlainText,
  filterRichText,
} from "../../lib/moderation/spam/matcher";
import {
  countWordFilterHits,
  loadCompiledWordFilters,
} from "../../lib/moderation/spam/settings";
import {
  isTrustedMember,
  skipsWordFilter,
} from "../../lib/moderation/spam/trust";
import { loadUserRoles } from "../../lib/user-roles";
import { CONTENT_PUBLIC_WRITE_ISSUE_CODES } from "../const";

/** One reason a write was refused, as the `422` lists it. */
export interface ContentFilterIssue {
  code:
    | typeof CONTENT_PUBLIC_WRITE_ISSUE_CODES.filteredWord
    | typeof CONTENT_PUBLIC_WRITE_ISSUE_CODES.newMemberLink;
  field: null | string;
  /** The words to remove for a word filter; developer text otherwise. */
  message: string;
}

export type ContentFilterOutcome =
  | {
      action: "allow";
      /** The values, with `replace` filters applied. */
      values: Record<string, unknown>;
    }
  | {
      action: "moderate";
      reasons: FilterReason[];
      values: Record<string, unknown>;
    }
  | { action: "reject"; issues: ContentFilterIssue[] };

/**
 * Thrown by a public write the content filters refused; the public write
 * routes answer it with `422 CONTENT_FILTERED`.
 */
export class ContentFilteredError extends Error {
  constructor({
    contentTypeId,
    issues,
  }: {
    contentTypeId: string;
    issues: ContentFilterIssue[];
  }) {
    super("The content filters refused this write.");
    this.name = "ContentFilteredError";
    this.contentTypeId = contentTypeId;
    this.issues = issues;
  }

  readonly contentTypeId: string;
  readonly issues: ContentFilterIssue[];
}

const TEXT_KINDS: ReadonlySet<string> = new Set([
  "richText",
  "text",
  "textarea",
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isRichTextDocument = (value: unknown): value is RichTextNode =>
  isRecord(value) && value.type === "doc";

/** Applies the word filters to a field value: text, a document, or one per locale. */
const filterValue = (
  value: unknown,
  filters: readonly CompiledWordFilter[],
  hits: WordFilterHit[],
): unknown => {
  if (typeof value === "string") {
    const result = filterPlainText(value, filters);
    for (const hit of result.hits) hits.push(hit);

    return result.value;
  }
  if (isRichTextDocument(value)) {
    const result = filterRichText(value, filters);
    for (const hit of result.hits) hits.push(hit);

    return result.value;
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        filterValue(entry, filters, hits),
      ]),
    );
  }

  return value;
};

const URL_IN_TEXT = /(?:https?:\/\/|www\.)[^\s]+/iu;

/**
 * Whether a node's `src` leads off the site, read the way a browser would, so
 * `//host` and `/\host` count and the site's own relative URLs don't.
 */
const leadsOffSite = (src: string): boolean => {
  const url = URL.parse(src, CONFIG.web.origin);

  return (
    url !== null &&
    /^https?:$/.test(url.protocol) &&
    url.origin !== CONFIG.web.origin &&
    url.origin !== CONFIG.api.origin
  );
};

/**
 * A document of `RICH_TEXT_MAX_DEPTH` levels nests about twice as deep here,
 * because every level is an array and a node.
 */
const LINK_MAX_DEPTH = 256;

/**
 * Whether a field value holds a link: a full URL anywhere in it, a link mark,
 * or an image, video or attachment from another site.
 */
export const hasLink = (value: unknown, depth = 0): boolean => {
  if (depth > LINK_MAX_DEPTH) return false;
  if (typeof value === "string") return URL_IN_TEXT.test(value);
  if (Array.isArray(value)) {
    return value.some(entry => hasLink(entry, depth + 1));
  }
  if (!isRecord(value)) return false;
  if (typeof value.href === "string" && value.href !== "") return true;
  if (typeof value.src === "string" && leadsOffSite(value.src)) return true;

  // A media source has already been checked as a URL. Plain text in the
  // same node (such as a caption) still goes through the link policy.
  return Object.entries(value).some(
    ([key, entry]) =>
      !(key === "src" && typeof entry === "string") &&
      hasLink(entry, depth + 1),
  );
};

const LINK_POLICY_RANK: Record<NewMemberLinkPolicy, number> = {
  allow: 2,
  moderate: 1,
  reject: 0,
};

/** The most generous `newMemberLinks` of a member's roles. */
const linkPolicyOf = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<NewMemberLinkPolicy> => {
  const [first, ...rest] = (await loadUserRoles(c, user)).map(
    role => role.newMemberLinks,
  );

  return rest.reduce(
    (best, policy) =>
      LINK_POLICY_RANK[policy] > LINK_POLICY_RANK[best] ? policy : best,
    first ?? "moderate",
  );
};

const uniq = <T>(values: readonly T[]): T[] => [...new Set(values)];

const textFieldsOf = (
  definition: AnyContentTypeDefinition,
  values: Record<string, unknown>,
  extra: readonly string[],
): string[] => {
  const extraNames = new Set(extra);

  return Object.keys(values).filter(
    name =>
      TEXT_KINDS.has(definition.fields[name]?.kind ?? "") ||
      (extraNames.has(name) && !(name in definition.fields)),
  );
};

/**
 * The filter stage of a public write, run before its transaction: the word
 * filter, then the new-member link rules. Roles with `bypassWordFilter` skip
 * the word filter; trusted members, staff included, skip the link rules. Emits
 * `moderation.filter.matched` when a filter or rule matched. Server-only.
 */
export const runContentFilters = async (
  c: Context,
  {
    definition,
    extraTextFields = [],
    values,
  }: {
    definition: AnyContentTypeDefinition;
    /**
     * Keys of `values` that are plain text written beside the record rather
     * than fields of it, such as a plugin's create contribution. Checked like
     * a text field; a key that names a field of the definition is ignored.
     */
    extraTextFields?: readonly string[];
    values: Record<string, unknown>;
  },
): Promise<ContentFilterOutcome> => {
  const user = c.get("user");
  if (!user) return { action: "allow", values };

  const textFields = textFieldsOf(definition, values, extraTextFields);
  if (textFields.length === 0) return { action: "allow", values };

  const filters = (await skipsWordFilter(c, user))
    ? []
    : await loadCompiledWordFilters(c);
  const next: Record<string, unknown> = { ...values };
  const hitsByField = new Map<string, WordFilterHit[]>();
  for (const name of textFields) {
    const hits: WordFilterHit[] = [];
    next[name] = filterValue(values[name], filters, hits);
    if (hits.length > 0) hitsByField.set(name, hits);
  }
  const allHits = [...hitsByField.values()].flat();
  const filterIds = uniq(allHits.map(hit => hit.filterId));

  const issues: ContentFilterIssue[] = [];
  const reasons: FilterReason[] = [];
  for (const [field, hits] of hitsByField) {
    const rejected = hits.filter(hit => hit.action === "reject");
    if (rejected.length > 0) {
      issues.push({
        code: CONTENT_PUBLIC_WRITE_ISSUE_CODES.filteredWord,
        field,
        message: uniq(rejected.map(hit => hit.matched)).join(", "),
      });
    }
  }
  const moderatedWords = uniq(
    allHits.filter(hit => hit.action === "moderate").map(hit => hit.pattern),
  );
  if (moderatedWords.length > 0) {
    reasons.push({ code: "filtered_word", words: moderatedWords });
  }

  let linkMatched = false;
  const linkField = textFields.find(name => hasLink(next[name]));
  if (issues.length === 0 && linkField && !(await isTrustedMember(c, user))) {
    const policy = await linkPolicyOf(c, user);
    if (policy !== "allow") linkMatched = true;
    if (policy === "reject") {
      issues.push({
        code: CONTENT_PUBLIC_WRITE_ISSUE_CODES.newMemberLink,
        field: linkField,
        message: "Members this new cannot post links yet.",
      });
    } else if (policy === "moderate") {
      reasons.push({ code: "new_member_link" });
    }
  }

  const action =
    issues.length > 0
      ? "reject"
      : reasons.length > 0
        ? "moderate"
        : allHits.length > 0
          ? "replace"
          : null;
  if (action) {
    if (filterIds.length > 0) await countWordFilterHits(c, filterIds);
    await c.get("events").emit(filterMatchedEvent, {
      action,
      contentTypeId: definition.id,
      filterIds,
      newMemberLink: linkMatched,
      userId: user.id,
    });
  }

  if (issues.length > 0) return { action: "reject", issues };
  if (reasons.length > 0) {
    return { action: "moderate", reasons, values: next };
  }

  return { action: "allow", values: next };
};
