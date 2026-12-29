import { ArrowUpRightIcon } from "@phosphor-icons/react/ssr";
import {
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import type { UpdatePersonalInformation } from "@/views/auth/settings/overview/personal-update";
import type { UpdateTimeZone } from "@/views/auth/settings/overview/time-zone-update";

import { Button } from "@/components/ui/button";
import {
  AiPointsBreakdown,
  AiUnlimitedPointsSummary,
} from "@/views/auth/settings/ai/ai-points-breakdown";
import { AiPointsContent } from "@/views/auth/settings/ai/ai-usage-content";
import {
  aiUsageQueryOptions,
  hasAiFeatures,
} from "@/views/auth/settings/ai/ai-usage-query";
import { OverviewSettingsContent } from "@/views/auth/settings/overview/overview";
import { updatePersonalInformationInBrowser } from "@/views/auth/settings/overview/personal-update";
import { updateTimeZoneInBrowser } from "@/views/auth/settings/overview/time-zone-update";
import { TranslationSettings } from "@/views/auth/settings/overview/translation-settings";
import { SettingsGroup } from "@/views/auth/settings/settings-group";
import { SSO_CONNECTIONS_IDENTITY_ROOT } from "@/views/auth/settings/sso/sso-connections-query";
import {
  myProfileFieldsQueryKey,
  PROFILE_FIELDS_QUERY_ROOT,
} from "@/views/profile-fields/profile-fields-query";
import { userProfileQueryKey } from "@/views/profile/profile-query";

import { useMiddlewareConfigQuery } from "../auth/middleware-config";
import { invalidateSession, sessionQueryOptions } from "../auth/session-query";
import {
  AUTO_TRANSLATE_QUERY_ROOT,
  autoTranslateSettingsQueryOptions,
  saveAutoTranslatePreference,
} from "../auto-translate/query";
import { useOwnUserImageEditor } from "../profile/own-image-editor";
import { userProfileQuery } from "../profile/query";
import { personalInfoPolicyQuery } from "./personal-policy";

const OverviewAiPoints = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.auth.settings.ai.overview");
  const { data: config } = useMiddlewareConfigQuery();
  const { data: usage } = useQuery({
    ...aiUsageQueryOptions({ userId }),
    enabled: (config.ai?.models.length ?? 0) > 0,
  });

  if (!usage || !hasAiFeatures(usage)) return null;

  return (
    <SettingsGroup
      action={
        <Button
          nativeButton={false}
          render={<Link to="/settings/ai" />}
          size="sm"
          variant="outline"
        >
          {t("details")}
          <ArrowUpRightIcon aria-hidden className="rtl:-scale-x-100" />
        </Button>
      }
      title={t("title")}
    >
      {usage.points.total === null ? (
        <>
          <li className="flex items-start gap-3 py-4">
            <AiUnlimitedPointsSummary usage={usage} />
          </li>
          <li className="flex items-center gap-3 py-4">
            <AiPointsBreakdown actions={usage.actions} />
          </li>
        </>
      ) : (
        <li className="flex items-center gap-3 py-4">
          <AiPointsContent usage={usage} />
        </li>
      )}
    </SettingsGroup>
  );
};

const OverviewTranslation = ({ userId }: { userId: number }) => {
  const queryClient = useQueryClient();
  const options = autoTranslateSettingsQueryOptions(userId);
  const { data } = useQuery(options);

  if (!data?.enabled) return null;

  return (
    <TranslationSettings
      auto={data.auto}
      onUpdate={async auto => {
        const saved = await saveAutoTranslatePreference(auto).catch(
          () => false,
        );
        if (saved) {
          queryClient.setQueryData(options.queryKey, { ...data, auto });
          await queryClient.invalidateQueries({
            queryKey: AUTO_TRANSLATE_QUERY_ROOT,
          });
        }

        return saved;
      }}
    />
  );
};

export const OverviewSettings = ({ nameCode }: { nameCode: string }) => {
  const { data: profile } = useSuspenseQuery(userProfileQuery(nameCode));
  const { data: session } = useSuspenseQuery(sessionQueryOptions());
  const { data: policy } = useSuspenseQuery(personalInfoPolicyQuery());
  const queryClient = useQueryClient();
  const refresh = React.useCallback(
    async () =>
      await queryClient.invalidateQueries({
        queryKey: userProfileQueryKey(nameCode),
      }),
    [nameCode, queryClient],
  );
  const editor = useOwnUserImageEditor({ refresh });

  const onUpdate: UpdatePersonalInformation = React.useCallback(
    async input => {
      const result = await updatePersonalInformationInBrowser(input);

      if (result.data) {
        await Promise.all([
          invalidateSession(queryClient),
          queryClient.invalidateQueries({
            queryKey: SSO_CONNECTIONS_IDENTITY_ROOT,
          }),
          ...(input.profileFields
            ? [
                queryClient.invalidateQueries({
                  queryKey: myProfileFieldsQueryKey(),
                }),
                queryClient.invalidateQueries({
                  queryKey: PROFILE_FIELDS_QUERY_ROOT,
                }),
              ]
            : []),
          refresh(),
        ]);
      }

      return result;
    },
    [queryClient, refresh],
  );

  const onTimeZoneUpdate: UpdateTimeZone = React.useCallback(
    async timeZone => {
      const result = await updateTimeZoneInBrowser(timeZone);
      if (result.data) await invalidateSession(queryClient);

      return result;
    },
    [queryClient],
  );

  if (!session.user) return null;

  return (
    <OverviewSettingsContent
      aiPoints={<OverviewAiPoints userId={session.user.id} />}
      canEditPersonalInfo={policy.canEdit}
      editor={editor}
      onTimeZoneUpdate={onTimeZoneUpdate}
      onUpdate={onUpdate}
      personalFields={policy.fields}
      preferences={<OverviewTranslation userId={session.user.id} />}
      user={{
        ...profile,
        id: session.user.id,
        headline: session.user.headline,
        email: session.user.email,
        emailVerified: session.user.emailVerified,
        firstName: session.user.firstName,
        lastName: session.user.lastName,
        name: session.user.name,
        phone: session.user.phone,
        showRealName: session.user.showRealName,
        timeZone: session.user.timeZone,
      }}
    />
  );
};
