import type {
  AnnouncementInput,
  AnnouncementTarget,
} from "@vitnode/api/lib/announcements/const";

import {
  ArrowClockwiseIcon,
  FloppyDiskIcon,
  GlobeIcon,
  RocketLaunchIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import {
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_LIMITS,
  ANNOUNCEMENT_TONES,
  isInternalAnnouncementHref,
} from "@vitnode/api/lib/announcements/const";
import { multiLangValueSchema } from "@vitnode/api/lib/helpers/multi-lang";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { RoleOption } from "@/components/form/fields/roles";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormRoles } from "@/components/form/fields/input-roles";
import { AutoFormNumber } from "@/components/form/fields/number";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { roleOptionName } from "@/components/form/fields/roles";
import { AutoFormSelect } from "@/components/form/fields/select";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useFormApi } from "@/components/ui/form";
import { PageTitle } from "@/components/ui/page-title";
import { AnnouncementNotice } from "@/views/announcements/announcement-notice";

import type { KnownTarget } from "./announcement-target-picker";
import type {
  ModcpAnnouncement,
  ModcpAnnouncementAccess,
} from "./announcements-api";

import { useAnnouncementErrorMessage } from "./announcement-errors";
import { AnnouncementStatusBadge } from "./announcement-status-badge";
import { AnnouncementTargetPicker } from "./announcement-target-picker";
import { pickAnnouncementText } from "./announcement-text";
import {
  announcementAccessQueryOptions,
  announcementQueryOptions,
  announcementRolesQueryOptions,
  ANNOUNCEMENTS_MODCP_ROOT,
  createAnnouncementRequest,
  searchAnnouncementRoles,
  updateAnnouncementRequest,
} from "./announcements-api";
import { useFamilyLabel } from "./modcp-announcements-content";

const zodTarget = z.object({
  family: z.string(),
  includeDescendants: z.boolean(),
  resourceId: z.string(),
});

const subscribeNothing = () => () => undefined;

