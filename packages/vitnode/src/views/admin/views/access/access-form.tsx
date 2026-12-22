import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type {
  ContentAccessAction,
  ContentAccessOverrides,
} from "@vitnode/api/content/access/policy";
import type { ContentAccessAdminResponse } from "@vitnode/api/content/access/schemas";

import {
  ArrowClockwiseIcon,
  FloppyDiskIcon,
  GlobeIcon,
  PaperclipIcon,
  ProhibitIcon,
  ShieldCheckIcon,
  ShieldWarningIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { CONTENT_ACCESS_ACTIONS } from "@vitnode/api/content/access/const";
import {
  contentAccessRolesAudience,
  zodContentAccessOverrides,
} from "@vitnode/api/content/access/policy";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm } from "@/components/form/auto-form";
import { AlertReveal } from "@/components/ui/alert-reveal";
import { Button } from "@/components/ui/button";
import { DialogClose, useDialog } from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useFormApi } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { DOCS_URLS } from "@/lib/docs-links";

import type { ContentAccessRuleValue } from "./access-matrix";
import type { ContentAccessApiTarget } from "./access-request";

import { contentAccessPreviewKey, refreshContentAccess } from "./access-cache";
import { ContentAccessMatrix } from "./access-matrix";
import { ContentAccessMatrixSkeleton } from "./access-matrix-skeleton";
import {
  contentAccessFilesQuery,
  contentAccessQuery,
  previewContentAccess,
  protectContentAccessFiles,
  saveContentAccess,
} from "./access-request";
import { useContentAccessAudienceText } from "./audience-text";
import { nobodyRulesOf } from "./matrix";

const MODES = ["inherit", "everyone", "members", "roles"] as const;
type Mode = (typeof MODES)[number];

const PREVIEW_DELAY_MS = 300;

const privateStorageLink = (text: React.ReactNode) => (
  <a
    className="text-foreground font-medium underline underline-offset-4"
    href={DOCS_URLS.contentPrivateStorage}
    rel="noopener noreferrer"
    target="_blank"
  >
    {text}
  </a>
);

export interface ContentAccessFormProps {
  /** Called after a save, e.g. to refresh a list that shows access state. */
  onSaved?: () => Promise<void> | void;
  /** The scope being edited, as the admin knows it. */
  scopeId: string;
  /** The scope's own display name. */
  scopeName: string;
  /** Names of the family's scopes by id, to name where a rule comes from. */
  scopeNames: ReadonlyMap<string, string>;
  target: ContentAccessApiTarget;
}

const modeKey = (action: ContentAccessAction) => `${action}Mode`;
const rolesKey = (action: ContentAccessAction) => `${action}Roles`;
const guestsKey = (action: ContentAccessAction) => `${action}Guests`;

const buildFormSchema = (response: ContentAccessAdminResponse) => {
  const shape: Record<string, z.ZodType> = {};
  const knownRoleIds = new Set(response.roles.map(role => role.id));
  for (const action of CONTENT_ACCESS_ACTIONS) {
    const own = response.report.overrides[action];
    // Without private storage downloads cannot be restricted, but a rule from
    // when there was one stays a choice: saving another action must keep it.
    const choices: [Mode, ...Mode[]] =
      action === "downloadAttachments" && !response.attachments.privateStorage
        ? [
            "inherit",
            "everyone",
            ...(own && own.mode !== "everyone" ? [own.mode] : []),
          ]
        : [...MODES];
    shape[modeKey(action)] = z.enum(choices).default(own?.mode ?? "inherit");
    shape[rolesKey(action)] = z
      .array(z.number().int().positive())
      .default(
        own?.mode === "roles"
          ? own.roleIds.filter(id => knownRoleIds.has(id))
          : [],
      );
    shape[guestsKey(action)] = z
      .boolean()
      .default(own?.mode === "roles" && own.includeGuests === true);
  }

  return z.object(shape);
};

const rulesOf = (
  values: Record<string, unknown>,
): Record<ContentAccessAction, ContentAccessRuleValue> =>
  Object.fromEntries(
    CONTENT_ACCESS_ACTIONS.map(action => {
      const mode = values[modeKey(action)];
      const roles = values[rolesKey(action)];
      const rule: ContentAccessRuleValue =
        mode === "everyone" || mode === "members"
          ? { mode }
          : mode === "roles"
            ? contentAccessRolesAudience(
                Array.isArray(roles)
                  ? roles.filter((id): id is number => typeof id === "number")
                  : [],
                values[guestsKey(action)] === true,
              )
            : "inherit";

      return [action, rule];
    }),
  ) as Record<ContentAccessAction, ContentAccessRuleValue>;

