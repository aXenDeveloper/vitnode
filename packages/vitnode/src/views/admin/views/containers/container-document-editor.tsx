import type { MultiLangValue } from "@vitnode/api/lib/helpers/multi-lang";

import {
  isRichTextEmpty,
  type RichTextDocument,
} from "@vitnode/api/content/rich-text/document";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormEditor } from "@/components/form/fields/editor";
import { readContainerDocument } from "@/content/container-document";

/** The container translation API accepts strings. Keep the document structured inside the editor. */
const ContainerDocumentEditor = ({
  field,
  label,
  ...props
}: ItemAutoFormComponentProps & { label: string }) => {
  const stored = (field.value ?? []) as MultiLangValue;
  const value = stored.map(({ languageCode, value: raw }) => ({
    languageCode,
    value: readContainerDocument(raw),
  }));
  return (
    <AutoFormEditor
      {...props}
      format="json"
      multiLang
      label={label}
      field={{
        ...field,
        value,
        onChange: (next: MultiLangValue<RichTextDocument | null>) => {
          field.onChange(
            next.map(({ languageCode, value: doc }) => ({
              languageCode,
              value: isRichTextEmpty(doc) ? "" : JSON.stringify(doc),
            })),
          );
        },
      }}
    />
  );
};
export default ContainerDocumentEditor;
