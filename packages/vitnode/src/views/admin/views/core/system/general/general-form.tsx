import {
  ArrowCounterClockwiseIcon,
  ArrowsClockwiseIcon,
  CaretDownIcon,
  FloppyDiskIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { SITE_SETTINGS_LIMITS } from "@vitnode/api/lib/site-settings";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { DateFormat } from "@/components/date-format";
import { AutoForm } from "@/components/form/auto-form";
import { AutoFormStickyFooter } from "@/components/form/auto-form-sticky-footer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useFormApi } from "@/components/ui/form";
import { PageTitle } from "@/components/ui/page-title";
import { Separator } from "@/components/ui/separator";
import { adminErrorBodyOf } from "@/views/admin/views/core/shared/admin-mutation";
import { getVitNodeConfig } from "@/vitnode.config";

import type { GeneralFormIssue, GeneralFormValues } from "./general-model";
import type {
  SiteSettingsAdmin,
  SiteSettingsAdminImage,
  SiteSettingsErrorBody,
} from "./general-query";
import type { GeneralPreviewSection } from "./previews";

import { useGeneralFields } from "./general-fields";
import {
  draftPublicSettings,
  generalDefaultsOf,
  generalFormIssues,
  generalFormValuesOf,
  inheritedFormValues,
  overridesOfFormValues,
} from "./general-model";
import { saveAdminSiteSettings } from "./general-query";
import { GeneralImagesContext } from "./image-field";
import {
  GeneralLanguageProvider,
  useGeneralLanguage,
} from "./preview-language";
import { GeneralSectionPreview } from "./previews";
import {
  PREVIEW_PARTS,
  SpotlightField,
  SpotlightProvider,
  useSpotlightField,
} from "./spotlight";

const inheritable = z.object({ inherit: z.boolean(), value: z.string() });
const inheritableTranslated = z.object({
  inherit: z.boolean(),
  value: z.array(z.object({ languageCode: z.string(), value: z.string() })),
});

/** The sections, in order, and the settings each one edits. */
const SECTIONS = [
  {
    fields: ["siteName", "shortName", "homeTitle", "description"],
    id: "identity",
  },
  { fields: ["logo", "logoDark", "favicon"], id: "branding" },
  { fields: ["socialImage", "twitterSite"], id: "social" },
  { fields: ["themeColor", "backgroundColor", "appIcon"], id: "app" },
] as const satisfies readonly {
  fields: readonly (keyof GeneralFormValues)[];
  id: GeneralPreviewSection;
}[];

/** The i18n key of each setting's label, for the Spotlight tag. */
const LABEL_KEYS = {
  appIcon: "app_icon",
  backgroundColor: "background_color",
  description: "description",
  favicon: "favicon",
  homeTitle: "home_title",
  logo: "logo",
  logoDark: "logo_dark",
  shortName: "short_name",
  siteName: "site_name",
  socialImage: "social_image",
  themeColor: "theme_color",
  twitterSite: "x_profile",
} as const satisfies Record<keyof GeneralFormValues, string>;

/**
 * One section's previews, fed by the draft as it changes, with Spotlight on
 * when one of the section's own settings is hovered or edited.
 */
const DraftSectionPreview = ({
  fields,
  section,
}: {
  fields: readonly (keyof GeneralFormValues)[];
  section: GeneralPreviewSection;
}) => {
  const t = useTranslations("admin.system.general.fields");
  const { form } = useFormApi();
  const values = useSelector(
    form.store,
    state => state.values,
  ) as GeneralFormValues;
  const { images } = React.use(GeneralImagesContext);
  const { language } = useGeneralLanguage();
  const active = useSpotlightField();
  const config = getVitNodeConfig();
  const Logo = config.logo;
  const draft = React.useMemo(
    () => draftPublicSettings(values, images),
    [values, images],
  );

  return (
    <GeneralSectionPreview
      config={config}
      configuredLogo={Logo ? <Logo /> : null}
      draft={draft}
      language={{ defaultLocale: config.i18n.defaultLocale, locale: language }}
      section={section}
      spotlight={
        active && fields.includes(active)
          ? {
              label: t(`${LABEL_KEYS[active]}.label`),
              parts: PREVIEW_PARTS[active],
            }
          : null
      }
    />
  );
};

/**
 * A settings section: its heading and the previews it changes on the side
 * (sticky on wide screens), its fields in a card beside them. Each field is
 * a Spotlight target, lighting the preview parts it changes.
 */
const Section = ({
  fields,
  id,
  rendered,
  title,
}: {
  fields: readonly (keyof GeneralFormValues)[];
  id: GeneralPreviewSection;
  rendered: (field: keyof GeneralFormValues) => React.ReactNode;
  title: React.ReactNode;
}) => (
  <section
    aria-labelledby={`general-${id}`}
    className="@container/general-section"
  >
    <div className="grid items-start gap-6 @4xl/general-section:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)] @4xl/general-section:gap-10">
      <div className="flex max-w-md flex-col gap-4 @4xl/general-section:sticky @4xl/general-section:top-4">
        <h2
          className="text-base font-semibold text-balance"
          id={`general-${id}`}
        >
          {title}
        </h2>
        <DraftSectionPreview fields={fields} section={id} />
      </div>
      <div className="bg-card flex min-w-0 flex-col gap-4 rounded-xl border p-4 sm:p-6">
        {fields.map(field => (
          <React.Fragment key={field}>{rendered(field)}</React.Fragment>
        ))}
      </div>
    </div>
  </section>
);

/** "Restore config defaults": every value back to inherited, in the draft. */
const RestoreDefaultsButton = ({
  defaults,
}: {
  defaults: ReturnType<typeof generalDefaultsOf>;
}) => {
  const t = useTranslations("admin.system.general");
  const { form } = useFormApi();
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);

  return (
    <Button
      disabled={isSubmitting}
      onClick={() => {
        const inherited = inheritedFormValues(defaults);
        for (const key of SECTIONS.flatMap(section => section.fields)) {
          form.setFieldValue(key, inherited[key]);
        }
        toast.info(t("restore.toast.title"), {
          description: t("restore.toast.desc"),
        });
      }}
      type="button"
      variant="outline"
    >
      <ArrowCounterClockwiseIcon aria-hidden="true" />
      {t("restore.button")}
    </Button>
  );
};

