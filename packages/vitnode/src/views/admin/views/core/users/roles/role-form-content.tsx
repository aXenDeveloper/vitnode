import type { NewMemberLinkPolicy } from "@vitnode/api/lib/moderation/spam/const";
import type { EditorUploadKind } from "@vitnode/api/lib/shared/editor-uploads";

import { useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { AiActionTranslate } from "@/lib/ai/action-text";
import type { AdminAiRoleAccessInput } from "@/views/admin/views/core/ai/ai-mutations";
import type {
  AdminAiRoleAccess,
  adminAiRoleAccessQueryOptions,
} from "@/views/admin/views/core/ai/ai-query";
import type { AdminRoleReactionsInput } from "@/views/admin/views/core/reactions/reactions-mutations";
import type { AdminRoleReactions } from "@/views/admin/views/core/reactions/reactions-query";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { AutoForm } from "@/components/form/auto-form";
import { SettingsEditorLayout } from "@/components/settings-editor/layout";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { useDialog } from "@/components/ui/dialog";
import { useAdminIdentity } from "@/tanstack/admin/identity";
import { RouteMessages } from "@/tanstack/i18n/route-messages";
import { adminRoleReactionsQueryOptions } from "@/views/admin/views/core/reactions/reactions-query";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_ROLE_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import { aiFields, aiSearchText, aiShape, aiValuesOf } from "./role-ai-fields";
import {
  roleSearchText,
  roleSettingsCategories,
  SANCTIONS_ROW,
} from "./role-form-categories";
import { roleFormFields } from "./role-form-fields";
import {
  EDITOR_UPLOAD_FIELD_IDS,
  editorUploadKindsOf,
  roleFormSchema,
} from "./role-form-schema";
import {
  rolePluginSettingsForm,
  rolePluginSettingsNamespaces,
} from "./role-plugin-settings-fields";
import {
  type AdminRolePluginSettingInput,
  type AdminRolePluginSettings,
  adminRolePluginSettingsQueryOptions,
} from "./role-plugin-settings-query";
import {
  roleReactionsFields,
  roleReactionsShape,
  roleReactionsValuesOf,
} from "./role-reactions-fields";
import { RoleSanctions } from "./role-sanctions";

export {
  ROLE_DEFAULT_AVATAR_SIZE_KB,
  ROLE_DEFAULT_COVER_SIZE_KB,
  ROLE_IMAGE_SIZE_MAX_KB,
} from "./role-form-schema";

export type AdminRoleAiValues = Omit<AdminAiRoleAccessInput, "roleId">;

/** The shape the roles API takes, as the form produces it. */
export interface AdminRoleFormValues {
  ai?: AdminRoleAiValues;
  allowBrowseAnonymously: boolean;
  allowCloseOwnContent: boolean;
  allowDeleteAccount?: boolean;
  allowDeleteOwnContent: boolean;
  allowEditOwnContent: boolean;
  allowEditPersonalInfo: boolean;
  allowHideOwnContent: boolean;
  allowMentions: boolean;
  /** Members may suggest tags; staff approve them. */
  allowSuggestTags: boolean;
  allowUploadAvatar: boolean;
  allowUploadCover: boolean;
  allowUploadFiles: boolean;
  /** The word filter leaves this role's posts, names and headlines alone. */
  bypassWordFilter: boolean;
  color: string;
  /** What members may upload into editors. */
  editorUploadKinds: EditorUploadKind[];
  editOwnContentMinutes: null | number;
  forceBrowseAnonymously: boolean;
  maxAvatarSize: number;
  maxCoverSize: number;
  /** Members one member may follow; `null` is unlimited. */
  maxFollowing: null | number;
  maxMentionsPerItem: null | number;
  maxStorageForSubmit: null | number;
  name: { languageCode: string; value: string }[];
  /** Links from members below the trust threshold: allow, moderate or reject. */
  newMemberLinks: NewMemberLinkPolicy;
  /** The settings plugins add, saved with `PUT /admin/roles/{id}/settings`. */
  pluginSettings?: AdminRolePluginSettingInput[];
  prefix: string;
  /** The Reactions tab, saved with `PUT /admin/reactions/roles/{roleId}`. */
  reactions?: AdminRoleReactionsInput;
  /** Members must set up two-factor sign-in before they can go on. */
  requireMfa: boolean;
  totalMaxStorage: null | number;
}

/** The row an edit re-opens with. Absent for a create. */
export interface AdminRoleFormData {
  allowBrowseAnonymously: boolean;
  allowCloseOwnContent: boolean;
  allowDeleteAccount?: boolean;
  allowDeleteOwnContent: boolean;
  allowEditOwnContent: boolean;
  allowEditPersonalInfo: boolean;
  allowHideOwnContent: boolean;
  allowMentions: boolean;
  allowSuggestTags?: boolean;
  allowUploadAvatar: boolean;
  allowUploadCover: boolean;
  allowUploadFiles: boolean;
  bypassWordFilter?: boolean;
  color: null | string;
  editorUploadKinds: string[];
  editOwnContentMinutes: null | number;
  forceBrowseAnonymously: boolean;
  guest?: boolean;
  id: number;
  maxAvatarSize: number;
  maxCoverSize: number;
  maxFollowing: null | number;
  maxMentionsPerItem: null | number;
  maxStorageForSubmit: null | number;
  name: { languageCode: string; name: string }[];
  newMemberLinks?: NewMemberLinkPolicy;
  prefix: null | string;
  requireMfa?: boolean;
  totalMaxStorage: null | number;
}

export interface AdminRoleFormProps {
  ai?: AdminAiRoleAccess;
  data?: AdminRoleFormData;
  /**
   * Performs the write. `id` is absent until the role exists: call `onCreated`
   * once it does, so saving again after a later step failed updates that role.
   */
  onSave: (args: {
    id?: number;
    onCreated: (id: number) => void;
    values: AdminRoleFormValues;
  }) => Promise<AdminMutationResult<unknown>>;
  /** Called once, after a save the API accepted. */
  onSaved?: () => void;
  /** The settings plugins add, one sidebar category per plugin. */
  pluginSettings?: AdminRolePluginSettings;
  /** The role's reaction settings; adds the Reactions tab. */
  reactions?: AdminRoleReactions;
}

export const AdminRoleFormContent = ({
  ai,
  data,
  onSave,
  onSaved,
  pluginSettings,
  reactions,
}: AdminRoleFormProps) => {
  const t = useTranslations("admin.role");
  const tAll = useTranslations() as unknown as AiActionTranslate;
  const plugins = rolePluginSettingsForm({
    plugins: pluginSettings ?? [],
    t: tAll,
    unlimitedLabel: t("form.plugin_settings.unlimited"),
  });
  const tCore = useTranslations("core.global.errors");
  const { setIsDirty, setOpen } = useDialog();
  // Guests never sign in.
  const hasAccounts = !data?.guest;
  const canSanction = useAdminStaffPermission(ADMIN_ROLE_PERMISSIONS.sanctions);
  const sanctionedRoleId = data && hasAccounts && canSanction ? data.id : null;

  const formSchema = roleFormSchema({
    data,
    shapes: {
      ...aiShape(ai),
      ...roleReactionsShape(reactions),
      ...plugins.shape,
    },
    t,
    tCore,
  });

  const createdIdRef = React.useRef<number>(undefined);

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const {
      [EDITOR_UPLOAD_FIELD_IDS.attachment]: _attachment,
      [EDITOR_UPLOAD_FIELD_IDS.image]: _image,
      [EDITOR_UPLOAD_FIELD_IDS.video]: _video,
      ...rest
    } = values;
    const result = await onSave({
      id: data?.id ?? createdIdRef.current,
      onCreated: id => {
        createdIdRef.current = id;
      },
      values: {
        ...rest,
        editorUploadKinds: editorUploadKindsOf(values),
        ai: ai ? aiValuesOf(ai, values) : undefined,
        pluginSettings: pluginSettings ? plugins.valuesOf(values) : undefined,
        reactions: reactions ? roleReactionsValuesOf(values) : undefined,
      },
    });

    if ("error" in result) {
      if (isAdminConfirmationCancelled(result.error)) return;
      toast.error(tCore("title"), {
        description: tCore("internal_server_error"),
      });

      return;
    }

    toast.success(t(data ? "edit.success" : "create.success"), {
      description: t(data ? "edit.success_desc" : "create.success_desc"),
    });
    setIsDirty?.(false);
    setOpen?.(false);
    onSaved?.();
  };

  const categories = roleSettingsCategories({
    ai,
    hasAccounts,
    hasReactions: !!reactions,
    pluginCategories: plugins.categories,
    sanctionedRoleId,
    t,
  });

  return (
    <AutoForm
      // The layout's footer sits flush under the scrolling body.
      className="gap-0"
      fields={[
        ...roleFormFields({ hasAccounts, t }),
        ...(ai ? aiFields(ai, t, tAll) : []),
        ...(reactions ? roleReactionsFields(t) : []),
        ...plugins.fields,
      ]}
      formSchema={formSchema}
      layout={rendered => (
        <SettingsEditorLayout
          categories={categories}
          label={t("settings.nav")}
          noResultsHint={t("settings.no_results_hint")}
          // Beside the form, not in it: a restriction is sent on its own.
          rendered={
            sanctionedRoleId === null
              ? rendered
              : {
                  ...rendered,
                  [SANCTIONS_ROW]: <RoleSanctions roleId={sanctionedRoleId} />,
                }
          }
          searchText={{
            ...roleSearchText(t),
            ...aiSearchText(ai, t, tAll),
            ...plugins.searchText,
          }}
          submitLabel={t(`${data ? "edit" : "create"}.submit`)}
        />
      )}
      onSubmit={onSubmit}
    />
  );
};

