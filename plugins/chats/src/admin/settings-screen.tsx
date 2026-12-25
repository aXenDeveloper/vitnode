import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormNullableNumber } from "@vitnode/core/components/form/fields/nullable-number";
import { AutoFormNumber } from "@vitnode/core/components/form/fields/number";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { AutoFormSwitch } from "@vitnode/core/components/form/fields/switch";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { useAdminPermission } from "@vitnode/core/tanstack/admin";
import { HrefLink } from "@vitnode/core/tanstack/link";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminSettings } from "@/contract/admin";
import type { ChatsSettings } from "@/contract/settings";

import { ChatsRequestError } from "@/client/transport";
import { zodChatsSettings } from "@/contract/settings";
import {
  MAX_FILES_PER_MESSAGE,
  SUMMARY_MAX_MESSAGES,
  TRANSLATE_MAX_MESSAGES,
} from "@/contract/values";
import { staffPermissions } from "@/staff-permissions";

import { adminSettingsQueryOptions, saveAdminSettings } from "./admin-api";
import { FileKindsField } from "./file-kinds-field";

type Key = keyof ChatsSettings;
type SwitchKey = {
  [K in Key]: ChatsSettings[K] extends boolean ? K : never;
}[Key];
type Tab = "ai" | "features" | "files" | "retention";

const AUDIENCES = zodChatsSettings.shape.defaultAudience.unwrap().options;

/** The form starts from what is saved, so discarding returns to it. */
const schemaWith = (saved: ChatsSettings) => {
  const { shape } = zodChatsSettings;

  return zodChatsSettings.extend({
    defaultAudience: shape.defaultAudience.default(saved.defaultAudience),
    directEnabled: shape.directEnabled.default(saved.directEnabled),
    fileKinds: shape.fileKinds.default(saved.fileKinds),
    filesEnabled: shape.filesEnabled.default(saved.filesEnabled),
    globalAiEnabled: shape.globalAiEnabled.default(saved.globalAiEnabled),
    globalEnabled: shape.globalEnabled.default(saved.globalEnabled),
    globalFilesEnabled: shape.globalFilesEnabled.default(
      saved.globalFilesEnabled,
    ),
    globalReadOnly: shape.globalReadOnly.default(saved.globalReadOnly),
    globalRetentionDays: shape.globalRetentionDays.default(
      saved.globalRetentionDays,
    ),
    globalSlowModeSeconds: shape.globalSlowModeSeconds.default(
      saved.globalSlowModeSeconds,
    ),
    groupsEnabled: shape.groupsEnabled.default(saved.groupsEnabled),
    maxFilesPerMessage: shape.maxFilesPerMessage.default(
      saved.maxFilesPerMessage,
    ),
    privateAiEnabled: shape.privateAiEnabled.default(saved.privateAiEnabled),
    privateRetentionDays: shape.privateRetentionDays.default(
      saved.privateRetentionDays,
    ),
    scheduledEnabled: shape.scheduledEnabled.default(saved.scheduledEnabled),
    summaryMaxMessages: shape.summaryMaxMessages.default(
      saved.summaryMaxMessages,
    ),
    summaryMinUnread: shape.summaryMinUnread.default(saved.summaryMinUnread),
    translateMaxMessages: shape.translateMaxMessages.default(
      saved.translateMaxMessages,
    ),
  });
};

