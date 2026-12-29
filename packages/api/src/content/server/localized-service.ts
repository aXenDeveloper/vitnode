import type { Context } from "hono";

import type { ContentActor } from "../revisions";
import type {
  AnyContentTypeDefinition,
  ContentLocalizedValues,
  ContentSelect,
  ContentSharedValues,
  ContentTranslationRow,
} from "../types";
import type { ContentDatabase, ContentService } from "./service";
import type { ContentTranslationEditorialService } from "./translation-editorial-service";
import type { ContentTranslationModel } from "./translation-model";

import { contentTypeName } from "../admin/labels";
import { ContentEngineError } from "../errors";

export interface ContentLocalizedCreateInput<TDefinition> {
  /** Values for the base table. */
  shared: ContentSharedValues<TDefinition>;
  /** Values for the default-locale translation created alongside it. */
  translation: ContentLocalizedValues<TDefinition>;
}

export interface ContentLocalizedCreateOptions {
  actor?: ContentActor;
  /**
   * The locale the first translation is written in. Defaults to - and, today,
   * may only be - the content type's configured default locale.
   */
  locale?: string;
  /** Join an existing transaction instead of opening one. */
  tx?: ContentDatabase;
}

export interface ContentLocalizedCreateResult<TDefinition> {
  row: ContentSelect<TDefinition>;
  translation: ContentTranslationRow<TDefinition>;
}

export interface ContentLocalizedService<TDefinition> {
  create: (
    input: ContentLocalizedCreateInput<TDefinition>,
    options?: ContentLocalizedCreateOptions,
  ) => Promise<ContentLocalizedCreateResult<TDefinition>>;
}

/**
 * Builds the service that reads and writes a record with one language's translation. Plugins use the model's `localizedService` factory instead,
 * which passes the right tables and columns.
 */
export const createContentLocalizedService = <
  TDefinition extends AnyContentTypeDefinition,
>({
  c,
  definition,
  editorial,
  service,
  translations,
}: {
  c: Context;
  definition: TDefinition;

  editorial?: ContentTranslationEditorialService<TDefinition>;
  service: ContentService<TDefinition>;
  translations: ContentTranslationModel<TDefinition>;
}): ContentLocalizedService<TDefinition> => {
  const contentTypeId = definition.id;

  if (!definition.localization.enabled) {
    throw new ContentEngineError(
      "The localized service needs `localization: { defaultLocale }` on the content type.",
      { contentTypeId },
    );
  }

  const { defaultLocale } = definition.localization;

  return {
    create: async ({ shared, translation }, options = {}) => {
      const locale = options.locale ?? defaultLocale;

      // A record always starts in its default language, so the default
      // translation is always there and no later stage needs a special case.
      if (locale.toLowerCase() !== defaultLocale.toLowerCase()) {
        throw new ContentEngineError(
          `A ${contentTypeName(definition.id)} is created in its default locale "${defaultLocale}", not "${locale}". Create it first, then add the "${locale}" translation.`,
          { contentTypeId },
        );
      }

      const run = async (
        tx: ContentDatabase,
      ): Promise<ContentLocalizedCreateResult<TDefinition>> => {
        // Resolved inside the transaction, so a default language that was just
        // removed rolls the base insert back too.
        const language = await translations.resolveDefaultLanguage({ tx });

        const row = await service.create(shared, { tx });

        // Through the editorial layer when there is one and an actor, so the
        // default translation's first values have a revision. Same transaction
        // either way.
        if (editorial && options.actor) {
          const outcome = await editorial.create(
            row.id,
            language.locale,
            translation,
            { actor: options.actor, tx },
          );

          return { row, translation: outcome.row };
        }

        const created = await translations.create(
          row.id,
          language.locale,
          translation,
          { tx },
        );

        return { row, translation: created };
      };

      if (options.tx) return await run(options.tx);

      return await c.get("db").transaction(async tx => await run(tx));
    },
  };
};
