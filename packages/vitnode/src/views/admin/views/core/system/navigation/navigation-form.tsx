import type { AbstractIntlMessages } from "use-intl";

import {
  ArrowCounterClockwiseIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { useSuspenseQueries } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { zodSiteNavigationPresentation } from "@vitnode/api/lib/site-navigation";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type {
  AutoFormOnSubmit,
  ItemAutoFormComponentProps,
} from "@/components/form/auto-form";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { AutoForm } from "@/components/form/auto-form";
import { useLanguages } from "@/components/languages-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useFormApi } from "@/components/ui/form";
import { PageTitle } from "@/components/ui/page-title";
import { useBeforeUnload } from "@/hooks/use-before-unload";
import { withAppFeatureLinks } from "@/lib/app-features";
import {
  headerNavTranslator,
  navigationIntlQueryOptions,
} from "@/tanstack/layout/navigation-messages";
import { adminErrorBodyOf } from "@/views/admin/views/core/shared/admin-mutation";
import { getVitNodeConfig } from "@/vitnode.config";

import type {
  ConfigCopyNote,
  NavigationDraft,
  NavigationRowRef,
} from "./navigation-model";
import type {
  SiteNavigationAdmin,
  SiteNavigationErrorBody,
} from "./navigation-query";

import { GeneralLanguageProvider } from "../general/preview-language";
import {
  RevisionAlert,
  RevisionedFooter,
  useRevisionedDraft,
} from "../shared/revisioned-draft";
import { NavigationEditor } from "./navigation-editor";
import {
  documentOfDraft,
  draftIssues,
  draftOfConfig,
  draftOfDocument,
  rowIdOf,
} from "./navigation-model";
import { NavigationPreview } from "./navigation-preview";
import { saveAdminSiteNavigation } from "./navigation-query";

const text = z.array(z.object({ languageCode: z.string(), value: z.string() }));
const link = z.object({
  href: z.string(),
  icon: z.string().nullable(),
  id: z.string(),
  isOpenInNewTab: z.boolean(),
  item: z.object({ itemId: z.string(), pluginId: z.string() }).nullable(),
  label: text,
});
const draftSchema = z.object({
  header: z.array(
    link.extend({
      isDropdown: z.boolean(),
      items: z.array(
        link.extend({
          description: text,
          presentation: zodSiteNavigationPresentation.optional(),
        }),
      ),
    }),
  ),
  mobileBottomBar: z.array(link),
  mode: z.enum(["inherit", "override"]),
});

/** Asks before leaving the screen (in the app or the browser) with unsaved changes. */
const UnsavedChangesGuard = () => {
  const t = useTranslations("admin.system.navigation.leave");
  const { form } = useFormApi();
  const isDirty = useSelector(form.store, state => !state.isDefaultValue);
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);
  const shouldBlock = isDirty && !isSubmitting;

  useBeforeUnload(shouldBlock, t("desc"));
  const blocker = useBlocker({
    enableBeforeUnload: false,
    shouldBlockFn: () => shouldBlock,
    withResolver: true,
  });

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      icon={<WarningIcon aria-hidden="true" weight="duotone" />}
      onOpenChange={open => {
        if (!open) blocker.reset?.();
      }}
      onSubmit={() => {
        blocker.proceed?.();
      }}
      open={blocker.status === "blocked"}
      textSubmit={t("leave")}
      title={t("title")}
    />
  );
};