/** The browser's time zone and its current UTC offset, e.g. `Europe/Warsaw (UTC+01:00)`. */
const useTimeZoneLabel = (): null | string =>
  React.useSyncExternalStore(
    subscribeNothing,
    () => {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const minutes = -new Date().getTimezoneOffset();
      const sign = minutes >= 0 ? "+" : "-";
      const abs = Math.abs(minutes);
      const offset = `${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;

      return `${zone} (UTC${sign}${offset})`;
    },
    () => null,
  );

const newRequestKey = () =>
  globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 32);

/** The live preview: the notice as readers will see it, in the language being edited first. */
const LivePreview = ({
  familyLabel,
}: {
  familyLabel: (family: string) => string;
}) => {
  const t = useTranslations("core.moderation.announcements");
  const tPublic = useTranslations("core.announcements");
  const locale = useLocale();
  const { form } = useFormApi();
  const values = useSelector(form.store, state => state.values) as {
    audience: (typeof ANNOUNCEMENT_AUDIENCES)[number];
    body: { languageCode: string; value: string }[];
    ctaHref: string;
    ctaLabel: { languageCode: string; value: string }[];
    dismissible: boolean;
    placement: "scoped" | "site";
    roleIds: number[];
    targets: AnnouncementTarget[];
    title: { languageCode: string; value: string }[];
    tone: (typeof ANNOUNCEMENT_TONES)[number];
  };
  const title = pickAnnouncementText(values.title, locale);
  const ctaLabel = pickAnnouncementText(values.ctaLabel, locale);
  const href = values.ctaHref.trim();

  return (
    <section
      aria-labelledby="announcement-preview-title"
      className="flex flex-col gap-3"
    >
      <h2
        className="text-muted-foreground text-sm font-medium"
        id="announcement-preview-title"
      >
        {t("editor.preview")}
      </h2>
      <Card size="sm">
        <CardContent>
          <AnnouncementNotice
            body={pickAnnouncementText(values.body, locale)}
            cta={
              href && ctaLabel && isInternalAnnouncementHref(href)
                ? { href, label: ctaLabel }
                : null
            }
            dismissLabel=""
            previewDismiss={values.dismissible}
            regionLabel={tPublic("region_label")}
            title={title || t("editor.preview_empty")}
            tone={values.tone}
          />
        </CardContent>
      </Card>
      <dl className="text-muted-foreground flex flex-col gap-1 text-sm leading-relaxed">
        <div className="flex gap-2">
          <dt className="font-medium">{t("editor.summary_where")}</dt>
          <dd className="min-w-0">
            {values.placement === "site"
              ? t("placement.site")
              : values.targets.length === 0
                ? t("editor.summary_no_targets")
                : t("editor.summary_targets", {
                    count: values.targets.length,
                    families: [
                      ...new Set(
                        values.targets.map(target =>
                          familyLabel(target.family),
                        ),
                      ),
                    ].join(", "),
                  })}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-medium">{t("editor.summary_who")}</dt>
          <dd>
            {values.audience === "roles"
              ? t("editor.summary_roles", { count: values.roleIds.length })
              : t(`audience.${values.audience}`)}
          </dd>
        </div>
      </dl>
    </section>
  );
};

const EditorFooter = ({
  canPublish,
  published,
}: {
  canPublish: boolean;
  published: boolean;
}) => {
  const t = useTranslations("core.moderation.announcements.editor");
  const { form } = useFormApi();
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);
  const [intent, setIntent] = React.useState<"draft" | "publish">("draft");

  return (
    <div className="bg-background/95 sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t py-3 pb-[max(--spacing(3),env(safe-area-inset-bottom))] backdrop-blur">
      {published ? null : (
        <Button
          disabled={isSubmitting && intent !== "draft"}
          isLoading={isSubmitting && intent === "draft"}
          name="intent"
          onClick={() => {
            setIntent("draft");
          }}
          type="submit"
          value="draft"
          variant="outline"
        >
          <FloppyDiskIcon aria-hidden="true" weight="duotone" />
          {t("save_draft")}
        </Button>
      )}
      <Button
        disabled={!canPublish || (isSubmitting && intent !== "publish")}
        isLoading={isSubmitting && intent === "publish"}
        name="intent"
        onClick={() => {
          setIntent("publish");
        }}
        type="submit"
        value="publish"
      >
        <RocketLaunchIcon aria-hidden="true" weight="duotone" />
        {published ? t("save_live") : t("publish")}
      </Button>
    </div>
  );
};

interface EditorProps {
  access: ModcpAnnouncementAccess;
  announcement: ModcpAnnouncement | null;
  description: string;
  title: string;
}

const AnnouncementEditorForm = ({
  access,
  announcement,
  description,
  title,
}: EditorProps) => {
  const t = useTranslations("core.moderation.announcements");
  const tErrors = useTranslations("core.global.errors");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const errorMessage = useAnnouncementErrorMessage();
  const familyLabel = useFamilyLabel(access);
  const timeZone = useTimeZoneLabel();
  const [requestKey] = React.useState(newRequestKey);
  const [conflict, setConflict] = React.useState(false);
  const [refusal, setRefusal] = React.useState<null | {
    code: string;
    denied: string[];
  }>(null);
  const [confirmSite, setConfirmSite] = React.useState<
    (() => Promise<void>) | null
  >(null);
  const [confirming, setConfirming] = React.useState(false);
  const [confirmRelease, setConfirmRelease] = React.useState<
    (() => void) | null
  >(null);
  const roles = useQuery(
    announcementRolesQueryOptions(announcement?.roleIds ?? []),
  );

  const canSite = access.site.manage;
  const canScoped = access.families.some(family => family.manage);
  const published = announcement !== null && announcement.publishedAt !== null;
  const canPublish = announcement
    ? announcement.permissions.publish
    : access.site.publish || access.families.some(family => family.publish);

  const known: Record<string, KnownTarget> = Object.fromEntries(
    (announcement?.targets ?? []).map(target => [
      `${target.family}|${target.resourceId}`,
      { context: target.context, label: target.label },
    ]),
  );
  const labelOf = (target: AnnouncementTarget) =>
    known[`${target.family}|${target.resourceId}`]?.label ?? target.resourceId;

  const formSchema = z
    .object({
      title: multiLangValueSchema({ maxLength: ANNOUNCEMENT_LIMITS.titleMax })
        .refine(value => value.some(item => item.value.trim()), {
          message: tErrors("field_required"),
        })
        .default(announcement?.title ?? []),
      body: multiLangValueSchema({
        maxLength: ANNOUNCEMENT_LIMITS.bodyMax,
      }).default(announcement?.body ?? []),
      ctaLabel: multiLangValueSchema({
        maxLength: ANNOUNCEMENT_LIMITS.ctaLabelMax,
      }).default(announcement?.ctaLabel ?? []),
      ctaHref: z
        .string()
        .trim()
        .max(ANNOUNCEMENT_LIMITS.ctaHrefMax)
        .refine(value => value === "" || isInternalAnnouncementHref(value), {
          message: t("editor.cta_href_invalid"),
        })
        .default(announcement?.ctaHref ?? ""),
      tone: z.enum(ANNOUNCEMENT_TONES).default(announcement?.tone ?? "info"),
      dismissible: z.boolean().default(announcement?.dismissible ?? true),
      priority: z
        .number()
        .int()
        .min(ANNOUNCEMENT_LIMITS.priorityMin)
        .max(ANNOUNCEMENT_LIMITS.priorityMax)
        .default(announcement?.priority ?? 0),
      startsAt: z
        .string()
        .nullable()
        .default(announcement?.startsAt ?? null),
      endsAt: z
        .string()
        .nullable()
        .default(announcement?.endsAt ?? null),
      audience: z
        .enum(ANNOUNCEMENT_AUDIENCES)
        .default(announcement?.audience ?? "everyone"),
      roleIds: z
        .array(z.number().int())
        .max(ANNOUNCEMENT_LIMITS.maxRoles)
        .default(announcement?.roleIds ?? []),
      placement: z
        .enum(["site", "scoped"])
        .default(announcement?.placement ?? (canSite ? "site" : "scoped")),
      targets: z
        .array(zodTarget)
        .max(ANNOUNCEMENT_LIMITS.maxTargets)
        .default(
          (announcement?.targets ?? []).map(
            ({ family, includeDescendants, resourceId }) => ({
              family,
              includeDescendants,
              resourceId,
            }),
          ),
        ),
    })
    .superRefine((value, ctx) => {
      if (
        value.startsAt &&
        value.endsAt &&
        Date.parse(value.endsAt) <= Date.parse(value.startsAt)
      ) {
        ctx.addIssue({
          code: "custom",
          message: t("editor.ends_before_start"),
          path: ["endsAt"],
        });
      }
      if (value.ctaHref && !value.ctaLabel.some(item => item.value.trim())) {
        ctx.addIssue({
          code: "custom",
          message: t("editor.cta_label_required"),
          path: ["ctaLabel"],
        });
      }
      if (value.audience === "roles" && value.roleIds.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: t("editor.roles_required"),
          path: ["roleIds"],
        });
      }
      if (value.placement === "scoped" && value.targets.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: t("editor.targets_required"),
          path: ["targets"],
        });
      }
    });

  const toInput = (values: z.infer<typeof formSchema>): AnnouncementInput => ({
    audience: values.audience,
    body: values.body,
    ctaHref: values.ctaHref === "" ? null : values.ctaHref,
    ctaLabel: values.ctaLabel,
    dismissible: values.dismissible,
    endsAt: values.endsAt,
    placement: values.placement,
    priority: values.priority,
    roleIds: values.audience === "roles" ? values.roleIds : [],
    startsAt: values.startsAt,
    targets: values.placement === "scoped" ? values.targets : [],
    title: values.title,
    tone: values.tone,
  });

  const save = async (
    values: z.infer<typeof formSchema>,
    intent: "draft" | "publish",
  ) => {
    setRefusal(null);
    const input = toInput(values);
    const result = announcement
      ? await updateAnnouncementRequest(announcement.id, {
          announcement: input,
          intent,
          version: announcement.version,
        })
      : await createAnnouncementRequest({
          announcement: input,
          intent,
          requestKey,
        });

    if ("error" in result) {
      if (result.error.code === "announcement_conflict") {
        setConflict(true);
      } else {
        setRefusal({
          code: result.error.code,
          denied: (result.error.denied ?? []).map(labelOf),
        });
      }
      toast.error(t("editor.save_error"), {
        description: errorMessage(result.error.code),
      });

      return;
    }

    await queryClient.invalidateQueries({ queryKey: ANNOUNCEMENTS_MODCP_ROOT });
    const saved = result.ok;
    toast.success(
      intent === "publish" && !published
        ? saved.status === "scheduled"
          ? t("editor.scheduled")
          : t("editor.published")
        : t("editor.saved"),
      {
        description: pickAnnouncementText(saved.title, locale),
      },
    );
    await navigate({ to: "/modcp/announcements" });
  };

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    _form,
    { intent: raw },
  ) => {
    const intent = raw === "publish" ? "publish" : "draft";
    // A site-wide publish reaches every page: say exactly who sees it first.
    if (intent === "publish" && values.placement === "site" && !published) {
      await new Promise<void>(resolve => {
        setConfirmSite(() => async () => {
          await save(values, intent);
          resolve();
        });
        setConfirmRelease(() => resolve);
      });

      return;
    }
    await save(values, intent);
  };
  const audienceText = (values: { audience: string; roleIds: number[] }) =>
    values.audience === "roles"
      ? (roles.data ?? [])
          .filter(role => values.roleIds.includes(role.id))
          .map(role => roleOptionName(role as RoleOption, locale))
          .join(", ")
      : t(`audience.${values.audience as "everyone"}`);

  return (
    <div className="flex flex-col gap-6">
      <PageTitle className="mb-0" desc={description} h1={title}>
        {announcement ? (
          <AnnouncementStatusBadge status={announcement.status} />
        ) : null}
      </PageTitle>

      {conflict ? (
        <Alert role="alert" variant="warning">
          <AlertTitle>{t("editor.conflict_title")}</AlertTitle>
          <AlertDescription>{t("editor.conflict_desc")}</AlertDescription>
          <div className="pt-2">
            <Button
              onClick={async () => {
                await queryClient.invalidateQueries({
                  queryKey: ANNOUNCEMENTS_MODCP_ROOT,
                });
                setConflict(false);
              }}
              size="sm"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden="true" weight="duotone" />
              {t("editor.conflict_reload")}
            </Button>
          </div>
        </Alert>
      ) : null}

      {refusal ? (
        <Alert role="alert" variant="destructive">
          <AlertTitle>{errorMessage(refusal.code)}</AlertTitle>
          {refusal.denied.length > 0 ? (
            <AlertDescription>
              {t("editor.denied_targets", { names: refusal.denied.join(", ") })}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <AutoForm
        className="gap-0"
        fields={[
          {
            id: "title",
            component: props => (
              <AutoFormInput {...props} label={t("editor.title")} multiLang />
            ),
          },
          {
            id: "body",
            component: props => (
              <AutoFormTextarea
                {...props}
                description={t("editor.body_desc", {
                  max: ANNOUNCEMENT_LIMITS.bodyMax,
                })}
                label={t("editor.body")}
                multiLang
              />
            ),
          },
          {
            id: "ctaLabel",
            component: props => (
              <AutoFormInput
                {...props}
                label={t("editor.cta_label")}
                multiLang
              />
            ),
          },
          {
            id: "ctaHref",
            component: props => (
              <AutoFormInput
                {...props}
                label={t("editor.cta_href")}
                placeholder="/forum/rules"
                tip={t("editor.cta_href_tip")}
              />
            ),
          },
          {
            id: "tone",
            component: props => (
              <AutoFormSelect
                {...props}
                label={t("editor.tone")}
                labels={ANNOUNCEMENT_TONES.map(value => ({
                  label: t(`tones.${value}`),
                  value,
                }))}
              />
            ),
          },
          {
            id: "dismissible",
            component: props => (
              <AutoFormSwitch
                {...props}
                description={t("editor.dismissible_desc")}
                label={t("editor.dismissible")}
              />
            ),
          },
          {
            id: "priority",
            component: props => (
              <AutoFormNumber
                {...props}
                label={t("editor.priority")}
                tip={t("editor.priority_tip")}
              />
            ),
          },
          {
            id: "startsAt",
            component: props => (
              <AutoFormDateTime
                {...props}
                description={t("editor.starts_desc")}
                label={t("editor.starts_at")}
              />
            ),
          },
          {
            id: "endsAt",
            component: props => (
              <AutoFormDateTime
                {...props}
                description={t("editor.ends_desc")}
                label={t("editor.ends_at")}
              />
            ),
          },
          {
            id: "audience",
            component: props => (
              <AutoFormRadioGroup
                {...props}
                label={t("editor.audience")}
                labels={ANNOUNCEMENT_AUDIENCES.map(value => ({
                  description: t(`audience_desc.${value}`),
                  label: t(`audience.${value}`),
                  value,
                }))}
              />
            ),
          },
          {
            id: "roleIds",
            hidden: values => values.audience !== "roles",
            component: props => (
              <AutoFormRoles
                {...props}
                label={t("editor.roles")}
                multiple
                search={async value => await searchAnnouncementRoles(value)}
                selected={roles.data ?? []}
              />
            ),
          },
          {
            id: "placement",
            component: props => (
              <AutoFormRadioGroup
                {...props}
                label={t("editor.placement")}
                labels={[
                  {
                    description: t("editor.placement_site_desc"),
                    disabled: !canSite,
                    label: t("placement.site"),
                    tip: canSite ? undefined : t("unavailable.site_denied"),
                    value: "site",
                  },
                  {
                    description: t("editor.placement_scoped_desc"),
                    disabled: !canScoped,
                    label: t("placement.scoped"),
                    value: "scoped",
                  },
                ]}
                variant="blocks"
              />
            ),
          },
          {
            id: "targets",
            hidden: values => values.placement !== "scoped",
            component: props => (
              <AnnouncementTargetPicker
                {...props}
                access={access}
                description={t("editor.targets_desc")}
                familyLabel={familyLabel}
                known={known}
                label={t("editor.targets")}
              />
            ),
          },
        ]}
        formSchema={formSchema}
        id={
          announcement ? `announcement-${announcement.id}` : "announcement-new"
        }
        layout={rendered => (
          <>
            <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div className="flex min-w-0 flex-col gap-8">
                <fieldset className="flex flex-col gap-5">
                  <legend className="mb-3 text-base font-semibold">
                    {t("editor.section_message")}
                  </legend>
                  {rendered.title}
                  {rendered.body}
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      {rendered.ctaLabel}
                    </div>
                    <div className="flex flex-col gap-2">
                      {rendered.ctaHref}
                    </div>
                  </div>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">{rendered.tone}</div>
                    <div className="flex flex-col gap-2">
                      {rendered.priority}
                    </div>
                  </div>
                  {rendered.dismissible}
                </fieldset>
                <fieldset className="flex flex-col gap-5">
                  <legend className="mb-3 text-base font-semibold">
                    {t("editor.section_schedule")}
                  </legend>
                  <p className="text-muted-foreground flex min-h-6 items-center gap-2 text-sm leading-relaxed">
                    <GlobeIcon
                      aria-hidden="true"
                      className="size-4 shrink-0"
                      weight="duotone"
                    />
                    <span>
                      {timeZone
                        ? t("editor.timezone", { zone: timeZone })
                        : t("editor.timezone_utc")}
                    </span>
                  </p>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      {rendered.startsAt}
                    </div>
                    <div className="flex flex-col gap-2">{rendered.endsAt}</div>
                  </div>
                </fieldset>
                <fieldset className="flex flex-col gap-5">
                  <legend className="mb-3 text-base font-semibold">
                    {t("editor.section_placement")}
                  </legend>
                  {rendered.placement}
                  {rendered.targets}
                  {rendered.audience}
                  {rendered.roleIds}
                </fieldset>
              </div>
              <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
                <LivePreview familyLabel={familyLabel} />
              </aside>
            </div>
            <EditorFooter canPublish={canPublish} published={published} />
            <AlertDialog
              onOpenChange={open => {
                if (open || confirming) return;
                setConfirmSite(null);
                confirmRelease?.();
                setConfirmRelease(null);
              }}
              open={confirmSite !== null}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {t("editor.confirm_site_title")}
                  </AlertDialogTitle>
                  <ConfirmSiteDescription audienceText={audienceText} />
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <Button
                    disabled={confirming}
                    onClick={() => {
                      setConfirmSite(null);
                      confirmRelease?.();
                      setConfirmRelease(null);
                    }}
                    variant="ghost"
                  >
                    {t("editor.confirm_cancel")}
                  </Button>
                  <Button
                    isLoading={confirming}
                    onClick={async () => {
                      if (!confirmSite) return;
                      setConfirming(true);
                      await confirmSite();
                      setConfirming(false);
                      setConfirmSite(null);
                      setConfirmRelease(null);
                    }}
                  >
                    <RocketLaunchIcon aria-hidden="true" weight="duotone" />
                    {t("editor.confirm_site_submit")}
                  </Button>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
        onSubmit={onSubmit}
      />
    </div>
  );
};

const ConfirmSiteDescription = ({
  audienceText,
}: {
  audienceText: (values: { audience: string; roleIds: number[] }) => string;
}) => {
  const t = useTranslations("core.moderation.announcements.editor");
  const { form } = useFormApi();
  const values = useSelector(form.store, state => state.values) as {
    audience: string;
    roleIds: number[];
  };

  return (
    <AlertDialogDescription>
      {t("confirm_site_desc", { audience: audienceText(values) })}
    </AlertDialogDescription>
  );
};

/**
 * The ModeratorCP announcement editor: localized copy, call to action, tone,
 * placement (site-wide or selected forums), audience and schedule, with a live
 * preview. Publishing site-wide asks for confirmation with the exact audience.
 * A stale version shows a conflict notice and keeps what was typed until the
 * moderator reloads.
 */
export const AnnouncementEditor = ({
  description,
  id,
  title,
}: {
  description: string;
  id: null | number;
  title: string;
}) => {
  const { data: access } = useSuspenseQuery(announcementAccessQueryOptions());
  const detail = useQuery({
    ...announcementQueryOptions(id ?? 0),
    enabled: id !== null,
    // Never swap the form under the moderator: a newer version arrives only
    // through the explicit reload after a conflict.
    refetchOnWindowFocus: false,
    staleTime: Number.POSITIVE_INFINITY,
  });
  if (id !== null && !detail.data) return null;
  const announcement = id === null ? null : (detail.data ?? null);

  return (
    <AnnouncementEditorForm
      access={access}
      announcement={announcement}
      description={description}
      // A reload after a conflict remounts the form with the new version.
      key={announcement ? `${announcement.id}:${announcement.version}` : "new"}
      title={title}
    />
  );
};