/**
 * The overrides the form's values describe. Only Inherit is left out: `roles`
 * with none picked is a rule of its own, nobody or guests only.
 */
const overridesOf = (
  values: Record<string, unknown>,
): ContentAccessOverrides => {
  const overrides: ContentAccessOverrides = {};
  for (const [action, rule] of Object.entries(rulesOf(values))) {
    if (rule !== "inherit") overrides[action as ContentAccessAction] = rule;
  }

  return overrides;
};

/** Actions a guest never performs, whatever the rules say: they need an account. */
const WRITE_ACTIONS: readonly ContentAccessAction[] = ["create", "comment"];

const Note = ({
  children,
  icon: NoteIcon,
}: {
  children: React.ReactNode;
  icon: PhosphorIcon;
}) => (
  <p className="bg-muted text-foreground flex items-start gap-2 rounded-md p-3 text-sm leading-relaxed text-pretty">
    <NoteIcon
      aria-hidden="true"
      className="mt-0.5 size-4 shrink-0"
      weight="duotone"
    />
    <span>{children}</span>
  </p>
);

/**
 * What the picked groups lead to beyond the ticks: guest access that a member
 * left out can use by signing out, and rules that let nobody in.
 */
const AccessNotes = ({
  nameOf,
  report,
  rules,
}: {
  nameOf: (scopeId: string) => string;
  report: ContentAccessAdminResponse["report"];
  rules: Record<ContentAccessAction, ContentAccessRuleValue>;
}) => {
  const t = useTranslations("core.access.admin");
  const format = useFormatter();
  const labelsOf = (actions: readonly ContentAccessAction[]) =>
    format.list(actions.map(action => t(`actions.${action}.label`)));

  const withGuests = CONTENT_ACCESS_ACTIONS.filter(action => {
    const rule = rules[action];

    return (
      rule !== "inherit" && rule.mode === "roles" && rule.includeGuests === true
    );
  });
  const guestReads = withGuests.filter(
    action => !WRITE_ACTIONS.includes(action),
  );
  const guestWrites = withGuests.filter(action =>
    WRITE_ACTIONS.includes(action),
  );
  const nobody = nobodyRulesOf(report);

  return (
    <div className="flex flex-col px-4 sm:px-6">
      <AlertReveal className="pt-3">
        {guestReads.length > 0 ? (
          <Note icon={GlobeIcon}>
            {t("notes.guests_read", { actions: labelsOf(guestReads) })}
          </Note>
        ) : null}
      </AlertReveal>
      <AlertReveal className="pt-3">
        {guestWrites.length > 0 ? (
          <Note icon={GlobeIcon}>
            {t("notes.guests_write", { actions: labelsOf(guestWrites) })}
          </Note>
        ) : null}
      </AlertReveal>
      {CONTENT_ACCESS_ACTIONS.map(action => {
        const own = nobody.filter(rule => rule.action === action);

        return (
          <AlertReveal className="flex flex-col gap-3 pt-3" key={action}>
            {own.length > 0
              ? own.map(({ closes, scopeId }) => (
                  <Note icon={ProhibitIcon} key={scopeId}>
                    {t("warnings.nobody", {
                      action: t(`actions.${action}.label`),
                      scope: nameOf(scopeId),
                    })}
                    {closes.length > 0
                      ? ` ${t("warnings.nobody_closes", { actions: labelsOf(closes) })}`
                      : null}
                  </Note>
                ))
              : null}
          </AlertReveal>
        );
      })}
    </div>
  );
};

/**
 * The matrix of the rules being edited, with the server's preview of them -
 * which counts every ancestor and the definition's defaults, the same way the
 * public site will - plus what else the rules reach.
 */