/** What the editor could not copy exactly from the configured menus. */
const CopyNotes = ({ notes }: { notes: readonly ConfigCopyNote[] }) => {
  const t = useTranslations("admin.system.navigation.copy_notes");
  if (notes.length === 0) return null;

  return (
    <Alert variant="warning">
      <AlertTitle>{t("title")}</AlertTitle>
      <AlertDescription>
        <ul className="flex list-disc flex-col gap-1 ps-4">
          {notes.map(note => (
            <li key={`${note.reason}:${note.label}`}>
              {t(note.reason, { label: note.label })}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
};

/**
 * "Reset to default" for the save bar while the menus differ from the ones in
 * code: puts the copy of the configured menus back in the form, inheriting.
 */
const ResetToDefault = ({ configDraft }: { configDraft: NavigationDraft }) => {
  const t = useTranslations("admin.system.navigation.source");
  const { form } = useFormApi();
  const isDefault = useSelector(
    form.store,
    state =>
      (state.values as { navigation?: NavigationDraft }).navigation?.mode !==
      "override",
  );
  if (isDefault) return null;

  return (
    <Button
      className="h-7 px-2"
      onClick={() => {
        form.setFieldValue("navigation", configDraft);
        toast.info(t("reset_toast.title"), {
          description: t("reset_toast.desc"),
        });
      }}
      size="sm"
      type="button"
      variant="ghost"
    >
      <ArrowCounterClockwiseIcon aria-hidden="true" />
      {t("reset")}
    </Button>
  );
};

/**
 * The preview on top, then the tree and the inspector, bound to the form.
 * The first edit of an inheriting draft makes it an override.
 */
const NavigationWorkspace = ({
  field,
  notes,
}: ItemAutoFormComponentProps & {
  /** What the copy of the configured menus lost; shown once it is edited. */
  notes: readonly ConfigCopyNote[];
}) => {
  const t = useTranslations("admin.system.navigation");
  const { defaultLocale } = getVitNodeConfig().i18n;
  const { form } = useFormApi();
  const submitted = useSelector(
    form.store,
    state => state.submissionAttempts > 0,
  );
  const draft = field.value as NavigationDraft;
  const [selected, setSelected] = React.useState<NavigationRowRef | null>(() =>
    draft.header[0] ? { id: draft.header[0].id, kind: "header" } : null,
  );
  const [hovered, setHovered] = React.useState<null | string>(null);
  const issues = React.useMemo(
    () => draftIssues(draft, defaultLocale),
    [defaultLocale, draft],
  );

  return (
    <div className="@container/navigation flex min-w-0 flex-col gap-4">
      {draft.mode === "override" ? <CopyNotes notes={notes} /> : null}
      {submitted && issues.length > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>{t("errors.summary")}</AlertTitle>
          <AlertDescription>{t("errors.invalid")}</AlertDescription>
        </Alert>
      ) : null}
      <NavigationPreview
        draft={draft}
        lit={hovered ?? (selected ? rowIdOf(selected) : null)}
      />
      <NavigationEditor
        draft={draft}
        issues={issues}
        onChange={next => {
          field.onChange({ ...next, mode: "override" });
        }}
        onHover={setHovered}
        onSelect={setSelected}
        selected={selected}
        submitted={submitted}
      />
    </div>
  );
};

const messagesOf = (results: { data: { messages: AbstractIntlMessages } }[]) =>
  results.map(result => result.data.messages);

/**
 * The configured menus as an inheriting draft, in every enabled language.
 * The route's loader warms their messages, so this does not suspend.
 */
const useConfigDraft = () => {
  const languages = useLanguages();
  const { defaultLocale } = getVitNodeConfig().i18n;
  const messages = useSuspenseQueries({
    combine: messagesOf,
    queries: languages.map(language => ({
      ...navigationIntlQueryOptions(language.code),
      staleTime: Infinity,
    })),
  });

  return React.useMemo(() => {
    const lookups = Object.fromEntries(
      languages.map((language, index) => [
        language.code,
        headerNavTranslator(language.code, messages[index] ?? {}),
      ]),
    );
    const copy = draftOfConfig(
      withAppFeatureLinks(getVitNodeConfig().navigation),
      lookups,
      defaultLocale,
    );

    return {
      draft: { ...copy.draft, mode: "inherit" } satisfies NavigationDraft,
      notes: copy.notes,
    };
  }, [defaultLocale, languages, messages]);
};

/**
 * AdminCP → System → Navigation: the header menu and the mobile bottom bar,
 * edited as one draft and published by one save, with a live preview. Opens
 * ready to edit: inheriting, on a copy of the configured menus.
 */
export const NavigationForm = ({
  data,
  description,
  onReload,
  title,
}: {
  data: SiteNavigationAdmin;
  description: string;
  /** Refetches the saved navigation and resolves with it. */
  onReload: () => Promise<SiteNavigationAdmin | undefined>;
  title: string;
}) => {
  const t = useTranslations("admin.system.navigation");
  const { defaultLocale } = getVitNodeConfig().i18n;
  const draft = useRevisionedDraft(data, onReload);
  const { base } = draft;
  const config = useConfigDraft();
  const initial = React.useMemo(
    () =>
      base.document === null ? config.draft : draftOfDocument(base.document),
    [base.document, config.draft],
  );

  const formSchema = z
    .object({ navigation: draftSchema.default(initial) })
    .superRefine((values, ctx) => {
      if (draftIssues(values.navigation, defaultLocale).length > 0) {
        ctx.addIssue({
          code: "custom",
          message: t("errors.summary"),
          path: ["navigation"],
        });
      }
    });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    formApi,
  ) => {
    const document = documentOfDraft(values.navigation);
    const result = await saveAdminSiteNavigation({
      document,
      revision: base.revision,
    });
    if ("error" in result) {
      const body = adminErrorBodyOf<SiteNavigationErrorBody>(
        result.error.message,
      );
      if (result.error.status === 409 || body?.code === "STALE_REVISION") {
        draft.markConflict();
        toast.error(t("conflict.title"), { description: t("conflict.desc") });

        return;
      }
      if (body?.code === "INVALID_NAVIGATION") {
        toast.error(t("errors.save_title"), {
          description: t("errors.invalid"),
        });

        return;
      }
      toast.error(t("errors.save_title"), {
        description:
          result.error.status === 403
            ? t("errors.forbidden")
            : t("errors.save_desc"),
      });

      return;
    }

    const { changed, revision } = result.data;
    formApi.reset({
      navigation: document === null ? config.draft : draftOfDocument(document),
    });
    draft.markSaved({ document, revision });
    let toastDescription = t("toast.saved.desc");
    if (!changed) toastDescription = t("toast.unchanged.desc");
    else if (document === null) toastDescription = t("toast.reset.desc");
    toast.success(t("toast.saved.title"), { description: toastDescription });
  };

  return (
    <GeneralLanguageProvider>
      <AutoForm
        className="flex flex-col gap-0"
        fields={[
          {
            component: props => (
              <NavigationWorkspace
                {...props}
                notes={base.document === null ? config.notes : []}
              />
            ),
            id: "navigation",
          },
        ]}
        formSchema={formSchema}
        key={base.revision}
        layout={rendered => (
          <div className="flex flex-col gap-6">
            <PageTitle className="mb-0" desc={description} h1={title} />

            <RevisionAlert draft={draft} namespace="admin.system.navigation" />

            {rendered.navigation}

            <UnsavedChangesGuard />
            <RevisionedFooter
              draft={draft}
              namespace="admin.system.navigation"
              trailing={<ResetToDefault configDraft={config.draft} />}
            />
          </div>
        )}
        onSubmit={onSubmit}
      />
    </GeneralLanguageProvider>
  );
};
