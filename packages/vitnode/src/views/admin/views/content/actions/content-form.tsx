import type {
  ContentFileDescriptor,
  ContentFileFieldValue,
} from "@vitnode/api/content/files";
import type { ContentId } from "@vitnode/api/content/ids";

import { useSelector } from "@tanstack/react-form";
import { CONTENT_PERMISSIONS } from "@vitnode/api/content/const";
import React from "react";

import type {
  AnyFormFieldApi,
  ItemAutoFormComponentProps,
} from "@/components/form/auto-form";
import type { ContentFormSpec } from "@/content/admin/spec";
import type { ContentFormLayout } from "@/lib/plugin";

import { AutoForm } from "@/components/form/auto-form";
import { MultiLangDefaultLanguageContext } from "@/components/form/fields/multi-lang-default-language";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { useFormApi } from "@/components/ui/form";
import {
  buildFormSchemaFromSpec,
  contentFormInitialValues,
  contentLocalizedFieldNames,
} from "@/content/admin/spec";
import { uploadContentFile } from "@/content/admin/upload";
import { useLastPresent } from "@/hooks/use-last-present";

import type { TranslationRow } from "../content-mutation";
import type { ContentFormHeaderValue } from "../form/context";
import type { ContentFormSkeletonOverrides } from "../form/skeleton";
import type { ContentOptionsLoader } from "../lib/field-component";
import type { ContentLiveFormState } from "../live/root";

import { AutomationPanel } from "../automation-panel";
import { ContentFormProvider } from "../form/context";
import { ContentFormHeader } from "../form/layout-primitives";
import { ContentFormPublication } from "../form/publication-status";
import { ContentFormSections } from "../form/sections";
import {
  ContentFormSkeleton,
  contentSpecSkeletonShape,
} from "../form/skeleton";
import { ContentTranslationsError } from "../form/translations-error";
import { useContentFormTransport } from "../form/transport";
import { ContentFormHiddenNotice } from "../form/visibility";
import { ContentField } from "../lib/field-component";
import { ContentLiveField } from "../live/field";
import { ContentLivePresence } from "../live/presence";
import { ContentLiveRoot } from "../live/root";
import { ContentLiveStatus } from "../live/status";
import { overlayContentDrafts } from "../live/values";
import { WorkflowPanel } from "../workflow-panel";
import { ConflictNotice } from "./conflict-notice";
import { ContentSlugSource, contentSlugTargets } from "./slug-source";
import { useContentFormRows } from "./use-content-form-rows";
import { useContentFormSave } from "./use-content-form-save";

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

/**
 * Moves the version a save is checked against to a refetched row's, but only
 * while the form is untouched: a touched form keeps its old values, so its save
 * has to conflict with the one that came in between.
 */
const ContentFormVersionSync = ({
  onFollow,
  version,
}: {
  onFollow: () => void;
  version: number | undefined;
}) => {
  const { form } = useFormApi();
  const isTouched = useSelector(form.store, state => state.isTouched);
  const follow = React.useEffectEvent(onFollow);

  React.useEffect(() => {
    if (!isTouched) follow();
  }, [isTouched, version]);

  return null;
};

export const ContentForm = ({
  data,
  fieldSkeletons,
  spec,
  translations,
  ...props
}: ContentFormProps) => {
  const { hasFailed, isRetrying, loaded, retry } = useContentFormRows({
    data,
    spec,
    translations,
  });

  if (hasFailed) {
    return <ContentTranslationsError isRetrying={isRetrying} onRetry={retry} />;
  }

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

  if (loaded === null) return skeleton;

  const { row } = loaded;

  if (row && spec.liveEditing) {
    return (
      <ContentLiveRoot
        data={row}
        fallback={skeleton}
        spec={spec}
        translations={loaded.translations}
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
      translations={loaded.translations}
      {...props}
    />
  );
};

/** The form of a content type without a layout of its own. */
const ContentFormDefaultLayout = ({
  data,
  hiddenAt,
  isLiveDialog,
  publication,
  spec,
}: Pick<ContentFormProps, "data" | "publication" | "spec"> & {
  /** `undefined` when the content type can't hide its records. */
  hiddenAt: unknown;
  /** A page shows who is editing in its header; a dialog has no such place. */
  isLiveDialog: boolean;
}) => (
  <>
    <ContentFormHeader />
    {isLiveDialog ? (
      <div className="flex flex-wrap items-center gap-3">
        <ContentLivePresence />
        <ContentLiveStatus />
      </div>
    ) : null}

    {publication && data ? (
      <div className="flex flex-col gap-2">
        <ContentFormPublication
          hiddenAt={hiddenAt}
          publishedAt={data.publishedAt}
          status={data.status}
        />
        <ContentFormHiddenNotice />
      </div>
    ) : null}

    <ContentFormSections sections={spec.sections} />
  </>
);

const ContentFormFields = ({
  data,
  fieldOverrides = {},
  header,
  layout: Layout,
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
  const transport = useContentFormTransport();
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

  const save = useContentFormSave({
    canPublish,
    data,
    localized: localizedFields.length > 0,
    onCreated,
    presentation,
    publication,
    singular,
    spec,
    title,
    translations,
  });
  const { conflict, hiddenAt, opened } = save;
  const shownConflict = useLastPresent(conflict.state);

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

  const slugTargets = React.useMemo(
    () => contentSlugTargets({ isSaved: data !== undefined, spec, values }),
    [spec, data, values],
  );

  const loadOptions = React.useCallback<ContentOptionsLoader>(
    async ({ field, ids, search }) =>
      await transport.loadOptions(spec.contentTypeId, field, search, ids),
    [spec.contentTypeId, transport],
  );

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

  return (
    <>
      {shownConflict && conflict.openedRow ? (
        <ConflictNotice
          conflict={shownConflict}
          name={singular}
          onDismiss={conflict.dismiss}
          onReload={conflict.onReload}
          open={conflict.state !== null}
          opened={conflict.openedRow}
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
                onSaved: save.onSaved,
                publication: {
                  canPublish,
                  enabled: publication,
                  publishedAt: data?.publishedAt,
                  status: data?.status,
                  transition: save.transition,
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
                  hiddenAt,
                  transition: save.visibilityTransition,
                },
              }}
            >
              {data && spec.automations && canPublish ? (
                <AutomationPanel itemId={data.id} target={spec} />
              ) : null}
              <ContentFormVersionSync
                onFollow={save.version.follow}
                version={save.version.server}
              />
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
                <ContentFormDefaultLayout
                  data={data}
                  hiddenAt={visibility ? hiddenAt : undefined}
                  isLiveDialog={presentation !== "page" && live !== undefined}
                  publication={publication}
                  spec={spec}
                />
              )}
              {data && spec.workflow ? (
                <WorkflowPanel
                  itemId={data.id}
                  target={spec}
                  workflow={spec.workflow}
                />
              ) : null}
            </ContentFormProvider>
          )}
          onSubmit={save.onSubmit}
        />
      </MultiLangDefaultLanguageContext>
    </>
  );
};