const AccessBody = ({
  initial,
  scopeId,
  scopeNames,
  target,
}: {
  initial: ContentAccessAdminResponse;
  scopeId: string;
  scopeNames: ReadonlyMap<string, string>;
  target: ContentAccessApiTarget;
}) => {
  const t = useTranslations("core.access.admin");
  const { form } = useFormApi();
  const values = useSelector(form.store, state => state.values) as Record<
    string,
    unknown
  >;
  const key = JSON.stringify(overridesOf(values));
  const [debounced, setDebounced] = React.useState(key);
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(key);
    }, PREVIEW_DELAY_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [key]);

  const preview = useQuery({
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      await previewContentAccess(
        target,
        scopeId,
        JSON.parse(debounced) as ContentAccessOverrides,
        { signal },
      ),
    queryKey: contentAccessPreviewKey(target.family, scopeId, debounced),
    // Never stale by age, only once a save in the family invalidated it.
    refetchOnMount: true,
    retry: false,
    staleTime: Infinity,
  });
  const data = preview.data ?? initial;
  const audienceText = useContentAccessAudienceText(data.roles);
  const rules = rulesOf(values);
  const disabledActions = new Set<ContentAccessAction>(
    initial.attachments.privateStorage ? [] : ["downloadAttachments"],
  );
  // Saved while the storage could keep files private, and only kept since.
  const savedDownload = initial.report.overrides.downloadAttachments;
  const keepsDownloadRule =
    !initial.attachments.privateStorage &&
    savedDownload !== undefined &&
    savedDownload.mode !== "everyone";
  const nameOf = (id: string) => scopeNames.get(id) ?? `#${id}`;

  const change = (
    action: ContentAccessAction,
    rule: ContentAccessRuleValue,
  ) => {
    const next: ContentAccessRuleValue =
      rule !== "inherit" && disabledActions.has(action)
        ? (initial.report.overrides[action] ?? { mode: "everyone" })
        : rule;
    const picked = next !== "inherit" && next.mode === "roles" ? next : null;
    form.setFieldValue(
      modeKey(action),
      next === "inherit" ? "inherit" : next.mode,
    );
    form.setFieldValue(rolesKey(action), picked?.roleIds ?? []);
    form.setFieldValue(guestsKey(action), picked?.includeGuests === true);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div aria-busy={preview.isFetching}>
        <ContentAccessMatrix
          audienceText={audienceText}
          disabledActions={disabledActions}
          onChange={change}
          preview={data}
          scopeNames={new Map([...scopeNames, [scopeId, t("this_scope")]])}
          values={rules}
        />
      </div>

      <AccessNotes nameOf={nameOf} report={data.report} rules={rules} />

      <div className="flex flex-col gap-3 px-4 py-4 sm:px-6">
        {disabledActions.has("downloadAttachments") ? (
          <p className="text-muted-foreground flex items-start gap-2 text-sm leading-relaxed text-pretty">
            <PaperclipIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <span>
              {t.rich(
                keepsDownloadRule
                  ? "attachments.unsupported_kept"
                  : "attachments.unsupported",
                { docs: privateStorageLink },
              )}
            </span>
          </p>
        ) : null}

        {data.report.descendants > 0 ? (
          <p className="text-muted-foreground flex items-start gap-2 text-sm leading-relaxed text-pretty">
            <TreeStructureIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
              weight="duotone"
            />
            {t("descendants", { count: data.report.descendants })}
          </p>
        ) : null}

        <FilesPanel target={target} />
      </div>
    </div>
  );
};

/**
 * Where the family's files are stored. A rule cannot make a file private that
 * still has a public URL, so this says how many do and moves them on request.
 */
const FilesPanel = ({ target }: { target: ContentAccessApiTarget }) => {
  const t = useTranslations("core.access.admin.files");
  const tError = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const query = useQuery(contentAccessFilesQuery(target));
  const [isPending, startTransition] = React.useTransition();

  if (query.isPending) {
    return (
      <div
        aria-busy="true"
        className="flex flex-col gap-2 rounded-lg border p-3"
      >
        <span className="sr-only" role="status">
          {t("loading")}
        </span>
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    );
  }
  if (!query.data || query.data.public === 0) return null;

  const { privateStorage, public: publicCount } = query.data;
  const protect = () => {
    startTransition(async () => {
      const result = await protectContentAccessFiles(target);
      if (!result) {
        toast.error(tError("title"), { description: t("failed") });

        return;
      }
      toast.success(t("success"), {
        description: t("successDesc", {
          moved: result.moved,
          remaining: result.remaining,
          shared: result.shared,
        }),
      });
      await queryClient.invalidateQueries({
        queryKey: contentAccessFilesQuery(target).queryKey,
      });
    });
  };

  return (
    <section
      aria-label={t("public_title", { count: publicCount })}
      className="border-warn/30 bg-warn/5 flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex items-start gap-2 text-sm leading-relaxed text-pretty">
        <ShieldWarningIcon
          aria-hidden="true"
          className="text-warn mt-0.5 size-4 shrink-0"
          weight="duotone"
        />
        <span>
          <span className="font-medium">
            {t("public_title", { count: publicCount })}
          </span>{" "}
          <span className="text-muted-foreground">
            {privateStorage
              ? t("public_desc")
              : t.rich("unsupported", { docs: privateStorageLink })}
          </span>
        </span>
      </p>
      {privateStorage ? (
        <Button
          className="shrink-0 self-start sm:self-auto"
          isLoading={isPending}
          onClick={protect}
          size="sm"
          type="button"
          variant="outline"
        >
          <ShieldCheckIcon aria-hidden="true" weight="duotone" />
          {t("protect", { count: publicCount })}
        </Button>
      ) : null}
    </section>
  );
};

