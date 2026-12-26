import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormSheetFooter } from "@vitnode/core/components/form/auto-form-sheet-footer";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { activationInput } from "../schemas";
import { plugin, useSave, useText } from "./shared";

const ActivateForm = ({
  grantId,
  close,
}: {
  grantId: number;
  close: () => void;
}) => {
  const t = useText();
  const save = useSave();
  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={activationInput.pick({ label: true })}
      fields={[
        {
          id: "label",
          component: p => (
            <AutoFormInput
              {...p}
              label={t("label")}
              placeholder={t("example")}
            />
          ),
        },
      ]}
      onSubmit={async ({ label }) =>
        await save(
          fetcher({
            plugin,
            module: "catalog",
            method: "post",
            path: "/activate",
            args: { body: { grantId, label } },
          }),
          t("activated"),
          label,
          close,
        )
      }
      layout={rendered => (
        <>
          <div className="flex-1 overflow-y-auto overscroll-contain p-4">
            {rendered.label}
          </div>
          <AutoFormSheetFooter submitLabel={t("activate")} />
        </>
      )}
    />
  );
};
export default ActivateForm;
