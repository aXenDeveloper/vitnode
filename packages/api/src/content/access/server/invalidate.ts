import type { Context } from "hono";

import type { AnyContentModel } from "../../server/model";
import type { ContentAccessFamily } from "./families";

import { describeError } from "../../../lib/error-details";
import { invalidatePageCacheTags } from "../../../page-cache/store.server";
import {
  contentAccessTag,
  contentContainerTag,
  contentDeliverySitemapTag,
  contentPublicListTag,
} from "../../cache";
import { logContentFailure } from "../../server/effects-log";
import { contentDefinitionOf } from "../../server/model";
import {
  bumpContentContainerGeneration,
  bumpContentPublicGeneration,
} from "../../server/public-cache";
import { forgetContentAccessActor } from "./actor";
import {
  forgetContentAccessAllowed,
  forgetContentAccessFamilyStates,
} from "./families";
import { contentAccessFamilyOf } from "./source";

/** Content models whose records live in `family`, directly or through a parent. */
export const contentModelsInAccessFamily = (
  c: Context,
  familyId: string,
): AnyContentModel[] =>
  ((c.get("core")?.contentModels ?? []) as { model: AnyContentModel }[])
    .map(entry => entry.model)
    .filter(model => contentAccessFamilyOf(c, model)?.id === familyId);

/** Drops this request's memoised access state after it changed some of it. */
export const forgetContentAccessState = (c: Context): void => {
  forgetContentAccessActor(c);
  forgetContentAccessFamilyStates(c);
  forgetContentAccessAllowed(c);
};

/** Logs that pages of a scope family stay cached. Never throws. */
export const logContentAccessPageCacheFailure = async (
  c: Context,
  familyId: string,
  error: unknown,
): Promise<void> => {
  await logContentFailure(
    c,
    `[page-cache] ${familyId}: cached pages could not be invalidated (${describeError(error)}). This server stops serving cached pages until they expire; other servers sharing the cache keep theirs.`,
  );
};

/**
 * Expires everything a family's rules or tree decide, after the change
 * committed: shared page-cache entries (hard, so a now-private page is never
 * served again), the cached public reads of every content type filed in it,
 * its container tree, and its sitemaps. Search needs nothing: results are
 * checked against the current rules on every query.
 *
 * A cache that can't be written is logged and skipped, because the change
 * already stands. With `strict` it throws instead, for work that is repeated
 * until it's done.
 */
export const expireContentAccessFamily = async (
  c: Context,
  family: Pick<ContentAccessFamily, "id" | "kind">,
  { strict = false }: { strict?: boolean } = {},
): Promise<void> => {
  forgetContentAccessState(c);
  const models = contentModelsInAccessFamily(c, family.id);
  const failureOf = async (work: Promise<void>): Promise<unknown> => {
    try {
      await work;

      return null;
    } catch (error) {
      if (strict) throw error;

      return error;
    }
  };

  const [pages, ...reads] = await Promise.all([
    invalidatePageCacheTags(
      [
        contentAccessTag(family.id),
        ...(family.kind === "container"
          ? [contentContainerTag(family.id)]
          : [contentPublicListTag(family.id)]),
        ...models.flatMap(model => [
          contentPublicListTag(contentDefinitionOf(model).id),
          contentDeliverySitemapTag(contentDefinitionOf(model).id),
        ]),
      ],
      { mode: "hard" },
    ),
    failureOf(
      family.kind === "container"
        ? bumpContentContainerGeneration(c, family.id, { strict: true })
        : bumpContentPublicGeneration(c, family.id),
    ),
    ...models.map(
      async model =>
        await failureOf(
          bumpContentPublicGeneration(c, contentDefinitionOf(model).id),
        ),
    ),
  ]);

  const failedRead = reads.find(error => error !== null);
  if (failedRead !== undefined) {
    await logContentFailure(
      c,
      `[content-public-cache] ${family.id}: cached public reads could not be expired (${describeError(failedRead)}). They are served until they expire.`,
    );
  }
  if (pages.status === "failed") {
    // It never throws by itself.
    if (strict) throw pages.error;
    await logContentAccessPageCacheFailure(c, family.id, pages.error);
  }
};
