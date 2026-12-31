import type {
  ContentFileDescriptor,
  ContentFileFieldValue,
} from "@vitnode/api/content/files";
import type { ContentId } from "@vitnode/api/content/ids";

import { getBy, useSelector } from "@tanstack/react-form";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";
import type { ContentFormFieldSpec } from "@/content/admin/spec";

import { AiFieldAssist } from "@/components/ai/ai-field-assist";
import { AutoFormCombobox } from "@/components/form/fields/combobox";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormFile } from "@/components/form/fields/file";
import { AutoFormFiles } from "@/components/form/fields/files";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormNullableNumber } from "@/components/form/fields/nullable-number";
import { AutoFormNumber } from "@/components/form/fields/number";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormSelect } from "@/components/form/fields/select";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { useFormApi } from "@/components/ui/form";

import { ContentFormFieldSkeleton } from "../form/skeleton";
import { ContentContainerField } from "./container-field";
import { ContentGroupField } from "./group-field";
import { ContentOptionSwatch } from "./option-swatch";
import { contentOptionsQueryKey } from "./options-query";
import { ContentRelationSetField } from "./relation-set-field";
import { ContentRepeatableField } from "./repeatable-field";
import { ContentUserField } from "./user-field";
import { ContentUserSetField } from "./user-set-field";

export interface ContentOption {
  avatarColor?: string;
  color?: string;
  label: string;
  nameCode?: string;
  value: string;
}

export type ContentOptionsLoader = (args: {
  field: string;
  ids?: ContentId[];
  search: string;
}) => Promise<ContentOption[]>;

export interface ContentFieldProps extends ItemAutoFormComponentProps {
  files?: Record<string, ContentFileFieldValue>;
  loadOptions: ContentOptionsLoader;
  spec: ContentFormFieldSpec;
  uploadFile?: (args: {
    field: string;
    file: File;
  }) => Promise<ContentFileDescriptor>;
}

/** The `files` entry of one field, narrowed to the arity that field has. */
const fileValue = (
  files: Record<string, ContentFileFieldValue> | undefined,
  name: string,
): ContentFileDescriptor | null => {
  const value = files?.[name];

  return value === undefined || Array.isArray(value) ? null : value;
};

const fileList = (
  files: Record<string, ContentFileFieldValue> | undefined,
  name: string,
): ContentFileDescriptor[] => {
  const value = files?.[name];

  return Array.isArray(value) ? value : [];
};

const AutoFormEditor = React.lazy(async () =>
  import("@/components/form/fields/editor").then(module => ({
    default: module.AutoFormEditor,
  })),
);

type ContentKindFieldProps = ItemAutoFormComponentProps & {
  spec: ContentFormFieldSpec;
};

const ContentEnumField = ({ spec, ...props }: ContentKindFieldProps) => {
  const t = useTranslations("core.content.form");
  const labels = spec.options ?? [];

  return spec.display === "radio" ? (
    <AutoFormRadioGroup label={spec.label} labels={labels} {...props} />
  ) : (
    <AutoFormSelect
      label={spec.label}
      labels={labels}
      placeholder={t("relation.placeholder")}
      {...props}
    />
  );
};

const ContentFileField = ({
  files,
  spec,
  uploadFile,
  ...props
}: ContentKindFieldProps & Pick<ContentFieldProps, "files" | "uploadFile">) => {
  const t = useTranslations("core.content.form");
  const upload = async (file: File) =>
    uploadFile
      ? await uploadFile({ field: spec.name, file })
      : Promise.reject(new Error(t("file.unavailable")));

  if (spec.multiple) {
    return (
      <AutoFormFiles
        allowedExtensions={spec.allowedExtensions}
        allowedMimeTypes={spec.allowedMimeTypes}
        files={fileList(files, spec.name)}
        label={spec.label}
        maxBytes={spec.maxBytes ?? 0}
        maxItems={spec.maxItems ?? 0}
        minItems={spec.minItems}
        onUpload={upload}
        ordered={spec.ordered !== false}
        {...props}
      />
    );
  }

  return (
    <AutoFormFile
      allowedExtensions={spec.allowedExtensions}
      allowedMimeTypes={spec.allowedMimeTypes}
      file={fileValue(files, spec.name)}
      label={spec.label}
      maxBytes={spec.maxBytes ?? 0}
      onUpload={upload}
      {...props}
    />
  );
};

const ContentNumberField = ({ spec, ...props }: ContentKindFieldProps) => {
  const t = useTranslations("core.content.form");

  return spec.nullable ? (
    <AutoFormNullableNumber
      label={spec.label}
      max={spec.max}
      min={spec.min}
      toggleLabel={t("container.none")}
      {...props}
    />
  ) : (
    <AutoFormNumber
      label={spec.label}
      max={spec.max}
      min={spec.min}
      step={spec.integer ? 1 : "any"}
      {...props}
    />
  );
};