const SettingsForm = ({
  canEdit,
  saved,
}: {
  canEdit: boolean;
  saved: AdminSettings;
}) => {
  const t = useTranslations("@vitnode/chats.admin.settings");
  const queryClient = useQueryClient();
  const formSchema = React.useMemo(() => schemaWith(saved), [saved]);

  const text = (key: Exclude<Key, "fileKinds">) => ({
    description: t(`${key}.desc`),
    disabled: !canEdit,
    label: t(`${key}.label`),
  });
  const toggle = (id: SwitchKey, tab: Tab) => ({
    component: (props: ItemAutoFormComponentProps) => (
      <AutoFormSwitch {...props} {...text(id)} />
    ),
    id,
    tab,
  });
  const number = (
    id:
      | "globalSlowModeSeconds"
      | "maxFilesPerMessage"
      | "summaryMaxMessages"
      | "summaryMinUnread"
      | "translateMaxMessages",
    tab: Tab,
    range: { max: number; min: number; unitLabel: string },
  ) => ({
    component: (props: ItemAutoFormComponentProps) => (
      <AutoFormNumber {...props} {...text(id)} {...range} />
    ),
    id,
    tab,
  });
  const days = (
    id: "globalRetentionDays" | "privateRetentionDays",
    notes: string[] = [],
  ) => ({
    component: (props: ItemAutoFormComponentProps) => (
      <>
        <AutoFormNullableNumber
          {...props}
          {...text(id)}
          max={3650}
          min={1}
          resumeValue={90}
          toggleLabel={t("keep")}
          unitLabel={t("days")}
        />
        {notes.length > 0 ? (
          <div
            className="text-muted-foreground flex max-w-prose flex-col gap-2 pt-4 text-sm leading-relaxed text-pretty"
            data-slot="auto-form-nested-fields"
          >
            {notes.map(note => (
              <p key={note}>{note}</p>
            ))}
          </div>
        ) : null}
      </>
    ),
    id,
    tab: "retention" as const,
  });

  return (
    <AutoForm
      fieldLayout="split"
      fields={[
        toggle("directEnabled", "features"),
        toggle("groupsEnabled", "features"),
        toggle("scheduledEnabled", "features"),
        {
          component: props => (
            <AutoFormSelect
              {...props}
              {...text("defaultAudience")}
              labels={AUDIENCES.map(value => ({
                label: t(`defaultAudience.${value}`),
                value,
              }))}
            />
          ),
          id: "defaultAudience",
          tab: "features",
        },
        toggle("globalEnabled", "features"),
        toggle("globalReadOnly", "features"),
        number("globalSlowModeSeconds", "features", {
          max: 3600,
          min: 0,
          unitLabel: t("seconds"),
        }),
        toggle("filesEnabled", "files"),
        toggle("globalFilesEnabled", "files"),
        {
          component: props => <FileKindsField {...props} disabled={!canEdit} />,
          id: "fileKinds",
          tab: "files",
        },
        number("maxFilesPerMessage", "files", {
          max: MAX_FILES_PER_MESSAGE,
          min: 1,
          unitLabel: t("files_unit"),
        }),
        days("privateRetentionDays"),
        days("globalRetentionDays", [t("retention_note"), t("access_note")]),
        {
          ...toggle("privateAiEnabled", "ai"),
          component: props => (
            <>
              <AutoFormSwitch {...props} {...text("privateAiEnabled")} />
              <div className="pt-4" data-slot="auto-form-nested-fields">
                <Alert>
                  <AlertTitle>{t("ai_usage.title")}</AlertTitle>
                  <AlertDescription>
                    <p>{t("ai_usage.desc")}</p>
                    <HrefLink
                      className={buttonVariants({
                        className: "mt-3 flex! w-fit no-underline!",
                        size: "sm",
                        variant: "outline",
                      })}
                      href="/admin/core/ai"
                    >
                      {t("ai_usage.open")}
                      <ArrowRightIcon aria-hidden="true" />
                    </HrefLink>
                  </AlertDescription>
                </Alert>
              </div>
            </>
          ),
        },
        toggle("globalAiEnabled", "ai"),
        number("summaryMinUnread", "ai", {
          max: 200,
          min: 1,
          unitLabel: t("messages_unit"),
        }),
        number("summaryMaxMessages", "ai", {
          max: SUMMARY_MAX_MESSAGES,
          min: 10,
          unitLabel: t("messages_unit"),
        }),
        number("translateMaxMessages", "ai", {
          max: TRANSLATE_MAX_MESSAGES,
          min: 1,
          unitLabel: t("messages_unit"),
        }),
      ]}
      formSchema={formSchema}
      // A newer revision, saved here or by someone else, starts the form again.
      key={saved.revision}
      onSubmit={async values => {
        try {
          const next = await saveAdminSettings({
            ...values,
            revision: saved.revision,
          });
          toast.success(t("saved"), { description: t("saved_desc") });
          queryClient.setQueryData(adminSettingsQueryOptions().queryKey, next);
        } catch (error) {
          const isConflict =
            error instanceof ChatsRequestError && error.code === "conflict";
          toast.error(t("failed"), {
            description: t(isConflict ? "conflict" : "failed_desc"),
          });
          if (isConflict) {
            await queryClient.invalidateQueries({
              queryKey: adminSettingsQueryOptions().queryKey,
            });
          }
        }
      }}
      stickyFooter
      submitButtonProps={{ children: t("submit"), disabled: !canEdit }}
      tabs={(["features", "files", "retention", "ai"] as const).map(value => ({
        label: t(`tab.${value}`),
        value,
      }))}
    />
  );
};

/** AdminCP → Chats → Settings. */
export const ChatsSettingsScreen = () => {
  const t = useTranslations("@vitnode/chats.admin.settings");
  const { data } = useSuspenseQuery(adminSettingsQueryOptions());
  const canEdit = useAdminPermission(staffPermissions.admin.settings.canEdit);

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageTitle className="mb-0" desc={t("desc")} h1={t("title")} />
      {canEdit ? null : (
        <Alert>
          <AlertDescription>{t("read_only")}</AlertDescription>
        </Alert>
      )}
      {data.isPrivateStorageReady ? null : (
        <Alert variant="warning">
          <AlertTitle>{t("storage.title")}</AlertTitle>
          <AlertDescription>{t("storage.desc")}</AlertDescription>
        </Alert>
      )}
      <SettingsForm canEdit={canEdit} saved={data} />
    </div>
  );
};
