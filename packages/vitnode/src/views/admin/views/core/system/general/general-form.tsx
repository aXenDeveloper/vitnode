import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  DeviceMobileIcon,
  IdentificationCardIcon,
  PaletteIcon,
  ShareNetworkIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { SITE_SETTINGS_LIMITS } from "@vitnode/api/lib/site-settings";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm } from "@/components/form/auto-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useFormApi } from "@/components/ui/form";
import { JsonDiff } from "@/components/ui/json-diff";
import { PageTitle } from "@/components/ui/page-title";
import { adminErrorBodyOf } from "@/views/admin/views/core/shared/admin-mutation";
import { getVitNodeConfig } from "@/vitnode.config";

import type { GeneralFormIssue, GeneralFormValues } from "./general-model";
import type {
  SiteSettingsAdmin,
  SiteSettingsAdminImage,
  SiteSettingsErrorBody,
} from "./general-query";
import type { GeneralPreviewSection } from "./previews";

import {
  RevisionAlert,
  RevisionedFooter,
  useRevisionedDraft,
} from "../shared/revisioned-draft";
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
    icon: IdentificationCardIcon,
    id: "identity",
  },
  {
    fields: ["logo", "logoDark", "favicon"],
    icon: PaletteIcon,
    id: "branding",
  },
  {
    fields: ["socialImage", "twitterSite"],
    icon: ShareNetworkIcon,
    id: "social",
  },
  {
    fields: ["themeColor", "backgroundColor", "appIcon"],
    icon: DeviceMobileIcon,
    id: "app",
  },
] as const satisfies readonly {
  fields: readonly (keyof GeneralFormValues)[];
  icon: typeof IdentificationCardIcon;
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

/** Keep the live preview beside its fields when there is room, and below them on phones. */
const Section = ({
  fields,
  icon: Icon,
  id,
  rendered,
  title,
}: {
  fields: readonly (keyof GeneralFormValues)[];
  icon: typeof IdentificationCardIcon;
  id: GeneralPreviewSection;
  rendered: (field: keyof GeneralFormValues) => React.ReactNode;
  title: React.ReactNode;
}) => (
  <Card
    className="@container/general-section"
    render={<section aria-labelledby={`general-${id}`} />}
  >
    <CardHeader>
      <CardIcon>
        <Icon aria-hidden="true" weight="duotone" />
      </CardIcon>
      <CardTitle render={<h2 id={`general-${id}`} />}>{title}</CardTitle>
    </CardHeader>
    <div className="grid min-w-0 @3xl/general-section:grid-cols-[minmax(0,1fr)_minmax(20rem,36%)]">
      <CardContent className="flex flex-col gap-2 py-2">
        {fields.map(field => (
          <React.Fragment key={field}>{rendered(field)}</React.Fragment>
        ))}
      </CardContent>
      <div className="min-w-0 self-start p-4 @3xl/general-section:sticky @3xl/general-section:top-4 @3xl/general-section:px-6">
        <DraftSectionPreview fields={fields} section={id} />
      </div>
    </div>
  </Card>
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

/** Compare only the public overrides submitted by this form. */
const DraftChanges = ({ initial }: { initial: GeneralFormValues }) => {
  const t = useTranslations("admin.system.general.review");
  const { form } = useFormApi();
  const values = useSelector(
    form.store,
    state => state.values,
  ) as GeneralFormValues;

  return (
    <JsonDiff
      after={overridesOfFormValues(values)}
      before={overridesOfFormValues(initial)}
      labels={{
        added: t("added"),
        after: t("draft"),
        before: t("saved"),
        changed: (from, to) => t("changed", { after: to, before: from }),
        edited: t("edited"),
        empty: t("empty"),
        missing: t("missing"),
        more: count => t("more", { count }),
        removed: t("removed"),
        retyped: (from, to) => t("retyped", { after: to, before: from }),
        title: count => t("count", { count }),
      }}
    />
  );
};

/** Optional extras folded away: the X profile. */
const AdditionalOptions = ({ children }: { children: React.ReactNode }) => {
  const t = useTranslations("admin.system.general.sections.social");

  return (
    <Collapsible className="flex flex-col">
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
      <CollapsibleContent className="-mx-3 h-(--collapsible-panel-height) overflow-hidden px-3 transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <div className="flex flex-col gap-6 pt-4">{children}</div>
      </CollapsibleContent>
    </Collapsible>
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
  const config = getVitNodeConfig();
  const defaults = React.useMemo(() => generalDefaultsOf(config), [config]);
  const draft = useRevisionedDraft(data, onReload);
  const { base } = draft;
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
        draft.markConflict();
        toast.error(t("conflict.title"), { description: t("conflict.desc") });

        return;
      }
      if (body?.code === "INVALID_IMAGE") {
        toast.error(t("errors.save_title"), {
          description: t("errors.invalid_image"),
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

    formApi.reset(values);
    draft.markSaved({ overrides, revision: result.data.revision });
    toast.success(t("toast.saved.title"), {
      description: result.data.changed
        ? t("toast.saved.desc")
        : t("toast.unchanged.desc"),
    });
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

                <RevisionAlert draft={draft} namespace="admin.system.general" />

                {SECTIONS.map(({ fields, icon, id }) => (
                  <Section
                    icon={icon}
                    key={id}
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
                ))}

                <Collapsible className="flex min-w-0 flex-col">
                  <CollapsibleTrigger
                    render={
                      <Button
                        className="w-fit [&[data-panel-open]>svg]:rotate-180"
                        type="button"
                        variant="outline"
                      />
                    }
                  >
                    <CaretDownIcon
                      aria-hidden="true"
                      className="transition-transform duration-150 ease-out motion-reduce:transition-none"
                    />
                    {t("review.title")}
                  </CollapsibleTrigger>
                  <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
                    <div className="p-px pt-3">
                      <DraftChanges initial={initial} />
                    </div>
                  </CollapsibleContent>
                </Collapsible>

                <RevisionedFooter
                  draft={draft}
                  namespace="admin.system.general"
                />
              </div>
            )}
            onSubmit={onSubmit}
          />
        </SpotlightProvider>
      </GeneralLanguageProvider>
    </GeneralImagesContext>
  );
};