export type AdminRoleAiAccessQuery = (
  roleId: null | number,
) => ReturnType<typeof adminAiRoleAccessQueryOptions>;

/** Loads at most `MAX` namespaces per request; more plugins nest another batch. */
const PluginMessages = ({
  children,
  namespaces,
}: {
  children: React.ReactNode;
  namespaces: readonly string[];
}) => {
  const MAX = 16;
  if (namespaces.length <= MAX) {
    return (
      <RouteMessages inherit namespaces={namespaces}>
        {children}
      </RouteMessages>
    );
  }

  return (
    <RouteMessages inherit namespaces={namespaces.slice(0, MAX)}>
      <PluginMessages namespaces={namespaces.slice(MAX)}>
        {children}
      </PluginMessages>
    </RouteMessages>
  );
};

const AdminRoleFormWithReactions = (
  props: Omit<AdminRoleFormProps, "pluginSettings" | "reactions">,
) => {
  const adminUserId = useAdminIdentity();
  const roleId = props.data?.id ?? null;
  const [{ data: reactions }, { data: pluginSettings }] = useSuspenseQueries({
    queries: [
      adminRoleReactionsQueryOptions(adminUserId, roleId),
      adminRolePluginSettingsQueryOptions(adminUserId, roleId),
    ],
  });

  return (
    <PluginMessages namespaces={rolePluginSettingsNamespaces(pluginSettings)}>
      <AdminRoleFormContent
        pluginSettings={pluginSettings}
        reactions={reactions}
        {...props}
      />
    </PluginMessages>
  );
};

const AdminRoleFormWithAi = ({
  aiAccessQuery,
  ...props
}: Omit<AdminRoleFormProps, "ai" | "pluginSettings" | "reactions"> & {
  aiAccessQuery: AdminRoleAiAccessQuery;
}) => {
  const { data } = useSuspenseQuery(aiAccessQuery(props.data?.id ?? null));

  return <AdminRoleFormWithReactions ai={data} {...props} />;
};

export const AdminRoleFormDialogContent = ({
  aiAccessQuery,
  ...props
}: Omit<AdminRoleFormProps, "ai" | "pluginSettings" | "reactions"> & {
  aiAccessQuery?: AdminRoleAiAccessQuery;
}) =>
  aiAccessQuery ? (
    <AdminRoleFormWithAi aiAccessQuery={aiAccessQuery} {...props} />
  ) : (
    <AdminRoleFormWithReactions {...props} />
  );
