import type {
  ContentFileDescriptor,
  ContentFileFieldValue,
} from "@vitnode/api/content/files";
import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentVisibilityAction } from "@vitnode/api/content/visibility";

import { CONTENT_PERMISSIONS } from "@vitnode/api/content/const";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type {
  AnyFormFieldApi,
  ItemAutoFormComponentProps,
} from "@/components/form/auto-form";
import type {
  ContentFormFieldSpec,
  ContentFormSpec,
} from "@/content/admin/spec";
import type { ContentFormLayout } from "@/lib/plugin";

import { AutoForm, type AutoFormOnSubmit } from "@/components/form/auto-form";
import { MultiLangDefaultLanguageContext } from "@/components/form/fields/multi-lang-default-language";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { useDialog } from "@/components/ui/dialog";
import { useFormApi } from "@/components/ui/form";
import {
  lockedSlugLanguages,
  syncSlugFromSource,
} from "@/content/admin/slug-sync";
import {
  buildFormSchemaFromSpec,
  contentFormInitialValues,
  contentFormValuesToPayload,
  contentLocalizedFieldNames,
  contentTitleFromValues,
} from "@/content/admin/spec";
import { uploadContentFile } from "@/content/admin/upload";
import { useLastPresent } from "@/hooks/use-last-present";

import type {
  ContentMutationResult,
  TranslationRow,
} from "../content-mutation";
import type { ContentFormHeaderValue } from "../form/context";
import type { ContentFormSkeletonOverrides } from "../form/skeleton";
import type { ContentOptionsLoader } from "../lib/field-component";
import type { ContentLiveFormState } from "../live/root";
import type { ContentConflictState } from "./conflict-notice";

import { ContentFormProvider } from "../form/context";
import {
  contentSharedChanged,
  contentTranslationDiff,
  type IncompleteContentTranslation,
  missingContentCollections,
  splitIncompleteTranslations,
} from "../form/diff";
import { ContentFormHeader } from "../form/layout-primitives";
import { useContentFormNavigation } from "../form/navigation";
import { ContentFormPublication } from "../form/publication-status";
import { ContentFormSections } from "../form/sections";
import {
  ContentFormSkeleton,
  contentSpecSkeletonShape,
} from "../form/skeleton";
import { useContentFormTransport } from "../form/transport";
import { ContentFormHiddenNotice } from "../form/visibility";
import { ContentField } from "../lib/field-component";
import {
  type ContentInvalidField,
  contentInvalidFields,
} from "../lib/invalid-input";
import { contentErrorKey } from "../lib/mutation-feedback";
import { useInvalidateContentOptions } from "../lib/options-query";
import { useContentLive } from "../live/context";
import { ContentLiveField } from "../live/field";
import { ContentLivePresence } from "../live/presence";
import { ContentLiveRoot } from "../live/root";
import { ContentLiveStatus } from "../live/status";
import { overlayContentDrafts } from "../live/values";
import { ConflictNotice } from "./conflict-notice";

export interface ContentFormProps {
  data?: Record<string, unknown> & { id: ContentId };
  fieldOverrides?: Record<
    string,
    (props: ItemAutoFormComponentProps) => React.ReactNode
  >;
  fieldSkeletons?: ContentFormSkeletonOverrides;
  header?: ContentFormHeaderValue;
  layout?: ContentFormLayout;
  onCreated?: (id: ContentId) => void;
  presentation?: "dialog" | "page";
  publication?: boolean;
  singular: string;
  spec: ContentFormSpec;
  title?: string;
  translations?: readonly TranslationRow[];
  visibility?: boolean;
}

interface ContentSlugTarget {
  /** Languages whose slug is already saved, so the title no longer moves it. */
  locked: ReadonlySet<string>;
  spec: ContentFormFieldSpec;
}

/**
 * Hands a slug's source field (a title, a name) an `onChange` that also fills
 * in the slugs derived from it - see `syncSlugFromSource` for when one moves.
 */
