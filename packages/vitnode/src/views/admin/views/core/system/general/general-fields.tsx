import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import type { generalDefaultsOf, GeneralFormValues } from "./general-model";

import { AppIconField } from "./app-icon-field";
import { InheritableColorField } from "./color-field";
import { InheritableImageField } from "./image-field";
import { SocialImageField } from "./social-image-field";
import { InheritableTextField } from "./text-field";

/**
 * A setting's help, opened from the "?" by its label: what it does first,
 * then any detail. Spotlight shows where it appears, so no description is
 * printed under the field.
 */
const tipOf = (summary: string, detail?: null | string) => (
  <span className="flex flex-col gap-2">
    <span>{summary}</span>
    {detail ? <span>{detail}</span> : null}
  </span>
);

/** Which inherited social image the config gives, for its label. */
const inheritedSocialImageOf = (
  ogImage: ReturnType<typeof generalDefaultsOf>["ogImage"],
) => {
  if (ogImage === false) return "none";
  if (ogImage && ogImage !== "generated") return "image";

  return "generated";
};

/**
 * The General settings' `AutoForm` fields, one per setting, each falling
 * back to the config `defaults` when inherited.
 */
export const useGeneralFields = ({
  apiDefaultTitle,
  defaults,
}: {
  /** The API's own site name, when it differs from the inherited one. */
  apiDefaultTitle: null | string;
  defaults: ReturnType<typeof generalDefaultsOf>;
}): {
  component: (props: ItemAutoFormComponentProps) => React.ReactNode;
  id: keyof GeneralFormValues;
}[] => {
  const t = useTranslations("admin.system.general");

  return [
    {
      component: props => (
        <InheritableTextField
          {...props}
          defaultValue={defaults.siteName}
          kind="siteName"
          label={t("fields.site_name.label")}
          tip={tipOf(
            t("fields.site_name.desc"),
            apiDefaultTitle === null
              ? null
              : t("fields.site_name.api_default", { name: apiDefaultTitle }),
          )}
        />
      ),
      id: "siteName",
    },
    {
      component: props => (
        <InheritableTextField
          {...props}
          defaultValue={defaults.shortName}
          kind="shortName"
          label={t("fields.short_name.label")}
          optional
          tip={tipOf(t("fields.short_name.desc"), t("fields.short_name.tip"))}
        />
      ),
      id: "shortName",
    },
    {
      component: props => (
        <InheritableTextField
          {...props}
          defaultValue={defaults.homeTitle}
          kind="homeTitle"
          label={t("fields.home_title.label")}
          optional
          tip={tipOf(t("fields.home_title.desc"), t("fields.home_title.tip"))}
        />
      ),
      id: "homeTitle",
    },
    {
      component: props => (
        <InheritableTextField
          {...props}
          defaultValue={defaults.description}
          kind="description"
          label={t("fields.description.label")}
          multiline
          optional
          tip={tipOf(t("fields.description.desc"))}
        />
      ),
      id: "description",
    },
    {
      component: props => (
        <InheritableImageField
          {...props}
          inheritedLabel={t("fields.logo.inherited")}
          kind="logo"
          label={t("fields.logo.label")}
          tip={tipOf(t("fields.logo.desc"), t("fields.logo.tip"))}
        />
      ),
      id: "logo",
    },
    {
      component: props => (
        <InheritableImageField
          {...props}
          inheritedLabel={t("fields.logo_dark.inherited")}
          kind="logoDark"
          label={t("fields.logo_dark.label")}
          tip={tipOf(t("fields.logo_dark.desc"))}
        />
      ),
      id: "logoDark",
    },
    {
      component: props => (
        <InheritableImageField
          {...props}
          inheritedLabel={t("fields.favicon.inherited")}
          kind="favicon"
          label={t("fields.favicon.label")}
          tip={tipOf(t("fields.favicon.desc"), t("fields.favicon.tip"))}
        />
      ),
      id: "favicon",
    },
    {
      component: props => (
        <SocialImageField
          {...props}
          inheritedLabel={t(
            `fields.social_image.inherited.${inheritedSocialImageOf(defaults.ogImage)}`,
          )}
          label={t("fields.social_image.label")}
          tip={tipOf(t("fields.social_image.desc"))}
        />
      ),
      id: "socialImage",
    },
    {
      component: props => (
        <InheritableTextField
          {...props}
          defaultValue={defaults.twitterSite}
          kind="twitterSite"
          label={t("fields.x_profile.label")}
          optional
          prefix="@"
          tip={tipOf(t("fields.x_profile.desc"))}
        />
      ),
      id: "twitterSite",
    },
    {
      component: props => (
        <InheritableColorField
          {...props}
          defaultValue={defaults.themeColor}
          label={t("fields.theme_color.label")}
          tip={tipOf(t("fields.theme_color.desc"), t("fields.theme_color.tip"))}
        />
      ),
      id: "themeColor",
    },
    {
      component: props => (
        <InheritableColorField
          {...props}
          defaultValue={defaults.backgroundColor}
          label={t("fields.background_color.label")}
          tip={tipOf(t("fields.background_color.desc"))}
        />
      ),
      id: "backgroundColor",
    },
    {
      component: props => (
        <AppIconField
          {...props}
          label={t("fields.app_icon.label")}
          tip={tipOf(t("fields.app_icon.desc"), t("fields.app_icon.tip"))}
        />
      ),
      id: "appIcon",
    },
  ];
};
