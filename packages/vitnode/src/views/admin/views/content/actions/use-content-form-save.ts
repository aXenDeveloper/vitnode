import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentVisibilityAction } from "@vitnode/api/content/visibility";

import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { buildFormSchemaFromSpec } from "@/content/admin/spec";

import { useDialog } from "@/components/ui/dialog";
import {
  contentFormValuesToPayload,
  contentTitleFromValues,
} from "@/content/admin/spec";

import type { ContentConflictState } from "./conflict-notice";
import type { ContentFormProps } from "./content-form";

import {
  applyContentTranslations,
  confirmContentTranslations,
  contentSharedChanged,
  contentTranslationDiff,
  splitIncompleteTranslations,
} from "../form/diff";
import { useContentFormNavigation } from "../form/navigation";
import { useContentFormTransport } from "../form/transport";
import { useInvalidateContentOptions } from "../lib/options-query";
import { useContentLive } from "../live/context";
import { useContentFormToasts } from "./use-content-form-toasts";
import { useContentFormVersion } from "./use-content-form-version";

type SavedListener = (saved: { itemId: ContentId }) => Promise<void> | void;

/**
 * Everything the form writes: the save itself, publishing and hiding, with the
 * versions, languages and conflicts they leave behind.
 */
export const useContentFormSave = ({
  canPublish,
  data,
  localized,
  onCreated,
  presentation,
  publication,
  singular,
  spec,
  title,
  translations: initialTranslations,
}: Pick<
  ContentFormProps,
  | "data"
  | "onCreated"
  | "presentation"
  | "publication"
  | "singular"
  | "spec"
  | "title"
> & {
  canPublish: boolean;
  localized: boolean;
  translations: NonNullable<ContentFormProps["translations"]>;
}) => {
  const t = useTranslations("core.content");
  const tErrors = useTranslations("core.global.errors");
  const { setOpen } = useDialog();
  const { refresh } = useContentFormNavigation();
  const transport = useContentFormTransport();
  const locale = useLocale();
  const invalidateOptions = useInvalidateContentOptions();
  const { showFailure, warnIncomplete } = useContentFormToasts(spec);
  const liveSession = useContentLive();
  const [conflict, setConflict] = React.useState<ContentConflictState | null>(
    null,
  );

  const serverHiddenAt: unknown = data?.hiddenAt ?? null;
  const [hidden, setHidden] = React.useState<{
    server: unknown;
    value: unknown;
  }>(() => ({ server: serverHiddenAt, value: serverHiddenAt }));
  if (hidden.server !== serverHiddenAt) {
    setHidden({ server: serverHiddenAt, value: serverHiddenAt });
  }

  const {
    expectedVersion,
    followOwnWrite,
    followServer,
    openedRow,
    serverVersion,
    setBase,
  } = useContentFormVersion(data);
  const [opened, setOpened] = React.useState(() => initialTranslations);
  const unconfirmedRef = React.useRef(false);

  const onReload = async () => {
    const { error, row, status } = await transport.reloadRow(
      spec.contentTypeId,
      data?.id ?? 0,
    );
    if (!row) {
      showFailure({ error, status });

      return;
    }

    setConflict({
      currentVersion: typeof row.version === "number" ? row.version : 0,
      latest: row,
    });
    const { version } = row;
    if (typeof version === "number") {
      setBase(current => ({ ...current, version }));
    }
  };

  const savedListenersRef = React.useRef(new Set<SavedListener>());
  const onSaved = React.useCallback((listener: SavedListener) => {
    savedListenersRef.current.add(listener);

    return () => {
      savedListenersRef.current.delete(listener);
    };
  }, []);
  const notifySaved = async (itemId: ContentId) => {
    await Promise.allSettled(
      [...savedListenersRef.current].map(
        async listener => await listener({ itemId }),
      ),
    );
  };

  const transition = async (action: "publish" | "unpublish") => {
    if (!data) return false;

    const mutation =
      action === "publish"
        ? await transport.publish(spec.contentTypeId, data.id)
        : await transport.unpublish(spec.contentTypeId, data.id);

    if (mutation.error !== undefined) {
      showFailure(mutation);

      return false;
    }

    followOwnWrite(mutation.version);
    // Publishing also transitions each language. Re-read its version before
    // saving, retaining the old guard wherever another writer changed text.
    if (localized) unconfirmedRef.current = true;

    await notifySaved(mutation.id ?? data.id);

    toast.success(t(`${action}.success`, { name: singular }), {
      description: title,
    });
    refresh();

    return true;
  };

  const visibilityTransition = async (action: ContentVisibilityAction) => {
    if (!data) return false;

    const mutation = await transport.setHidden(
      spec.contentTypeId,
      data.id,
      action,
      expectedVersion,
    );

    if (mutation.error !== undefined) {
      if (mutation.conflict?.code === "CONTENT_VERSION_CONFLICT") {
        setConflict({ currentVersion: mutation.conflict.currentVersion });

        return true;
      }

      showFailure(mutation);

      return false;
    }

    followOwnWrite(mutation.version);
    setHidden(current => ({
      ...current,
      value: action === "hide" ? new Date().toISOString() : null,
    }));

    toast.success(t(`${action}.success`, { name: singular }), {
      description: title,
    });
    refresh();

    return true;
  };

  const onSubmit: AutoFormOnSubmit<
    ReturnType<typeof buildFormSchemaFromSpec>
  > = async (submitted, _form, { intent }) => {
    const payload = contentFormValuesToPayload(spec, submitted);
    let stored = opened;
    if (data && unconfirmedRef.current) {
      const list = await transport.listTranslations(
        spec.contentTypeId,
        data.id,
      );
      if (list.error !== undefined) {
        showFailure({ error: list.error });

        return;
      }
      stored = confirmContentTranslations(opened, list.edges);
      unconfirmedRef.current = false;
      setOpened(stored);
    }
    const { incomplete, ready: translations } = localized
      ? splitIncompleteTranslations(
          spec,
          contentTranslationDiff(spec, submitted, stored),
        )
      : { incomplete: [], ready: [] };

    const savesShared = !localized || contentSharedChanged(openedRow, payload);
    const mutation = localized
      ? data
        ? await transport.editLocalized(
            spec.contentTypeId,
            data.id,
            savesShared ? payload : undefined,
            translations,
            expectedVersion,
          )
        : await transport.createLocalized(
            spec.contentTypeId,
            payload,
            translations,
          )
      : data
        ? await transport.edit(
            spec.contentTypeId,
            data.id,
            payload,
            expectedVersion,
          )
        : await transport.create(spec.contentTypeId, payload);

    if (mutation.error !== undefined) {
      if (mutation.conflict?.code === "CONTENT_VERSION_CONFLICT") {
        setConflict({ currentVersion: mutation.conflict.currentVersion });

        return;
      }

      if (mutation.translationConflict) {
        toast.error(tErrors("title"), {
          description: t("translations.errors.version_conflict"),
        });

        return;
      }

      showFailure(mutation);

      return;
    }

    const savedId = mutation.id ?? data?.id;
    // Also when no text changed: marking a translation as reviewed edits none.
    if (savedId !== undefined) await notifySaved(savedId);

    if (mutation.unchanged) {
      if (incomplete.length > 0) warnIncomplete(incomplete);
      else {
        toast.info(t("edit.unchanged"), {
          description: t("edit.unchanged_desc"),
        });
      }

      return;
    }

    const { version } = mutation;
    // A save of translations alone is not checked against the record's version,
    // so the one it answers with may be someone else's.
    if (version !== undefined && savesShared) {
      setBase(current => ({
        row: current.row && { ...current.row, ...payload },
        version,
      }));
    }

    invalidateOptions(spec.contentTypeId);
    await liveSession?.reloadDrafts();

    const toastTitle =
      contentTitleFromValues(spec, submitted, locale) ??
      title ??
      t("saved_desc");

    const published =
      !data &&
      intent === "publish" &&
      publication &&
      canPublish &&
      mutation.id !== undefined
        ? await transport.publish(spec.contentTypeId, mutation.id)
        : null;

    if (published?.error !== undefined) {
      toast.success(t("create.success", { name: singular }), {
        description: toastTitle,
      });
      showFailure(published);
    } else {
      toast.success(
        t(
          published
            ? "publish.success"
            : data
              ? "edit.success"
              : "create.success",
          { name: singular },
        ),
        { description: toastTitle },
      );
    }
    warnIncomplete(incomplete);

    if (presentation === "page") {
      if (!data && mutation.id !== undefined) {
        onCreated?.(mutation.id);

        return;
      }

      if (localized && data) {
        unconfirmedRef.current = mutation.translations === undefined;
        setOpened(
          mutation.translations ??
            applyContentTranslations(stored, translations, data.id),
        );
      }
      refresh();

      return;
    }

    setOpen?.(false);
    refresh();
  };

  return {
    conflict: {
      dismiss: () => {
        setConflict(null);
      },
      onReload,
      openedRow,
      state: conflict,
    },
    hiddenAt: hidden.value,
    onSaved,
    onSubmit,
    opened,
    transition: data ? transition : undefined,
    version: { follow: followServer, server: serverVersion },
    visibilityTransition: data ? visibilityTransition : undefined,
  };
};
