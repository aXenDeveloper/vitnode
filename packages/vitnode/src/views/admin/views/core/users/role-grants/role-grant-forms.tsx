import { ROLE_GRANT_MAX_DAYS } from "@vitnode/api/lib/shared/role-automation";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { RoleSearch } from "@/components/form/fields/input-roles";
import type { UserOption } from "@/components/form/fields/input-users";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import { AutoFormRoles } from "@/components/form/fields/input-roles";
import { AutoFormUser } from "@/components/form/fields/input-users";
import { AutoFormNumber } from "@/components/form/fields/number";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import {
  adminErrorCodeOf,
  isAdminConfirmationCancelled,
} from "@/views/admin/views/core/shared/admin-mutation";

import type { AdminRoleGrantInput } from "./role-grants-api";

/** The error codes the grant routes answer with, each with its own message. */
const GRANT_ERRORS = [
  "already_has_role",
  "primary_grant_active",
  "role_not_assignable",
  "user_not_found",
  "grant_ended",
  "invalid_expiry",
] as const;

const grantErrorKey = (message: string | undefined) => {
  const code = adminErrorCodeOf(message);

  return GRANT_ERRORS.find(item => item === code) ?? "generic";
};

export interface RoleGrantFormProps {
  /** Pre-selects the member, e.g. from their user page. */
  defaultUser?: null | UserOption;
  onSave: (
    values: AdminRoleGrantInput,
  ) => Promise<AdminMutationResult<{ extended: boolean }>>;
  onSaved: () => void;
  searchRoles: RoleSearch;
  searchUsers: (search: string) => Promise<UserOption[]>;
}

/** Give a member a role for a number of days. Sheet-sized. */
const RoleGrantForm = ({
  defaultUser,
  onSave,
  onSaved,
  searchRoles,
  searchUsers,
}: RoleGrantFormProps) => {
  const t = useTranslations("admin.role_automation.grants.form");
  const tError = useTranslations("admin.role_automation.grants.errors");

  const formSchema = z.object({
    userId: z
      .number()
      .int()
      .positive()
      .nullable()
      .default(defaultUser?.id ?? null)
      .refine(value => value !== null, { message: t("user_required") }),
    roleId: z
      .number()
      .int()
      .positive()
      .nullable()
      .default(null)
      .refine(value => value !== null, { message: t("role_required") }),
    slot: z.enum(["primary", "secondary"]).default("primary"),
    days: z.number().int().min(1).max(ROLE_GRANT_MAX_DAYS).default(30),
    note: z.string().max(500).default(""),
    replacePrimary: z.boolean().default(false),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    if (values.userId === null || values.roleId === null) return;
    const result = await onSave({
      days: values.days,
      note: values.note.trim() === "" ? null : values.note.trim(),
      replacePrimary: values.replacePrimary,
      roleId: values.roleId,
      slot: values.slot,
      userId: values.userId,
    });
    if ("error" in result) {
      if (isAdminConfirmationCancelled(result.error)) return;

      toast.error(t("error"), {
        description: tError(grantErrorKey(result.error.message)),
      });

      return;
    }
    toast.success(result.data.extended ? t("extended") : t("granted"), {
      description: t("saved_desc", { days: values.days }),
    });
    onSaved();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          id: "userId",
          component: props => (
            <AutoFormUser
              {...props}
              label={t("user")}
              search={searchUsers}
              selected={defaultUser ?? null}
            />
          ),
        },
        {
          id: "roleId",
          component: props => (
            <AutoFormRoles {...props} label={t("role")} search={searchRoles} />
          ),
        },
        {
          id: "slot",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              label={t("slot")}
              labels={[
                {
                  description: t("slot_primary_desc"),
                  label: t("slot_primary"),
                  value: "primary",
                },
                {
                  description: t("slot_secondary_desc"),
                  label: t("slot_secondary"),
                  value: "secondary",
                },
              ]}
            />
          ),
        },
        {
          id: "days",
          component: props => (
            <AutoFormNumber
              {...props}
              description={t("days_desc")}
              label={t("days")}
            />
          ),
        },
        {
          id: "replacePrimary",
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("replace_primary_desc")}
              label={t("replace_primary")}
            />
          ),
        },
        {
          id: "note",
          component: props => (
            <AutoFormTextarea
              {...props}
              description={t("note_desc")}
              label={t("note")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      id="role-grant-new"
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5">
            {rendered.userId}
            {rendered.roleId}
            {rendered.slot}
            {rendered.days}
            {rendered.replacePrimary}
            {rendered.note}
          </div>
          <AutoFormSheetFooter submitLabel={t("submit")} />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

export interface RoleGrantExtendFormProps {
  onSave: (days: number) => Promise<AdminMutationResult<unknown>>;
  onSaved: () => void;
}

/** Add days to a running temporary role. */
export const RoleGrantExtendForm = ({
  onSave,
  onSaved,
}: RoleGrantExtendFormProps) => {
  const t = useTranslations("admin.role_automation.grants.extend");
  const tError = useTranslations("admin.role_automation.grants.errors");
  const formSchema = z.object({
    days: z.number().int().min(1).max(ROLE_GRANT_MAX_DAYS).default(30),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async ({ days }) => {
    const result = await onSave(days);
    if ("error" in result) {
      if (isAdminConfirmationCancelled(result.error)) return;

      toast.error(t("error"), {
        description: tError(grantErrorKey(result.error.message)),
      });

      return;
    }
    toast.success(t("success"), { description: t("success_desc", { days }) });
    onSaved();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          id: "days",
          component: props => (
            <AutoFormNumber
              {...props}
              description={t("days_desc")}
              label={t("days")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      id="role-grant-extend"
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5">
            {rendered.days}
          </div>
          <AutoFormSheetFooter submitLabel={t("submit")} />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

export default RoleGrantForm;