const ContentSlugSource = ({
  children,
  field,
  localized,
  targets,
}: {
  children: (field: AnyFormFieldApi) => React.ReactNode;
  field: AnyFormFieldApi;
  localized: boolean;
  targets: readonly ContentSlugTarget[];
}) => {
  const { form } = useFormApi();

  const onChange: AnyFormFieldApi["onChange"] = change => {
    const after: unknown =
      change !== null && typeof change === "object" && "target" in change
        ? (change as { target: { value?: unknown } }).target.value
        : change;

    for (const target of targets) {
      const next = syncSlugFromSource({
        after,
        before: field.value,
        locked: target.locked,
        localized,
        maxLength: target.spec.maxLength,
        slug: form.getFieldValue(target.spec.name),
      });
      if (next !== undefined) form.setFieldValue(target.spec.name, next);
    }

    field.onChange(change);
  };

  return <>{children({ ...field, onChange })}</>;
};

export const ContentForm = ({
  data,
  fieldSkeletons,
  spec,
  translations,
  ...props
}: ContentFormProps) => {
  const transport = useContentFormTransport();
  const localized = spec.defaultLocale !== null;
  const [loaded, setLoaded] = React.useState<null | readonly TranslationRow[]>(
    translations ?? (localized && data ? null : []),
  );
  const [reloaded, setReloaded] = React.useState<null | {
    for: NonNullable<ContentFormProps["data"]>;
    row: NonNullable<ContentFormProps["data"]>;
  }>(null);
  const row: ContentFormProps["data"] =
    data === undefined || missingContentCollections(spec, data).length === 0
      ? data
      : reloaded?.for === data
        ? reloaded.row
        : undefined;

  const contentTypeId = spec.contentTypeId;
  const itemId = data?.id;
  const pendingRow = data !== undefined && row === undefined;

  React.useEffect(() => {
    if (loaded !== null || itemId === undefined) return;

    let active = true;

    void transport.listTranslations(contentTypeId, itemId).then(({ edges }) => {
      if (active) setLoaded(edges);
    });

    return () => {
      active = false;
    };
  }, [contentTypeId, itemId, loaded, transport]);

  React.useEffect(() => {
    if (!pendingRow || data === undefined) return;

    let active = true;

    void transport.reloadRow(contentTypeId, data.id).then(({ row: fresh }) => {
      if (active) {
        setReloaded({ for: data, row: fresh ? { ...data, ...fresh } : data });
      }
    });

    return () => {
      active = false;
    };
  }, [contentTypeId, data, pendingRow, transport]);

  const skeleton = (
    <ContentFormSkeleton
      contentTypeId={spec.contentTypeId}
      header={props.presentation === "page" ? props.header : undefined}
      layout={props.layout}
      mode={data ? "edit" : "create"}
      pluginId={spec.pluginId}
      publication={props.publication}
      shape={contentSpecSkeletonShape(spec, fieldSkeletons)}
      singular={props.singular}
      title={props.title}
    />
  );

  if (loaded === null || pendingRow) return skeleton;

  if (row && spec.liveEditing) {
    return (
      <ContentLiveRoot
        data={row}
        fallback={skeleton}
        spec={spec}
        translations={loaded}
      >
        {live => (
          <ContentFormFields
            data={live.row}
            live={live}
            spec={spec}
            translations={live.translations}
            {...props}
          />
        )}
      </ContentLiveRoot>
    );
  }

  return (
    <ContentFormFields
      data={row}
      spec={spec}
      translations={loaded}
      {...props}
    />
  );
};

