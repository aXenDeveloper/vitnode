import type { AbstractIntlMessages } from "use-intl";

import { useSelector } from "@tanstack/react-form";
import { useSuspenseQueries } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type {
  AutoFormOnSubmit,
  ItemAutoFormComponentProps,
} from "@/components/form/auto-form";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { AutoForm } from "@/components/form/auto-form";
import { AutoFormStickyFooter } from "@/components/form/auto-form-sticky-footer";
import { useLanguages } from "@/components/languages-provider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useFormApi } from "@/components/ui/form";
import { PageTitle } from "@/components/ui/page-title";
import { useBeforeUnload } from "@/hooks/use-before-unload";
import { ArrowCounterClockwiseIcon } from "@/icons/arrow-counter-clockwise";
import { ArrowsClockwiseIcon } from "@/icons/arrows-clockwise";
import { FloppyDiskIcon } from "@/icons/floppy-disk";
import { WarningIcon } from "@/icons/warning";
import {
  headerNavTranslator,
  navigationIntlQueryOptions,
} from "@/tanstack/layout/header";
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
      items: z.array(link.extend({ description: text })),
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
      icon={<WarningIcon aria-hidden="true" />}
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
    <div className="flex flex-col gap-6">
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
      getVitNodeConfig().navigation,
      lookups,
      defaultLocale,
    );

    return {
      draft: { ...copy.draft, mode: "inherit" } satisfies NavigationDraft,
      notes: copy.notes,
    };
  }, [defaultLocale, languages, messages]);
};

/** Why the draft may be out of date, with a reload. */
const RevisionAlert = ({
  conflict,
  isReloading,
  newer,
  onReload,
  onTakeNewer,
}: {
  conflict: boolean;
  isReloading: boolean;
  newer: boolean;
  onReload: () => void;
  onTakeNewer: () => void;
}) => {
  const t = useTranslations("admin.system.navigation");
  if (!conflict && !newer) return null;

  return (
    <Alert variant={conflict ? "warning" : "default"}>
      <AlertTitle>
        {conflict ? t("conflict.title") : t("newer.title")}
      </AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <span>{conflict ? t("conflict.alert") : t("newer.desc")}</span>
        <Button
          isLoading={isReloading}
          onClick={conflict ? onReload : onTakeNewer}
          size="sm"
          type="button"
          variant="outline"
        >
          <ArrowsClockwiseIcon aria-hidden="true" />
          {t("conflict.reload")}
        </Button>
      </AlertDescription>
    </Alert>
  );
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
  const tError = useTranslations("core.global.errors");
  const { defaultLocale } = getVitNodeConfig().i18n;
  // What the draft was started from: background refetches never replace it.
  const [base, setBase] = React.useState(data);
  const [justSaved, setJustSaved] = React.useState(false);
  const [conflict, setConflict] = React.useState(false);
  const [isReloading, setIsReloading] = React.useState(false);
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
        setConflict(true);
        toast.error(t("conflict.title"), { description: t("conflict.desc") });

        return;
      }
      if (body?.code === "INVALID_NAVIGATION") {
        toast.error(t("errors.save_title"), {
          description: t("errors.invalid"),
        });

        return;
      }
      toast.error(tError("title"), {
        description:
          result.error.status === 403
            ? t("errors.forbidden")
            : tError("internal_server_error"),
      });

      return;
    }

    const { changed, revision } = result.data;
    setBase(current => ({ ...current, document, revision }));
    setConflict(false);
    setJustSaved(true);
    formApi.reset({
      navigation: document === null ? config.draft : draftOfDocument(document),
    });
    void onReload().then(fresh => {
      if (fresh?.revision === revision) setBase(fresh);
    });
    let toastDescription = t("toast.saved.desc");
    if (!changed) toastDescription = t("toast.unchanged.desc");
    else if (document === null) toastDescription = t("toast.reset.desc");
    toast.success(t("toast.saved.title"), { description: toastDescription });
  };

  /** Drops the draft and starts over from what is saved now. */
  const reload = async () => {
    setIsReloading(true);
    try {
      const fresh = await onReload();
      if (fresh) {
        setBase(fresh);
        setConflict(false);
        setJustSaved(false);
      }
    } finally {
      setIsReloading(false);
    }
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

            <RevisionAlert
              conflict={conflict}
              isReloading={isReloading}
              newer={data.revision > base.revision}
              onReload={() => void reload()}
              onTakeNewer={() => {
                setBase(data);
                setJustSaved(false);
              }}
            />

            {rendered.navigation}

            <UnsavedChangesGuard />
            <AutoFormStickyFooter
              className="-mx-4 px-4 sm:-mx-6 sm:px-6"
              status={
                justSaved ? (
                  t("save_bar.saved")
                ) : base.updatedAt ? (
                  // One span: the note lays its children out as separate items.
                  <span>
                    {t("last_saved")} <DateFormat date={base.updatedAt} />
                    {base.updatedBy
                      ? ` · ${t("by", { name: base.updatedBy.name })}`
                      : null}
                  </span>
                ) : null
              }
              trailing={<ResetToDefault configDraft={config.draft} />}
            >
              <FloppyDiskIcon aria-hidden="true" />
              {t("save_bar.save")}
            </AutoFormStickyFooter>
          </div>
        )}
        onSubmit={onSubmit}
      />
    </GeneralLanguageProvider>
  );
};
