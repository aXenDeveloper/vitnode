import { useQuery } from "@tanstack/react-query";
import { ROLE_GRANT_MAX_DAYS } from "@vitnode/api/lib/shared/role-automation";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type {
  RoleOption,
  RoleSearch,
} from "@/components/form/fields/input-roles";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormRoles } from "@/components/form/fields/input-roles";
import { AutoFormNumber } from "@/components/form/fields/number";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormSelect } from "@/components/form/fields/select";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending";

import type { AdminRolePackage, AdminRolePackageInput } from "./role-store-api";

import { rolePackageErrorKey } from "./role-store-api";

/** "Use the first provider" in the provider select; sent as `null`. */
const FIRST_PROVIDER = "__first";

export interface RolePackageFormProps {
  onSave: (args: {
    id?: number;
    values: AdminRolePackageInput;
  }) => Promise<AdminMutationResult<{ id: number }>>;
  onSaved: () => void;
  pkg?: AdminRolePackage;
  /** The configured payment providers; the select shows only with more than one. */
  providers: { id: string; name: string }[];
  searchRoles: RoleSearch;
}

const RolePackageFormFields = ({
  knownRoles,
  onSave,
  onSaved,
  pkg,
  providers,
  searchRoles,
}: RolePackageFormProps & { knownRoles: RoleOption[] }) => {
  const t = useTranslations("admin.role_automation.store.form");
  const tError = useTranslations("admin.role_automation.store.errors");
  const providerIds = providers.map(provider => provider.id);

  const formSchema = z.object({
    roleId: z
      .number()
      .int()
      .positive()
      .nullable()
      .default(pkg?.roleId ?? null)
      .refine(value => value !== null, { message: t("role_required") }),
    slot: z.enum(["primary", "secondary"]).default(pkg?.slot ?? "primary"),
    durationDays: z
      .number()
      .int()
      .min(1)
      .max(ROLE_GRANT_MAX_DAYS)
      .default(pkg?.durationDays ?? 30),
    price: z
      .number()
      .min(0.01)
      .max(1_000_000)
      .default(pkg ? pkg.amount / 100 : 5),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/, { message: t("currency_invalid") })
      .default(pkg?.currency ?? "usd"),
    providerId: z
      .enum([FIRST_PROVIDER, ...providerIds])
      .default(pkg?.providerId ?? FIRST_PROVIDER),
    description: z
      .string()
      .max(500)
      .default(pkg?.description ?? ""),
    allowExtend: z.boolean().default(pkg?.allowExtend ?? true),
    buyerRoleIds: z.array(z.number()).default(pkg?.buyerRoleIds ?? []),
    enabled: z.boolean().default(pkg?.enabled ?? true),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    if (values.roleId === null) return;
    const result = await onSave({
      id: pkg?.id,
      values: {
        allowExtend: values.allowExtend,
        amount: Math.round(values.price * 100),
        buyerRoleIds: values.buyerRoleIds,
        currency: values.currency.toLowerCase(),
        description:
          values.description.trim() === "" ? null : values.description.trim(),
        durationDays: values.durationDays,
        enabled: values.enabled,
        providerId:
          values.providerId === FIRST_PROVIDER ? null : values.providerId,
        roleId: values.roleId,
        slot: values.slot,
      },
    });
    if ("error" in result) {
      toast.error(t("error"), {
        description: tError(rolePackageErrorKey(result.error.message)),
      });

      return;
    }
    toast.success(pkg ? t("updated") : t("created"), {
      description: t("saved_desc"),
    });
    onSaved();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          id: "roleId",
          component: props => (
            <AutoFormRoles
              {...props}
              description={t("role_desc")}
              label={t("role")}
              search={searchRoles}
              selected={knownRoles}
            />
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
          id: "durationDays",
          component: props => (
            <AutoFormNumber
              {...props}
              label={t("duration")}
              unitLabel={t("days_unit")}
            />
          ),
        },
        {
          id: "price",
          component: props => (
            <AutoFormNumber
              {...props}
              description={t("price_desc")}
              label={t("price")}
              min={0.01}
              step={0.01}
            />
          ),
        },
        {
          id: "currency",
          component: props => (
            <AutoFormInput
              {...props}
              className="w-24 uppercase"
              description={t("currency_desc")}
              label={t("currency")}
              maxLength={3}
            />
          ),
        },
        {
          id: "providerId",
          component: props => (
            <AutoFormSelect
              {...props}
              label={t("provider")}
              labels={[
                { label: t("provider_first"), value: FIRST_PROVIDER },
                ...providers.map(provider => ({
                  label: provider.name,
                  value: provider.id,
                })),
              ]}
            />
          ),
        },
        {
          id: "description",
          component: props => (
            <AutoFormTextarea
              {...props}
              description={t("description_desc")}
              label={t("description")}
            />
          ),
        },
        {
          id: "allowExtend",
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("allow_extend_desc")}
              label={t("allow_extend")}
            />
          ),
        },
        {
          id: "buyerRoleIds",
          component: props => (
            <AutoFormRoles
              {...props}
              description={t("buyer_roles_desc")}
              label={t("buyer_roles")}
              multiple
              search={searchRoles}
              selected={knownRoles}
            />
          ),
        },
        {
          id: "enabled",
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("enabled_desc")}
              label={t("enabled")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      id={pkg ? `role-package-${pkg.id}` : "role-package-new"}
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5">
            {rendered.roleId}
            {rendered.slot}
            {rendered.durationDays}
            {rendered.price}
            {rendered.currency}
            {providers.length > 1 ? rendered.providerId : null}
            {rendered.description}
            {rendered.allowExtend}
            {rendered.buyerRoleIds}
            {rendered.enabled}
          </div>
          <AutoFormSheetFooter
            submitLabel={pkg ? t("submit_edit") : t("submit_create")}
          />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

/**
 * Create or edit a role store package. Waits for the first page of roles so
 * the role pickers show names, not ids, for what the package already holds.
 */
export const RolePackageForm = (props: RolePackageFormProps) => {
  const { data } = useQuery({
    queryFn: async () => await props.searchRoles(""),
    queryKey: ["admin", "role-store", "role-options"],
    staleTime: 60_000,
  });
  if (data === undefined) {
    return <FormFieldsPendingSkeleton footer="sheet" />;
  }
  const knownRoles: RoleOption[] = props.pkg
    ? [props.pkg.role, ...data.filter(role => role.id !== props.pkg?.roleId)]
    : data;

  return <RolePackageFormFields {...props} knownRoles={knownRoles} />;
};

export default RolePackageForm;