/** Optional extras folded away: the X profile. */
const AdditionalOptions = ({ children }: { children: React.ReactNode }) => {
  const t = useTranslations("admin.system.general.sections.social");

  return (
    <Collapsible className="flex flex-col gap-4">
      <CollapsibleTrigger
        render={
          <Button
            className="w-fit [&[data-panel-open]>svg]:rotate-180"
            size="sm"
            type="button"
            variant="ghost"
          />
        }
      >
        <CaretDownIcon
          aria-hidden="true"
          className="transition-transform duration-150 ease-out motion-reduce:transition-none"
        />
        {t("additional")}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-6">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
};

/**
 * Why the draft may be out of date: a save refused because someone else saved
 * first, or a newer save seen in the background. Either offers a reload.
 */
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
  const t = useTranslations("admin.system.general");

  if (conflict) {
    return (
      <Alert variant="warning">
        <AlertTitle>{t("conflict.title")}</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-3">
          <span>{t("conflict.alert")}</span>
          <Button
            isLoading={isReloading}
            onClick={onReload}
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
  }

  if (!newer) return null;

  return (
    <Alert>
      <AlertTitle>{t("newer.title")}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <span>{t("newer.desc")}</span>
        <Button onClick={onTakeNewer} size="sm" type="button" variant="outline">
          <ArrowsClockwiseIcon aria-hidden="true" />
          {t("conflict.reload")}
        </Button>
      </AlertDescription>
    </Alert>
  );
};

/**
 * AdminCP → System → General: site identity, branding, social sharing
 * defaults and the installable app, published together by one save.
 */
export const GeneralSettingsForm = ({
  data,
  description,
  onReload,
  title,
}: {
  data: SiteSettingsAdmin;
  description: string;
  /** Refetches the saved settings and resolves with them. */
  onReload: () => Promise<SiteSettingsAdmin | undefined>;
  title: string;
}) => {
  const t = useTranslations("admin.system.general");
  const tError = useTranslations("core.global.errors");
  const config = getVitNodeConfig();
  const defaults = React.useMemo(() => generalDefaultsOf(config), [config]);
  // What the draft was started from: refetches in the background do not
  // replace it, so a draft is never lost to someone else's save.
  const [base, setBase] = React.useState(data);
  const [justSaved, setJustSaved] = React.useState(false);
  const [conflict, setConflict] = React.useState(false);
  const [isReloading, setIsReloading] = React.useState(false);
  // Uploads and library picks of this visit, on top of the saved images.
  const [added, setAdded] = React.useState<SiteSettingsAdminImage[]>([]);
  const remember = React.useCallback((more: SiteSettingsAdminImage[]) => {
    setAdded(current => [...current, ...more]);
  }, []);
  const images = React.useMemo<ReadonlyMap<number, SiteSettingsAdminImage>>(
    () => new Map([...data.images, ...added].map(image => [image.id, image])),
    [added, data.images],
  );

  const initial = React.useMemo(
    () => generalFormValuesOf(base, defaults),
    [base, defaults],
  );
  const newerElsewhere = data.revision > base.revision;

  const issueMessage = ({ count, field, message }: GeneralFormIssue) =>
    message === "errors.over_limit"
      ? t("errors.over_limit", {
          count: count ?? 0,
          max: SITE_SETTINGS_LIMITS[field as keyof typeof SITE_SETTINGS_LIMITS]
            .max,
        })
      : t(message);

  const formSchema = z
    .object({
      siteName: inheritableTranslated.default(initial.siteName),
      shortName: inheritableTranslated.default(initial.shortName),
      homeTitle: inheritableTranslated.default(initial.homeTitle),
      description: inheritableTranslated.default(initial.description),
      logo: z.number().int().nullable().default(initial.logo),
      logoDark: z.number().int().nullable().default(initial.logoDark),
      favicon: z.number().int().nullable().default(initial.favicon),
      socialImage: z
        .object({
          fileId: z.number().int().nullable(),
          mode: z.enum(["inherit", "generated", "image", "none"]),
        })
        .default(initial.socialImage),
      twitterSite: inheritable.default(initial.twitterSite),
      themeColor: inheritable.default(initial.themeColor),
      backgroundColor: inheritable.default(initial.backgroundColor),
      appIcon: z
        .object({
          icon192FileId: z.number().int(),
          icon512FileId: z.number().int(),
        })
        .nullable()
        .default(initial.appIcon),
    })
    .superRefine((values, ctx) => {
      for (const issue of generalFormIssues(values, base.overrides)) {
        ctx.addIssue({
          code: "custom",
          message: issueMessage(issue),
          path: [issue.field],
        });
      }
    });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    formApi,
  ) => {
    const overrides = overridesOfFormValues(values);
    const result = await saveAdminSiteSettings({
      overrides,
      revision: base.revision,
    });
    if ("error" in result) {
      const body = adminErrorBodyOf<SiteSettingsErrorBody>(
        result.error.message,
      );
      if (result.error.status === 409 || body?.code === "STALE_REVISION") {
        setConflict(true);
        toast.error(t("conflict.title"), { description: t("conflict.desc") });

        return;
      }
      if (body?.code === "INVALID_IMAGE") {
        toast.error(t("errors.save_title"), {
          description: t("errors.invalid_image"),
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

    const { revision } = result.data;
    setBase(current => ({ ...current, overrides, revision }));
    setConflict(false);
    setJustSaved(true);
    formApi.reset(values);
    // Picks up who saved and when; the draft stays as it is.
    void onReload().then(fresh => {
      if (fresh?.revision === revision) setBase(fresh);
    });
    toast.success(t("toast.saved.title"), {
      description: result.data.changed
        ? t("toast.saved.desc")
        : t("toast.unchanged.desc"),
    });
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
  const fields = useGeneralFields({
    apiDefaultTitle:
      initial.siteName.inherit && data.apiDefaults.title !== defaults.siteName
        ? data.apiDefaults.title
        : null,
    defaults,
  });

  return (
    <GeneralImagesContext value={{ images, remember }}>
      <GeneralLanguageProvider>
        <SpotlightProvider>
          <AutoForm
            className="flex flex-col gap-0"
            fields={fields}
            formSchema={formSchema}
            key={base.revision}
            layout={rendered => (
              <div className="flex flex-col gap-6">
                <PageTitle className="mb-0" desc={description} h1={title}>
                  <RestoreDefaultsButton defaults={defaults} />
                </PageTitle>

                <RevisionAlert
                  conflict={conflict}
                  isReloading={isReloading}
                  newer={newerElsewhere}
                  onReload={() => void reload()}
                  onTakeNewer={() => {
                    setBase(data);
                    setJustSaved(false);
                  }}
                />

                {SECTIONS.map(({ fields, id }, index) => (
                  <React.Fragment key={id}>
                    {index > 0 ? <Separator /> : null}
                    <Section
                      fields={fields}
                      id={id}
                      rendered={field => {
                        const node = (
                          <SpotlightField field={field}>
                            {rendered[field]}
                          </SpotlightField>
                        );
                        if (field === "twitterSite") {
                          return <AdditionalOptions>{node}</AdditionalOptions>;
                        }

                        return node;
                      }}
                      title={t(`sections.${id}.title`)}
                    />
                  </React.Fragment>
                ))}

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
                >
                  <FloppyDiskIcon aria-hidden="true" weight="duotone" />
                  {t("save_bar.save")}
                </AutoFormStickyFooter>
              </div>
            )}
            onSubmit={onSubmit}
          />
        </SpotlightProvider>
      </GeneralLanguageProvider>
    </GeneralImagesContext>
  );
};