const ContentRelationField = ({
  loadOptions,
  spec,
  ...props
}: ContentKindFieldProps & Pick<ContentFieldProps, "loadOptions">) => {
  const t = useTranslations("core.content.form");
  // A picker's labels are read in the administrator's language - see
  // `contentOptionsQueryKey` for why that has to be part of the cache key.
  const locale = useLocale();

  if (spec.multiple) {
    return (
      <ContentRelationSetField
        loadOptions={loadOptions}
        spec={spec}
        {...props}
      />
    );
  }

  return (
    <AutoFormCombobox
      fetchData={async ({ search }) =>
        await loadOptions({ field: spec.name, search })
      }
      id={`content-${spec.name}`}
      label={spec.label}
      placeholder={t("relation.placeholder")}
      queryKey={contentOptionsQueryKey(spec, locale)}
      renderItem={item => <ContentOptionSwatch option={item} />}
      searchPlaceholder={t("relation.search_placeholder")}
      showClear={spec.nullable}
      {...props}
    />
  );
};

const ContentMemberField = (
  props: ContentKindFieldProps & Pick<ContentFieldProps, "loadOptions">,
) =>
  props.spec.multiple ? (
    <ContentUserSetField {...props} />
  ) : (
    <ContentUserField {...props} />
  );

const ContentRichTextField = ({ spec, ...props }: ContentKindFieldProps) => (
  <React.Suspense fallback={<ContentFormFieldSkeleton control="editor" />}>
    <AutoFormEditor
      format="json"
      label={spec.label}
      multiLang={spec.localized === true}
      uploads={
        spec.uploads
          ? {
              contentType: spec.uploadsFor,
              files: spec.uploads.files,
              session: "admin",
              videos: spec.uploads.videos,
            }
          : undefined
      }
      {...props}
    />
  </React.Suspense>
);

const ContentTextField = ({
  multiline = false,
  spec,
  ...props
}: ContentKindFieldProps & { multiline?: boolean }) => {
  const multiLang = spec.localized === true;
  const aiAssist = spec.ai ? (
    <AiFieldAssist ai={spec.ai} fieldName={spec.name} multiLang={multiLang} />
  ) : undefined;

  if (multiline) {
    return (
      <AutoFormTextarea
        label={spec.label}
        labelRight={aiAssist}
        multiLang={multiLang}
        rows={5}
        {...props}
      />
    );
  }

  return (
    <AutoFormInput
      label={spec.label}
      labelRight={aiAssist}
      multiLang={multiLang}
      {...props}
    />
  );
};

/** Renders `children` only while the form's `field` equals `equals`. */
const VisibleWhen = ({
  children,
  equals,
  field,
}: {
  children: React.ReactNode;
  equals: boolean | null | number | string;
  field: string;
}) => {
  const { form } = useFormApi();
  const visible = useSelector(
    form.store,
    state => (getBy(state.values, field) ?? null) === equals,
  );

  return visible ? <>{children}</> : null;
};

/**
 * A content or container field in an AdminCP form, picked by its kind. A
 * field with `visibleWhen` shows only while its sibling has that value.
 */
export const ContentField = (props: ContentFieldProps) =>
  props.spec.visibleWhen ? (
    <VisibleWhen {...props.spec.visibleWhen}>
      <ContentFieldControl {...props} />
    </VisibleWhen>
  ) : (
    <ContentFieldControl {...props} />
  );

const ContentFieldControl = ({
  files,
  loadOptions,
  spec,
  uploadFile,
  ...rest
}: ContentFieldProps) => {
  const isOptional = !spec.required && (spec.minItems ?? 0) === 0;
  const props = {
    ...rest,
    otherProps: { ...rest.otherProps, isOptional },
  };

  switch (spec.kind) {
    case "boolean":
      return (
        <AutoFormSwitch
          description={spec.description}
          label={spec.label}
          {...props}
        />
      );

    case "container":
      return <ContentContainerField spec={spec} {...props} />;

    case "dateTime":
      return <AutoFormDateTime label={spec.label} {...props} />;

    case "enum":
      return <ContentEnumField spec={spec} {...props} />;

    case "file":
      return (
        <ContentFileField
          files={files}
          spec={spec}
          uploadFile={uploadFile}
          {...props}
        />
      );

    case "group":
      return (
        <ContentGroupField loadOptions={loadOptions} spec={spec} {...props} />
      );

    case "number":
      return <ContentNumberField spec={spec} {...props} />;

    case "relation":
      return (
        <ContentRelationField
          loadOptions={loadOptions}
          spec={spec}
          {...props}
        />
      );

    case "repeatable":
      return (
        <ContentRepeatableField
          loadOptions={loadOptions}
          spec={spec}
          {...props}
        />
      );

    case "richText":
      return <ContentRichTextField spec={spec} {...props} />;

    case "textarea":
      return <ContentTextField multiline spec={spec} {...props} />;

    case "user":
      return (
        <ContentMemberField loadOptions={loadOptions} spec={spec} {...props} />
      );

    default:
      return <ContentTextField spec={spec} {...props} />;
  }
};
