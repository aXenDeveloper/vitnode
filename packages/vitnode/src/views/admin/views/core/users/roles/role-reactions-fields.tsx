import type { useTranslations } from "use-intl";

import { Link } from "@tanstack/react-router";
import { REACTIONS_LIMITS } from "@vitnode/api/lib/reactions/const";
import { z } from "zod";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";
import type { AdminRoleReactionsInput } from "@/views/admin/views/core/reactions/reactions-mutations";
import type { AdminRoleReactions } from "@/views/admin/views/core/reactions/reactions-query";

import { RoleNumberField, RoleSwitchField } from "./role-settings-row";

/** The Reactions tab's part of the role form schema. */
export const roleReactionsShape = (
  reactions: AdminRoleReactions | undefined,
): Record<string, z.ZodType> => {
  if (!reactions) return {};

  return {
    reactAllow: z.boolean().default(reactions.allowReact),
    reactAllowOwn: z.boolean().default(reactions.allowReactOwnContent),
    reactPerItem: z
      .number()
      .int()
      .min(1)
      .max(REACTIONS_LIMITS.maxPerItem)
      .nullable()
      .default(reactions.maxReactionsPerItem),
    reactPerDay: z
      .number()
      .int()
      .min(1)
      .max(REACTIONS_LIMITS.maxDailyLimit)
      .nullable()
      .default(reactions.reactionsPerDay),
  };
};

/** The Reactions tab's values, as `PUT /admin/reactions/roles/{roleId}` takes them. */
export const roleReactionsValuesOf = (
  values: Record<string, unknown>,
): AdminRoleReactionsInput => {
  const numberOrNull = (value: unknown) =>
    typeof value === "number" ? value : null;

  return {
    allowReact: values.reactAllow === true,
    allowReactOwnContent: values.reactAllowOwn === true,
    maxReactionsPerItem: numberOrNull(values.reactPerItem),
    reactionsPerDay: numberOrNull(values.reactPerDay),
  };
};

/**
 * The Reactions rows: can react, own content, per item and per day. Which
 * reactions the role can use, and each one's daily limit, live on the reaction.
 */
export const roleReactionsFields = (
  t: ReturnType<typeof useTranslations<"admin.role">>,
) => [
  {
    children: [
      {
        component: (props: ItemAutoFormComponentProps) => (
          <RoleSwitchField
            {...props}
            description={t("form.reactions.allow_own_desc")}
            label={t("form.reactions.allow_own")}
          />
        ),
        id: "reactAllowOwn",
      },
      {
        component: (props: ItemAutoFormComponentProps) => (
          <RoleNumberField
            {...props}
            description={t("form.reactions.per_item_desc")}
            label={t("form.reactions.per_item")}
            max={REACTIONS_LIMITS.maxPerItem}
            min={1}
            resumeValue={1}
            unitLabel={t("form.reactions.per_item_unit")}
            unlimitedLabel={t("form.reactions.unlimited")}
          />
        ),
        id: "reactPerItem",
      },
      {
        component: (props: ItemAutoFormComponentProps) => (
          <RoleNumberField
            {...props}
            description={t("form.reactions.per_day_desc")}
            label={t("form.reactions.per_day")}
            max={REACTIONS_LIMITS.maxDailyLimit}
            min={1}
            resumeValue={50}
            unitLabel={t("form.reactions.per_day_unit")}
            unlimitedLabel={t("form.reactions.unlimited")}
          />
        ),
        id: "reactPerDay",
      },
    ],
    component: (props: ItemAutoFormComponentProps) => (
      <RoleSwitchField
        {...props}
        description={
          <>
            {t("form.reactions.allow_desc")}{" "}
            {t.rich("form.reactions.per_reaction_note", {
              link: chunks => (
                <Link
                  className="text-foreground font-medium underline-offset-4 hover:underline"
                  to="/admin/core/users/reactions"
                >
                  {chunks}
                </Link>
              ),
            })}
          </>
        }
        label={t("form.reactions.allow")}
      />
    ),
    id: "reactAllow",
  },
];
