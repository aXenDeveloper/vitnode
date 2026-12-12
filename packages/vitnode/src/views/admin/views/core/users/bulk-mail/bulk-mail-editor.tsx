import { useSelector } from "@tanstack/react-form";
import { BULK_MAIL_PLACEHOLDER_KEYS } from "@vitnode/api/lib/bulk-mail/const";
import { SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormDatePicker } from "@/components/form/fields/date-picker";
import { AutoFormEditor } from "@/components/form/fields/editor";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormRoles } from "@/components/form/fields/input-roles";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { useFormApi } from "@/components/ui/form";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_BULK_MAIL_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { searchAdminRolesInBrowser } from "@/views/admin/views/core/users/roles/roles-query";

import type { BulkMailFormValues } from "./bulk-mail-form";
import type { AdminBulkMail } from "./bulk-mail-query";

import {
  BulkMailActions,
  useBulkMailErrorToast,
  useRefreshBulkMails,
} from "./bulk-mail-actions";
import {
  BulkMailAudienceCount,
  BulkMailLanguagesField,
  useBulkMailAudienceCount,
} from "./bulk-mail-audience";
import {
  audienceOfForm,
  bulkMailFormSchema,
  contentOfForm,
  inputOfForm,
} from "./bulk-mail-form";
import {
  createAdminBulkMail,
  updateAdminBulkMail,
} from "./bulk-mail-mutations";
import { BulkMailPreview } from "./bulk-mail-preview";

const useFormValues = (): BulkMailFormValues => {
  const { form } = useFormApi();

  return useSelector(form.store, state => state.values as BulkMailFormValues);
};

const useIsDirty = (): boolean => {
  const { form } = useFormApi();

  return useSelector(form.store, state => !state.isDefaultValue);
};

