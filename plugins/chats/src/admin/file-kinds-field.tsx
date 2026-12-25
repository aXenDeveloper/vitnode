import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { AutoFormFieldFrame } from "@vitnode/core/components/form/common/field-frame";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import React from "react";
import { useTranslations } from "use-intl";

import type { FileKind } from "@/contract/values";

import { FILE_KINDS } from "@/contract/values";

/** Which kinds of files members can send, as one checkbox each. */
export const FileKindsField = ({
  disabled,
  field,
}: ItemAutoFormComponentProps & { disabled: boolean }) => {
  const t = useTranslations("@vitnode/chats.admin.settings.fileKinds");
  const id = React.useId();
  const chosen: FileKind[] = Array.isArray(field.value) ? field.value : [];

  return (
    <AutoFormFieldFrame description={t("desc")} label={t("label")}>
      <div aria-label={t("label")} className="flex flex-col gap-3" role="group">
        {FILE_KINDS.map(kind => (
          <label
            className="flex items-center gap-2 text-sm"
            htmlFor={`${id}-${kind}`}
            key={kind}
          >
            <Checkbox
              checked={chosen.includes(kind)}
              disabled={disabled}
              id={`${id}-${kind}`}
              onCheckedChange={isOn => {
                field.onChange(
                  FILE_KINDS.filter(other =>
                    other === kind ? isOn : chosen.includes(other),
                  ),
                );
              }}
            />
            {t(kind)}
          </label>
        ))}
      </div>
    </AutoFormFieldFrame>
  );
};