const AccessFooter = ({ submitLabel }: { submitLabel: string }) => {
  const t = useTranslations("core.global");
  const { form } = useFormApi();
  const isDirty = useSelector(form.store, state => !state.isDefaultValue);
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);

  return (
    <div className="bg-muted/50 flex flex-wrap items-center justify-between gap-3 border-t px-4 py-4 pb-[max(--spacing(4),env(safe-area-inset-bottom))] sm:px-6">
      <p aria-live="polite" className="text-muted-foreground text-sm">
        {isDirty ? t("unsaved_changes") : null}
      </p>
      <div className="ms-auto flex items-center gap-2">
        <DialogClose render={<Button variant="ghost">{t("cancel")}</Button>} />
        <Button disabled={!isDirty} isLoading={isSubmitting} type="submit">
          <FloppyDiskIcon aria-hidden="true" weight="duotone" />
          {submitLabel}
        </Button>
      </div>
    </div>
  );
};

const AccessForm = ({
  onSaved,
  response,
  scopeId,
  scopeName,
  scopeNames,
  target,
}: Omit<ContentAccessFormProps, "scopeId"> & {
  response: ContentAccessAdminResponse;
  scopeId: string;
}) => {
  const t = useTranslations("core.access.admin");
  const tError = useTranslations("core.global.errors");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { setIsDirty, setOpen } = useDialog();
  const formSchema = buildFormSchema(response);

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const parsed = zodContentAccessOverrides.safeParse(overridesOf(values));
    const result = parsed.success
      ? await saveContentAccess(target, scopeId, parsed.data)
      : { error: { code: "invalidAccess" as const, status: 400 } };

    if ("error" in result) {
      toast.error(tError("title"), {
        description: t(`errors.${result.error.code ?? "unknown"}`),
      });

      return;
    }

    await refreshContentAccess(queryClient, target.family, {
      response: result.data,
      scopeId,
    });
    toast.success(t("success"), {
      description: t("successDesc", { name: scopeName }),
    });
    setIsDirty?.(false);
    setOpen?.(false);
    await onSaved?.();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[]}
      formSchema={formSchema}
      key={locale}
      layout={() => (
        <>
          <AccessBody
            initial={response}
            scopeId={scopeId}
            scopeNames={scopeNames}
            target={target}
          />
          <AccessFooter submitLabel={t("submit")} />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

/**
 * The access editor of one scope - a container, a blog category, any scope a
 * plugin declares: who may view, read, create, comment and download, as a
 * matrix of guests, signed-in members and roles by action. Each action inherits
 * or is set here; a lock marks a ticked group a parent or a prerequisite still
 * keeps out. Rendered in {@link ContentAccessDialog}.
 */
export const ContentAccessFormContent = (props: ContentAccessFormProps) => {
  const t = useTranslations("core.access.admin");
  const query = useQuery(contentAccessQuery(props.target, props.scopeId));
  // Loaded alongside the rules, not by the files panel once the form is up:
  // the panel is usually empty, and a skeleton that appears only to vanish
  // resizes - and so re-centres - the dialog twice.
  const files = useQuery(contentAccessFilesQuery(props.target));

  if (query.isPending || files.isPending) {
    return <ContentAccessMatrixSkeleton />;
  }

  if (!query.data) {
    return (
      <Empty role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ShieldWarningIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{t("loadError.title")}</EmptyTitle>
          <EmptyDescription>{t("loadError.desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            isLoading={query.isFetching}
            onClick={() => {
              void query.refetch();
            }}
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("retry")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  // Not keyed by the data: an untouched form takes a newer report in as its
  // defaults, one being edited keeps the draft.
  return <AccessForm response={query.data} {...props} />;
};