const PlaceholdersHelp = () => {
  const t = useTranslations("admin.bulk_mail.placeholders");

  return (
    <div className="bg-muted/40 flex flex-col gap-2 rounded-lg border p-4">
      <p className="text-sm font-medium">{t("title")}</p>
      <ul className="flex flex-col gap-1">
        {BULK_MAIL_PLACEHOLDER_KEYS.map(key => (
          <li className="text-sm leading-relaxed" key={key}>
            <code className="bg-muted rounded px-1 py-0.5 text-xs">
              {`{${key}}`}
            </code>{" "}
            <span className="text-muted-foreground">{t(key)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** The live count, preview and actions, fed by the unsaved form values. */
const SidePanel = ({
  mail,
  onDeleted,
}: {
  mail?: AdminBulkMail;
  onDeleted: () => Promise<void> | void;
}) => {
  const t = useTranslations("admin.bulk_mail.editor");
  const values = useFormValues();
  const isDirty = useIsDirty();
  const content = contentOfForm(values);
  const countQuery = useBulkMailAudienceCount({
    audience: audienceOfForm(values),
    kind: values.kind,
  });

  return (
    <div className="flex flex-col gap-6 lg:sticky lg:top-4">
      <BulkMailAudienceCount kind={values.kind} query={countQuery} />
      {mail ? (
        <Frame>
          <FrameHeader>
            <FrameTitle render={<h2 />}>{t("actions_title")}</FrameTitle>
          </FrameHeader>
          <FramePanel className="p-4">
            <BulkMailActions
              audienceCount={countQuery.data ?? null}
              isDirty={isDirty}
              mail={mail}
              onDeleted={onDeleted}
            />
          </FramePanel>
        </Frame>
      ) : (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("save_to_send")}
        </p>
      )}
      <BulkMailPreview {...content} kind={values.kind} />
    </div>
  );
};

/**
 * The full-page editor of a draft or scheduled mail: kind, subject and
 * message per language, notice reason, audience, then test, schedule or
 * send. Creating saves a draft and opens it.
 */
export const BulkMailEditor = ({
  mail,
  onCreated,
  onDeleted,
}: {
  mail?: AdminBulkMail;
  onCreated: (id: number) => Promise<void> | void;
  onDeleted: () => Promise<void> | void;
}) => {
  const t = useTranslations("admin.bulk_mail.editor");
  const showError = useBulkMailErrorToast();
  const refresh = useRefreshBulkMails();
  const canCreate = useAdminStaffPermission(ADMIN_BULK_MAIL_PERMISSIONS.create);
  const formSchema = bulkMailFormSchema({
    mail,
    messages: { noticeReason: t("notice_reason.required") },
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    formApi,
  ) => {
    const input = inputOfForm(values);
    const result = mail
      ? await updateAdminBulkMail(mail.id, input)
      : await createAdminBulkMail(input);
    if (isAdminMutationError(result)) {
      showError(result.error);

      return;
    }

    formApi.reset(formApi.state.values);
    await refresh();
    toast.success(mail ? t("saved") : t("created"), {
      description: mail ? t("saved_desc") : t("created_desc"),
    });
    if (!mail) await onCreated(result.data.id);
  };

  return (
    <AutoForm
      className="flex flex-col gap-0"
      fields={[
        {
          id: "kind",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              label={t("kind.label")}
              labels={[
                {
                  description: t("kind.newsletter_desc"),
                  label: t("kind.newsletter"),
                  value: "newsletter",
                },
                {
                  description: t("kind.notice_desc"),
                  label: t("kind.notice"),
                  value: "notice",
                },
              ]}
              variant="blocks"
            />
          ),
        },
        {
          id: "noticeReason",
          hidden: values => values.kind !== "notice",
          component: props => (
            <AutoFormTextarea
              {...props}
              description={t("notice_reason.desc")}
              label={t("notice_reason.label")}
            />
          ),
        },
        {
          id: "subject",
          component: props => (
            <AutoFormInput {...props} label={t("subject")} multiLang />
          ),
        },
        {
          id: "body",
          component: props => (
            <AutoFormEditor
              {...props}
              className="min-h-64"
              format="json"
              label={t("body")}
              multiLang
            />
          ),
        },
        {
          id: "roleIds",
          component: props => (
            <AutoFormRoles
              {...props}
              description={t("audience.roles_desc")}
              label={t("audience.roles")}
              multiple
              search={searchAdminRolesInBrowser}
              selected={mail?.audienceRoles ?? []}
            />
          ),
        },
        {
          id: "languages",
          component: props => (
            <BulkMailLanguagesField
              {...props}
              description={t("audience.languages_desc")}
              label={t("audience.languages")}
            />
          ),
        },
        ...(
          [
            "joinedAfter",
            "joinedBefore",
            "lastSeenAfter",
            "lastSeenBefore",
          ] as const
        ).map(id => ({
          id,
          component: (props: Parameters<typeof AutoFormDatePicker>[0]) => (
            <AutoFormDatePicker {...props} label={t(`audience.${id}`)} />
          ),
        })),
        {
          id: "emailVerifiedOnly",
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("audience.verified_desc")}
              label={t("audience.verified")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      id={mail ? `bulk-mail-${mail.id}` : "bulk-mail-new"}
      layout={rendered => (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
          <div className="flex min-w-0 flex-col gap-6">
            <Frame>
              <FrameHeader>
                <FrameTitle render={<h2 />}>{t("message_title")}</FrameTitle>
                <FrameDescription>{t("message_desc")}</FrameDescription>
              </FrameHeader>
              <FramePanel className="flex flex-col gap-6 p-4">
                {rendered.kind}
                {rendered.noticeReason}
                {rendered.subject}
                {rendered.body}
                <PlaceholdersHelp />
              </FramePanel>
            </Frame>
            <Frame>
              <FrameHeader>
                <FrameTitle render={<h2 />}>{t("audience_title")}</FrameTitle>
                <FrameDescription>{t("audience_desc")}</FrameDescription>
              </FrameHeader>
              <FramePanel className="flex flex-col gap-6 p-4">
                {rendered.roleIds}
                {rendered.languages}
                <div className="grid gap-4 sm:grid-cols-2">
                  {rendered.joinedAfter}
                  {rendered.joinedBefore}
                  {rendered.lastSeenAfter}
                  {rendered.lastSeenBefore}
                </div>
                {rendered.emailVerifiedOnly}
              </FramePanel>
            </Frame>
          </div>
          <SidePanel mail={mail} onDeleted={onDeleted} />
        </div>
      )}
      onSubmit={onSubmit}
      stickyFooter={canCreate}
      submitButtonProps={{
        children: (
          <>
            <SaveIcon aria-hidden="true" />
            {mail ? t("save") : t("create")}
          </>
        ),
        disabled: !canCreate,
      }}
    />
  );
};
