import { HTTPException } from "hono/http-exception";
import { ZodError } from "zod";

import type { ContentTranslationConflict } from "../conflicts";
import type { ContentId } from "../ids";

import {
  CONTENT_DELIVERY_CODES,
  CONTENT_TRANSLATION_CONFLICT_CODES,
  CONTENT_UNPROCESSABLE_CODES,
} from "../const";
import {
  ContentDefaultTranslationRequired,
  ContentDeliverySlugReserved,
  ContentInputError,
  ContentLanguageError,
  ContentRevisionNotRestorable,
  ContentTranslationExists,
  ContentTranslationItemMissing,
  ContentTranslationVersionConflict,
} from "../errors";
import { ContentFileReferenceError } from "./files";
import {
  contentDeliveryConflict,
  contentFileRejected,
  contentInvalidInput,
  contentUnprocessable,
  rethrowAsHttpError,
} from "./http-errors";

/** A structured 409, in the translation union. */
export const contentTranslationConflict = (
  body: ContentTranslationConflict,
): HTTPException =>
  new HTTPException(409, { res: Response.json(body, { status: 409 }) });

export const withTranslationHttpErrors = async <TResult>(
  action: "create" | "delete" | "read" | "update",
  run: () => Promise<TResult>,
  {
    contentTypeId,
    itemId,
    locale,
  }: {
    contentTypeId: string;
    /** Absent on a read, which has no row to attribute a constraint failure to. */
    itemId?: ContentId;
    locale?: string;
  },
): Promise<TResult> => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HTTPException) throw error;

    // Mapped here so the 422 body is produced whether or not the caller asked
    // for structured errors: a translation route's OpenAPI schema promises it.
    if (error instanceof ContentRevisionNotRestorable) {
      throw contentUnprocessable({
        code: CONTENT_UNPROCESSABLE_CODES.notRestorable,
        contentTypeId,
        fields: error.fields,
        revisionId: error.revisionId,
      });
    }

    if (error instanceof ContentTranslationVersionConflict) {
      throw contentTranslationConflict({
        code: CONTENT_TRANSLATION_CONFLICT_CODES.version,
        contentTypeId,
        currentVersion: error.currentVersion,
        expectedVersion: error.expectedVersion,
        itemId: error.itemId,
        locale: error.locale,
      });
    }

    if (error instanceof ContentDefaultTranslationRequired) {
      throw contentTranslationConflict({
        code: CONTENT_TRANSLATION_CONFLICT_CODES.defaultRequired,
        contentTypeId,
        itemId: error.itemId,
        locale: error.locale,
      });
    }

    if (error instanceof ContentTranslationExists) {
      throw contentTranslationConflict({
        code: CONTENT_TRANSLATION_CONFLICT_CODES.exists,
        contentTypeId,
        itemId: error.itemId,
        locale: error.locale,
      });
    }

    if (error instanceof ContentLanguageError) {
      // Missing is a 404 and disabled a 409: only the second is something an
      // admin can undo.
      if (error.reason === "missing") {
        throw new HTTPException(404, { message: error.message });
      }

      throw contentTranslationConflict({
        code: CONTENT_TRANSLATION_CONFLICT_CODES.languageDisabled,
        contentTypeId,
        locale: error.locale,
      });
    }

    if (error instanceof ContentTranslationItemMissing) {
      throw new HTTPException(404, { message: error.message });
    }

    // In the delivery union, not as `CONTENT_TRANSLATION_UNIQUE_CONFLICT`: a
    // unique clash means another record holds the address now, a reservation
    // that it used to and still redirects. Caught here because the fallthrough
    // below rewrites every 409 into the unique-clash arm.
    if (error instanceof ContentDeliverySlugReserved) {
      throw contentDeliveryConflict({
        code: CONTENT_DELIVERY_CODES.slugReserved,
        contentTypeId,
        locale: error.locale,
        slug: error.slug,
      });
    }

    // Ahead of the generic `ContentInputError` branch, as in the shared mapper:
    // the code and the field let a form point at the refused input. Only a
    // composite write reaches this, and it has to answer the same from either
    // mapper.
    if (error instanceof ContentFileReferenceError) {
      throw contentFileRejected({
        code: error.code,
        field: error.field,
        message: error.detail,
      });
    }

    // The message is written for the client, so it has to reach it.
    if (error instanceof ContentInputError) {
      throw new HTTPException(400, { message: error.message });
    }

    if (error instanceof ZodError) {
      throw contentInvalidInput(error, {
        contentTypeId,
        locale: locale ?? null,
      });
    }

    try {
      // The shared mapper has no `read`; a read never hits a constraint, so
      // only its generic paths are reachable.
      return rethrowAsHttpError(error, {
        action: action === "read" ? "update" : action,
        contentTypeId,
        itemId,
      });
    } catch (mapped) {
      // A slug taken in this language answers in the translation union with the
      // locale attached, not with the shared mapper's base 409.
      if (mapped instanceof HTTPException && mapped.status === 409) {
        throw contentTranslationConflict({
          code: CONTENT_TRANSLATION_CONFLICT_CODES.unique,
          contentTypeId,
          itemId: itemId ?? null,
          locale: locale ?? "",
        });
      }

      throw mapped;
    }
  }
};
