import type { ProfileFieldError } from "@vitnode/api/lib/profile-fields/contract";

import { profileFieldMaxLength } from "@vitnode/api/lib/profile-fields/values";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm, setFormFieldError } from "@/components/form/auto-form";
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import {
  profileFieldChanges,
  profileFieldFormItems,
  profileFieldFormKey,
  profileFieldFormShape,
} from "@/views/profile-fields/profile-field-controls";
import { ProfileFieldGroups } from "@/views/profile-fields/profile-field-groups";

import type {
  AdminUserProfileFields,
  updateAdminUserProfileFields,
} from "./user-profile-fields-query";

/**
 * Staff's editor for one member's custom answers: every field that is not
 * archived, staff-only ones included. Required answers are the member's to
 * give, so they are not enforced here; validation is otherwise the same.
 */
export const UserProfileFieldsForm = ({
  data,
  onSaved,
  onStale,
  save,
}: {
  data: AdminUserProfileFields;
  onSaved: () => Promise<void>;
  onStale: () => Promise<void>;
  save: (
    body: Parameters<typeof updateAdminUserProfileFields>[1],
  ) => ReturnType<typeof updateAdminUserProfileFields>;
}) => {
  const t = useTranslations("admin.user.show.profile_fields");
  const tFields = useTranslations("core.profile_fields");
  // `data` can be read again while the form is open. The form starts from these
  // answers and changes are measured from them, so an answer the member gave
  // meanwhile isn't sent back as it was.
  // react-doctor-disable-next-line react-doctor/no-derived-useState
  const [openedFields] = React.useState(data.fields);
  const openedById = new Map(openedFields.map(item => [item.id, item]));
  const fields = data.fields.map(field => ({
    ...field,
    value: (openedById.get(field.id) ?? field).value,
  }));
  const formSchema = z.object(
    profileFieldFormShape({
      enforceRequired: false,
      fields,
      message: (code, max) => tFields(`errors.${code}`, { max }),
    }),
  );

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    form,
  ) => {
    const result = await save({
      revision: data.revision,
      values: profileFieldChanges(fields, values),
    });
    if ("error" in result) {
      if (result.error.status === 409) {
        toast.warning(tFields("stale.title"), {
          description: tFields("stale.desc"),
        });
        await onStale();

        return;
      }
      if (result.error.status === 422 && result.error.message) {
        const body = JSON.parse(result.error.message) as {
          fields?: ProfileFieldError[];
        };
        const fieldsById = new Map(data.fields.map(item => [item.id, item]));
        for (const error of body.fields ?? []) {
          const field = fieldsById.get(error.fieldId);
          setFormFieldError(
            form,
            profileFieldFormKey(error.fieldId),
            tFields(`errors.${error.code}`, {
              max: field ? profileFieldMaxLength(field) : 0,
            }),
          );
        }

        return;
      }
      toast.error(t("error"), { description: t("error_desc") });

      return;
    }
    toast.success(t("saved"), { description: t("saved_desc") });
    await onSaved();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={profileFieldFormItems(data.fields)}
      formSchema={formSchema}
      layout={rendered => (
        <>
          <div className="flex min-w-0 flex-col gap-6">
            <ProfileFieldGroups fields={data.fields}>
              {items => (
                <div className="flex flex-col gap-5">
                  {items.map(field => (
                    <div className="flex flex-col gap-1" key={field.id}>
                      {rendered[profileFieldFormKey(field.id)]}
                      {field.eligible ? null : (
                        <p className="text-muted-foreground text-xs leading-relaxed">
                          {t("ineligible")}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </ProfileFieldGroups>
          </div>
          <AutoFormSheetFooter submitLabel={t("save")} />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

export default UserProfileFieldsForm;
