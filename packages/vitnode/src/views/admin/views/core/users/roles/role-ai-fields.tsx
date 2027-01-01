import type { useTranslations } from "use-intl";

import { AI_ACTION_LIMITS } from "@vitnode/api/lib/ai/action";
import { z } from "zod";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";
import type { AdminAiRoleAccess } from "@/views/admin/views/core/ai/ai-query";

import { AiActionIcon } from "@/components/ai/action-icon";
import {
  SettingNumberField,
  SettingSelectField,
  SettingSwitchField,
} from "@/components/settings-editor/row";
import {
  type AiActionTranslate,
  withTranslatedAiActionText,
} from "@/lib/ai/action-text";
import {
  fromAiDecimal,
  toAiDecimal,
} from "@/views/admin/views/core/ai/ai-decimal";

import type { AdminRoleAiValues } from "./role-form-content";

import { nullableInt } from "./role-form-schema";

const AI_GRANTS = ["default", "allow", "deny"] as const;
type AiGrantChoice = (typeof AI_GRANTS)[number];

export const aiGrantId = (index: number) => `aiGrant_${index}`;
export const aiLimitId = (index: number) => `aiLimit_${index}`;

const aiGrantChoiceOf = (granted: boolean | undefined): AiGrantChoice =>
  granted === undefined ? "default" : granted ? "allow" : "deny";

const isAiGrantChoice = (value: unknown): value is AiGrantChoice =>
  AI_GRANTS.some(choice => choice === value);

/** The AI tab's part of the role form schema. */
export const aiShape = (
  ai: AdminAiRoleAccess | undefined,
): Record<string, z.ZodType> => {
  if (!ai) return {};
  const grantOf = (key: string) =>
    ai.role?.grants.find(grant => grant.permission === key);

  return {
    aiUnlimited: z.boolean().default(ai.role?.unlimited ?? false),
    aiMonthlyPoints: z
      .number()
      .min(0)
      .nullable()
      .default(fromAiDecimal(ai.role?.monthlyPoints ?? null)),
    ...Object.fromEntries(
      ai.permissions.flatMap((permission, index) => [
        [
          aiGrantId(index),
          z
            .enum(AI_GRANTS)
            .default(aiGrantChoiceOf(grantOf(permission.key)?.granted)),
        ],
        [
          aiLimitId(index),
          nullableInt(
            AI_ACTION_LIMITS.dailyLimit.min,
            AI_ACTION_LIMITS.dailyLimit.max,
          ).default(grantOf(permission.key)?.dailyLimit ?? null),
        ],
      ]),
    ),
  };
};

/** The AI tab's values, as the role's AI access takes them. */
export const aiValuesOf = (
  ai: AdminAiRoleAccess,
  values: Record<string, unknown>,
): AdminRoleAiValues => {
  const points = values.aiMonthlyPoints;

  return {
    grants: ai.permissions.map((permission, index) => {
      const choice = values[aiGrantId(index)];
      const limit = values[aiLimitId(index)];
      const granted =
        !isAiGrantChoice(choice) || choice === "default"
          ? null
          : choice === "allow";

      return {
        dailyLimit: granted && typeof limit === "number" ? limit : null,
        granted,
        permission: permission.key,
      };
    }),
    monthlyPoints: typeof points === "number" ? toAiDecimal(points) : null,
    unlimited: values.aiUnlimited === true,
  };
};

/** The AI rows: unlimited points or a monthly allowance, then a grant per permission. */
export const aiFields = (
  ai: AdminAiRoleAccess,
  t: ReturnType<typeof useTranslations<"admin.role">>,
  tAll: AiActionTranslate,
) => [
  {
    children: [
      {
        component: (props: ItemAutoFormComponentProps) => (
          <SettingNumberField
            {...props}
            description={t("form.ai.monthly_points_desc")}
            label={t("form.ai.monthly_points")}
            min={0}
            unitLabel={t("form.ai.points_unit")}
            unlimitedLabel={t("form.ai.site_default")}
          />
        ),
        id: "aiMonthlyPoints",
      },
    ],
    component: (props: ItemAutoFormComponentProps) => (
      <SettingSwitchField
        {...props}
        description={t("form.ai.unlimited_desc")}
        label={t("form.ai.unlimited")}
        nestedIndent={false}
        openWhen={false}
      />
    ),
    id: "aiUnlimited",
  },
  ...ai.permissions.map((permission, index) => {
    const actions = permission.actions.map(action =>
      withTranslatedAiActionText(tAll, action),
    );

    return {
      children: [
        {
          component: (props: ItemAutoFormComponentProps) => (
            <SettingNumberField
              {...props}
              label={t("form.ai.daily_limit")}
              min={0}
              unitLabel={t("form.ai.per_day")}
              unlimitedLabel={t("form.ai.action_default")}
            />
          ),
          id: aiLimitId(index),
        },
      ],
      component: (props: ItemAutoFormComponentProps) => (
        <SettingSelectField
          {...props}
          description={actions.map(action => action.description).join(" ")}
          items={[
            {
              label: permission.defaultGranted
                ? t("form.ai.grant.default_allowed")
                : t("form.ai.grant.default_denied"),
              value: "default",
            },
            { label: t("form.ai.grant.allow"), value: "allow" },
            { label: t("form.ai.grant.deny"), value: "deny" },
          ]}
          label={actions.map(action => action.title).join(" · ")}
          media={value => (
            <AiActionIcon
              enabled={
                value === "allow" ||
                (value === "default" && permission.defaultGranted)
              }
              icon={actions[0]?.icon ?? null}
            />
          )}
          openWhen="allow"
        />
      ),
      id: aiGrantId(index),
    };
  }),
];

/** What the settings search finds in the AI rows; see `roleSearchText`. */
export const aiSearchText = (
  ai: AdminAiRoleAccess | undefined,
  t: ReturnType<typeof useTranslations<"admin.role">>,
  tAll: AiActionTranslate,
): Record<string, string[]> => ({
  aiUnlimited: [
    t("form.ai.unlimited"),
    t("form.ai.unlimited_desc"),
    t("form.ai.monthly_points"),
    t("form.ai.monthly_points_desc"),
  ],
  ...Object.fromEntries(
    (ai?.permissions ?? []).map((permission, index) => [
      aiGrantId(index),
      [
        ...permission.actions
          .map(action => withTranslatedAiActionText(tAll, action))
          .flatMap(action => [action.title, action.description]),
        t("form.ai.daily_limit"),
      ],
    ]),
  ),
});
