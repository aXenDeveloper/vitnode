import type { Context } from "hono";

import { inArray, sql } from "drizzle-orm";

import type {
  FilterReason,
  NewMemberLinkPolicy,
} from "../../lib/moderation/spam/const";
import type {
  CompiledWordFilter,
  WordFilterHit,
} from "../../lib/moderation/spam/matcher";
import type { SpamCheckInput } from "../../models/spam";
import type { RichTextNode } from "../rich-text/document";
import type { AnyContentTypeDefinition } from "../types";

import { core_moderation_word_filters } from "../../database/content-filters";
import { filterMatchedEvent } from "../../events/spam";
import {
  runSpamCheck,
  spamAdapterOf,
  spamRequestFacts,
} from "../../lib/moderation/spam/check";
import {
  filterPlainText,
  filterRichText,
} from "../../lib/moderation/spam/matcher";
import {
  loadCompiledWordFilters,
  loadSpamSettings,
} from "../../lib/moderation/spam/settings";
import {
  canBypassContentFilters,
  isTrustedMember,
} from "../../lib/moderation/spam/trust";
import { loadUserRoles } from "../../lib/user-roles";
import { CONTENT_PUBLIC_WRITE_ISSUE_CODES } from "../const";
import { richTextToPlainText } from "../rich-text/plain-text";

/** One reason a write was refused, as the `422` lists it. */
export interface ContentFilterIssue {
  code:
    | typeof CONTENT_PUBLIC_WRITE_ISSUE_CODES.filteredWord
    | typeof CONTENT_PUBLIC_WRITE_ISSUE_CODES.newMemberLink
    | typeof CONTENT_PUBLIC_WRITE_ISSUE_CODES.spam;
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
      /** What the spam service was asked, to report a moderator's decision back. */
      spamCheck: null | SpamCheckInput;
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
    hits.push(...result.hits);

    return result.value;
  }
  if (isRichTextDocument(value)) {
    const result = filterRichText(value, filters);
    hits.push(...result.hits);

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

const plainTextOf = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (isRichTextDocument(value)) return richTextToPlainText(value);
  if (isRecord(value)) {
    return Object.values(value).map(plainTextOf).join("\n");
  }

  return "";
};

const URL_IN_TEXT = /(?:https?:\/\/|www\.)[^\s]+/iu;

/** Whether a field value holds a link: a URL in the text or a link mark. */
const hasLink = (value: unknown, depth = 0): boolean => {
  if (depth > 64) return false;
  if (typeof value === "string") return URL_IN_TEXT.test(value);
  if (Array.isArray(value)) {
    return value.some(entry => hasLink(entry, depth + 1));
  }
  if (!isRecord(value)) return false;
  if (typeof value.href === "string" && value.href !== "") return true;

  return Object.values(value).some(entry => hasLink(entry, depth + 1));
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
  const roles = await loadUserRoles(c, user);
  let best: NewMemberLinkPolicy = "moderate";
  let rank = -1;
  for (const role of roles) {
    const policy = role.newMemberLinks;
    if (LINK_POLICY_RANK[policy] > rank) {
      best = policy;
      rank = LINK_POLICY_RANK[policy];
    }
  }

  return best;
};

const uniq = (values: readonly string[]) => [...new Set(values)];

const textFieldsOf = (
  definition: AnyContentTypeDefinition,
  values: Record<string, unknown>,
): string[] =>
  Object.keys(values).filter(name =>
    TEXT_KINDS.has(definition.fields[name]?.kind ?? ""),
  );

/** The text fields of a write as one plain text, as the spam service reads it. */
export const contentFilterText = (
  definition: AnyContentTypeDefinition,
  values: Record<string, unknown>,
): string =>
  textFieldsOf(definition, values)
    .map(name => plainTextOf(values[name]))
    .filter(text => text !== "")
    .join("\n\n");

/**
 * The filter stage of a public write, run before its transaction: the word
 * filter, the new-member link rules, then the spam service (with a 3-second
 * limit - a failure allows the write). Staff with
 * `content_filters.can_bypass`, and administrators, skip it. Emits
 * `moderation.filter.matched` when a filter or rule matched. Server-only.
 */
export const runContentFilters = async (
  c: Context,
  {
    definition,
    values,
  }: {
    definition: AnyContentTypeDefinition;
    values: Record<string, unknown>;
  },
): Promise<ContentFilterOutcome> => {
  const user = c.get("user");
  if (!user) return { action: "allow", values };

  const textFields = textFieldsOf(definition, values);
  if (textFields.length === 0) return { action: "allow", values };
  if (await canBypassContentFilters(c, user)) {
    return { action: "allow", values };
  }

  const filters = await loadCompiledWordFilters(c);
  const next: Record<string, unknown> = { ...values };
  const hitsByField = new Map<string, WordFilterHit[]>();
  for (const name of textFields) {
    const hits: WordFilterHit[] = [];
    next[name] = filterValue(values[name], filters, hits);
    if (hits.length > 0) hitsByField.set(name, hits);
  }
  const allHits = [...hitsByField.values()].flat();
  const filterIds = [...new Set(allHits.map(hit => hit.filterId))];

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

  let trusted: boolean | undefined;
  const isTrusted = async () => (trusted ??= await isTrustedMember(c, user));

  let linkMatched = false;
  const linkField = textFields.find(name => hasLink(next[name]));
  if (issues.length === 0 && linkField && !(await isTrusted())) {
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

  let spamCheck: null | SpamCheckInput = null;
  if (issues.length === 0 && spamAdapterOf(c) && !(await isTrusted())) {
    const settings = await loadSpamSettings(c);
    if (settings.checkContent) {
      spamCheck = {
        ...spamRequestFacts(c),
        email: user.email,
        kind: "content",
        name: user.name,
        text: contentFilterText(definition, next),
      };
      const result = await runSpamCheck(c, spamCheck, { userId: user.id });
      if (result.verdict === "spam") {
        if (settings.onSpam === "reject") {
          issues.push({
            code: CONTENT_PUBLIC_WRITE_ISSUE_CODES.spam,
            field: null,
            message: "This looks like spam.",
          });
        } else {
          reasons.push({
            code: "spam_suspected",
            score: result.score ?? null,
            service: result.service,
          });
        }
      }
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
  if (action && (filterIds.length > 0 || linkMatched)) {
    if (filterIds.length > 0) {
      await c
        .get("db")
        .update(core_moderation_word_filters)
        .set({ hits: sql`${core_moderation_word_filters.hits} + 1` })
        .where(inArray(core_moderation_word_filters.id, filterIds))
        .catch(() => undefined);
    }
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
    return { action: "moderate", reasons, spamCheck, values: next };
  }

  return { action: "allow", values: next };
};
