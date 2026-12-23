import type { ContentPublicAttribution } from "@vitnode/api/content/public-attribution";
import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { zodContentPublicAttribution } from "@vitnode/api/content/public-attribution";
import { zodContentPublicPerson } from "@vitnode/api/content/public-person";

const zodAuthor = zodContentPublicPerson.nullable().catch(null);
const zodAttribution = zodContentPublicAttribution.nullable().catch(null);

/**
 * The comment's author from its public record's `author` field, or `null`
 * for a deleted account or a content type without one. Pure.
 */
export const contentCommentAuthor = (
  record: unknown,
): ContentPublicPerson | null =>
  typeof record === "object" && record !== null && "author" in record
    ? zodAuthor.parse(record.author)
    : null;

/**
 * Who wrote a comment that has no account, from its public record's
 * `authorAttribution`, or `null`. It is a name to show and nothing more: no id,
 * no profile and no rights, so actions keep asking `contentCommentAuthor`. Pure.
 */
export const contentCommentAttribution = (
  record: unknown,
): ContentPublicAttribution | null =>
  typeof record === "object" && record !== null && "authorAttribution" in record
    ? zodAttribution.parse(record.authorAttribution)
    : null;

/** The name to show for a person, preferring a real name they share. Pure. */
export const contentCommentAuthorName = (
  person: ContentPublicPerson | null,
): null | string => (person ? (person.fullName ?? person.name) : null);
