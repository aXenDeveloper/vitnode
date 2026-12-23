import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { MiddlewareHandler } from "hono";

import { eq } from "drizzle-orm";

import type { AnyContentTypeDefinition } from "../types";
import type { ContentModel } from "./model";

import { contentAuthorStanding } from "../../lib/moderation/sanctions/load";
import { findPendingContentSubmission } from "../approvals/server/submissions";
import { CONTENT_PUBLIC_WRITE_ISSUE_CODES } from "../const";
import { ContentPublicWriteDenied } from "../errors";
import { parseContentId } from "../ids";
import { throwContentPublicWriteError } from "./public-write-routes";

/** The column naming a record's author, when it has one on its own table. */
const authorColumnOf = (
  definition: AnyContentTypeDefinition,
  columns: Record<string, PgColumn>,
): null | PgColumn => {
  const field =
    definition.publicWrite.ownerField ??
    (definition.search.enabled ? definition.search.authorField : null);

  return field ? (columns[field] ?? null) : null;
};

/**
 * Keeps the AdminCP from being a way around a sanction on staff. The AdminCP
 * has no approval queue, so what would need one is refused there: another
 * person publishes it. Records somebody else wrote are untouched; one without an
 * author counts as one's own, as nothing says otherwise.
 *
 * A new record that a sanction sent to review keeps waiting for another person
 * once the sanction is over, as in `decideContentSubmission`: its author cannot
 * publish it here either.
 *
 * Runs after the route's permission check. Requests of staff without a sanction
 * pass with one read, and publishing with two.
 */
export const contentAdminAuthorGuard =
  <TDefinition extends AnyContentTypeDefinition>(
    model: ContentModel<TDefinition>,
    action: "create" | "edit" | "publish",
  ): MiddlewareHandler =>
  async (c, next) => {
    const userId = c.get("admin")?.user.id;
    if (userId === undefined) {
      await next();

      return;
    }

    const { definition } = model;
    const refuse = (issue: "approvalRequired" | "postingRestricted"): never =>
      throwContentPublicWriteError(
        new ContentPublicWriteDenied({
          contentTypeId: definition.id,
          issue: CONTENT_PUBLIC_WRITE_ISSUE_CODES[issue],
          reason: "forbidden",
        }),
        {
          action: action === "create" ? "create" : "update",
          contentTypeId: definition.id,
        },
      );

    const id =
      action === "create"
        ? null
        : parseContentId(definition.idStrategy, c.req.param("id") ?? "");
    if (action === "publish" && id !== null) {
      const pending = await findPendingContentSubmission(
        c.get("db"),
        definition,
        id,
      );
      // A pending edit is no reason: publishing does not apply it.
      if (
        pending?.kind === "create" &&
        pending.authorId === userId &&
        pending.requirement !== null
      ) {
        refuse("approvalRequired");
      }
    }

    const standing = await contentAuthorStanding(c, userId);
    if (standing === "allowed") {
      await next();

      return;
    }

    if (action === "create") {
      if (standing === "refused") refuse("postingRestricted");
      // A new record is a draft wherever there are drafts.
      if (!definition.publication.enabled) refuse("approvalRequired");
      await next();

      return;
    }

    const columns = model.columns as Record<string, PgColumn>;
    const table: PgTable = model.table;
    const author = authorColumnOf(definition, columns);
    const [row] =
      id === null
        ? []
        : await c
            .get("db")
            .select({
              id: columns.id,
              ...(author ? { author } : {}),
              ...(definition.publication.enabled
                ? { status: columns.status }
                : {}),
            })
            .from(table)
            .where(eq(columns.id, id))
            .limit(1);
    const own = !author || row?.author === userId;
    if (row && own) {
      if (standing === "refused") refuse("postingRestricted");
      if (action === "publish" || row.status !== "draft") {
        refuse("approvalRequired");
      }
    }
    await next();
  };