const ContentFormFields = ({
  data,
  fieldOverrides = {},
  header,
  layout,
  live,
  onCreated,
  presentation = "dialog",
  publication = false,
  singular,
  spec,
  title,
  translations = [],
  visibility = false,
}: ContentFormProps & {
  live?: ContentLiveFormState;
}) => {
  const t = useTranslations("core.content");
  const tErrors = useTranslations("core.global.errors");
  const tContentErrors = useTranslations("core.content.errors");
  const { setOpen } = useDialog();
  const { refresh } = useContentFormNavigation();
  const transport = useContentFormTransport();
  const locale = useLocale();
  const invalidateOptions = useInvalidateContentOptions();

  const languages = new Intl.DisplayNames([locale], { type: "language" });
  const conjunction = new Intl.ListFormat(locale, { type: "conjunction" });
  const languageName = (code: string) =>
    languages.of(code) ?? code.toUpperCase();
  const formatList = (items: string[]) => conjunction.format(items);

  const describeFailure = (failure: ContentMutationResult): string => {
    const errorKey = contentErrorKey(failure.status, failure);
    const fallback = errorKey
      ? tContentErrors(errorKey)
      : tErrors("internal_server_error");
    if (!failure.invalid) return fallback;

    const { invalid, required } = contentInvalidFields(spec, failure.invalid);
    const named = (fields: ContentInvalidField[]) =>
      formatList(
        fields.map(field =>
          field.locale === null
            ? field.label
            : tContentErrors("field_in_language", {
                field: field.label,
                language: languageName(field.locale),
              }),
        ),
      );

    const sentences = [
      required.length > 0
        ? tContentErrors("missing_fields", { fields: named(required) })
        : null,
      invalid.length > 0
        ? tContentErrors("invalid_fields", { fields: named(invalid) })
        : null,
    ].filter(sentence => sentence !== null);

    return sentences.length > 0 ? sentences.join(" ") : fallback;
  };
  const liveSession = useContentLive();
  const canPublish = useAdminStaffPermission({
    module: spec.permissionModule,
    permission: CONTENT_PERMISSIONS.publish,
    plugin: spec.pluginId,
  });
  const canHide = useAdminStaffPermission({
    module: spec.permissionModule,
    permission: CONTENT_PERMISSIONS.hide,
    plugin: spec.pluginId,
  });
  const [conflict, setConflict] = React.useState<ContentConflictState | null>(
    null,
  );
  const shownConflict = useLastPresent(conflict);

  const serverHiddenAt: unknown = data?.hiddenAt ?? null;
  const [hidden, setHidden] = React.useState<{
    server: unknown;
    value: unknown;
  }>(() => ({ server: serverHiddenAt, value: serverHiddenAt }));
  if (hidden.server !== serverHiddenAt) {
    setHidden({ server: serverHiddenAt, value: serverHiddenAt });
  }

  const files = data?.files as
    | Record<string, ContentFileFieldValue>
    | undefined;
  const [uploadedFiles, setUploadedFiles] = React.useState<
    ContentFileDescriptor[]
  >([]);
  const userFieldNames = React.useMemo(
    () =>
      spec.fields
        .filter(fieldSpec => fieldSpec.kind === "user")
        .map(fieldSpec => fieldSpec.name),
    [spec],
  );

  const localizedFields = React.useMemo(
    () => contentLocalizedFieldNames(spec),
    [spec],
  );
  const localized = localizedFields.length > 0;

  const [expectedVersion, setExpectedVersion] = React.useState(() =>
    typeof data?.version === "number" ? data.version : undefined,
  );
  const serverVersion =
    typeof data?.version === "number" ? data.version : undefined;
  if (
    serverVersion !== undefined &&
    expectedVersion !== undefined &&
    serverVersion > expectedVersion
  ) {
    setExpectedVersion(serverVersion);
  }

  const [opened, setOpened] = React.useState(() => translations);

  const drafts = live?.drafts ?? null;
  const draftLabels = live?.labels;
  const values = React.useMemo(() => {
    if (!data || !drafts) return contentFormInitialValues(spec, data, opened);

    const overlaid = overlayContentDrafts(data, opened, drafts, draftLabels);

    return contentFormInitialValues(spec, overlaid.data, overlaid.translations);
  }, [spec, data, opened, drafts, draftLabels]);

  const formSchema = React.useMemo(
    () => buildFormSchemaFromSpec(spec, values),
    [spec, values],
  );

  // A slug follows its source field while the author types, except in the
  // languages it is already saved in - an edit never moves a live address.
  const slugTargets = React.useMemo(() => {
    const bySource = new Map<string, ContentSlugTarget[]>();
    for (const fieldSpec of spec.fields) {
      if (fieldSpec.kind !== "slug" || fieldSpec.slugSource === undefined) {
        continue;
      }

      const source = spec.fields.find(
        item => item.name === fieldSpec.slugSource,
      );
      if (!source || source.localized !== fieldSpec.localized) continue;

      bySource.set(fieldSpec.slugSource, [
        ...(bySource.get(fieldSpec.slugSource) ?? []),
        {
          locked: data
            ? lockedSlugLanguages(
                values?.[fieldSpec.name],
                fieldSpec.localized === true,
              )
            : new Set(),
          spec: fieldSpec,
        },
      ]);
    }

    return bySource;
  }, [spec, data, values]);

  const loadOptions = React.useCallback<ContentOptionsLoader>(
    async ({ field, ids, search }) =>
      await transport.loadOptions(spec.contentTypeId, field, search, ids),
    [spec.contentTypeId, transport],
  );

  const onReload = async () => {
    const { row } = await transport.reloadRow(
      spec.contentTypeId,
      data?.id ?? 0,
    );
    if (!row) return;

    setConflict({
      currentVersion: typeof row.version === "number" ? row.version : 0,
      latest: row,
    });
    if (typeof row.version === "number") setExpectedVersion(row.version);
  };

  const translationPayload = (submitted: Record<string, unknown>) =>
    splitIncompleteTranslations(
      spec,
      contentTranslationDiff(spec, submitted, opened),
    );

  const warnIncomplete = (incomplete: IncompleteContentTranslation[]) => {
    for (const translation of incomplete) {
      toast.warning(
        t("translations.incomplete.title", {
          language: languageName(translation.locale),
        }),
        {
          description: t("translations.incomplete.desc", {
            fields: formatList(translation.missing),
          }),
        },
      );
    }
  };

  const transition = async (action: "publish" | "unpublish") => {
    if (!data) return false;

    const mutation =
      action === "publish"
        ? await transport.publish(spec.contentTypeId, data.id)
        : await transport.unpublish(spec.contentTypeId, data.id);

    if (mutation.error !== undefined) {
      toast.error(tErrors("title"), {
        description: describeFailure(mutation),
      });

      return false;
    }

    if (mutation.version !== undefined) setExpectedVersion(mutation.version);

    const savedId = mutation.id ?? data?.id;
    if (savedId !== undefined) {
      await Promise.allSettled(
        [...savedListenersRef.current].map(async listener => {
          await listener({ itemId: savedId });
        }),
      );
    }

    toast.success(t(`${action}.success`, { name: singular }), {
      description: title,
    });
    refresh();

    return true;
  };

  const savedListenersRef = React.useRef(
    new Set<(saved: { itemId: ContentId }) => Promise<void> | void>(),
  );
  const onSaved = React.useCallback(
    (listener: (saved: { itemId: ContentId }) => Promise<void> | void) => {
      savedListenersRef.current.add(listener);

      return () => {
        savedListenersRef.current.delete(listener);
      };
    },
    [],
  );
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

      toast.error(tErrors("title"), {
        description: describeFailure(mutation),
      });

      return false;
    }

    if (mutation.version !== undefined) setExpectedVersion(mutation.version);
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

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    submitted,
    _form,
    { intent },
  ) => {
    const payload = contentFormValuesToPayload(spec, submitted);
    const { incomplete, ready: translations } = localized
      ? translationPayload(submitted)
      : { incomplete: [], ready: [] };

    const mutation = localized
      ? data
        ? await transport.editLocalized(
            spec.contentTypeId,
            data.id,
            contentSharedChanged(data, payload) ? payload : undefined,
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

      toast.error(tErrors("title"), {
        description: describeFailure(mutation),
      });

      return;
    }

    if (mutation.unchanged) {
      if (incomplete.length > 0) warnIncomplete(incomplete);
      else {
        toast.info(t("edit.unchanged"), {
          description: t("edit.unchanged_desc"),
        });
      }

      return;
    }

    if (mutation.version !== undefined) setExpectedVersion(mutation.version);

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
      toast.error(tErrors("title"), {
        description: describeFailure(published),
      });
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

      setOpened(mutation.translations ?? opened);
      refresh();

      return;
    }

    setOpen?.(false);
    refresh();
  };

  const fields = spec.fields.map(
    (
      fieldSpec,
    ): {
      component: (props: ItemAutoFormComponentProps) => React.ReactNode;
      id: string;
    } => ({
      id: fieldSpec.name,

      // MUST NOT be async: `AutoForm` calls this to get an element, and an
      // async function hands it a fresh Promise every render - React 19
      // suspends on promise children, so the dialog spins forever.
      component: props => {
        const Override = fieldOverrides[fieldSpec.name];
        const render = (field: AnyFormFieldApi) =>
          Override ? (
            <Override
              {...props}
              field={field}
              multiLang={fieldSpec.localized === true}
            />
          ) : (
            <ContentField
              files={files}
              loadOptions={loadOptions}
              spec={fieldSpec}
              uploadFile={async ({ field: name, file }) => {
                const uploaded = await uploadContentFile({
                  field: name,
                  file,
                  spec,
                });
                setUploadedFiles(current => [...current, uploaded]);

                return uploaded;
              }}
              {...props}
              field={field}
            />
          );
        const slugs = slugTargets.get(fieldSpec.name);

        // The live field keeps the untouched `field`: a value another editor
        // typed arrives through it and must not re-derive anything here.
        return (
          <ContentLiveField field={props.field} fieldSpec={fieldSpec}>
            {slugs ? (
              <ContentSlugSource
                field={props.field}
                localized={fieldSpec.localized === true}
                targets={slugs}
              >
                {render}
              </ContentSlugSource>
            ) : (
              render(props.field)
            )}
          </ContentLiveField>
        );
      },
    }),
  );

  const Layout = layout;
  const sections = Layout ? [] : spec.sections;

  return (
    <>
      {shownConflict && data ? (
        <ConflictNotice
          conflict={shownConflict}
          name={singular}
          onDismiss={() => setConflict(null)}
          onReload={onReload}
          open={conflict !== null}
          opened={data}
          spec={spec}
        />
      ) : null}

      <MultiLangDefaultLanguageContext value={spec.defaultLocale}>
        <AutoForm
          fields={fields}
          formSchema={formSchema}
          layout={renderedFields => (
            <ContentFormProvider
              value={{
                defaultLocale: spec.defaultLocale,
                fieldNames: spec.fields.map(field => field.name),
                fields: renderedFields,
                files,
                header: presentation === "page" ? header : undefined,
                localizedFieldNames: localizedFields,
                mode: data ? "edit" : "create",
                onSaved,
                publication: {
                  canPublish,
                  enabled: publication,
                  publishedAt: data?.publishedAt,
                  status: data?.status,
                  transition: data ? transition : undefined,
                },
                singular,
                title,
                translations: opened.map(row => ({
                  locale: row.locale,
                  status: row.status,
                  updatedAt: row.updatedAt,
                })),
                uploadedFiles,
                userFieldNames,
                visibility: {
                  canHide,
                  enabled: visibility,
                  hiddenAt: hidden.value,
                  transition: data ? visibilityTransition : undefined,
                },
              }}
            >
              {Layout ? (
                <Layout
                  contentTypeId={spec.contentTypeId}
                  itemId={data?.id}
                  mode={data ? "edit" : "create"}
                  pluginId={spec.pluginId}
                  publication={publication}
                  singular={singular}
                  title={title}
                />
              ) : (
                <>
                  <ContentFormHeader />
                  {presentation === "page" || !live ? null : (
                    <div className="flex flex-wrap items-center gap-3">
                      <ContentLivePresence />
                      <ContentLiveStatus />
                    </div>
                  )}

                  {publication && data ? (
                    <div className="flex flex-col gap-2">
                      <ContentFormPublication
                        hiddenAt={visibility ? hidden.value : undefined}
                        publishedAt={data.publishedAt}
                        status={data.status}
                      />
                      <ContentFormHiddenNotice />
                    </div>
                  ) : null}

                  <ContentFormSections sections={sections} />
                </>
              )}
            </ContentFormProvider>
          )}
          onSubmit={onSubmit}
        />
      </MultiLangDefaultLanguageContext>
    </>
  );
};
