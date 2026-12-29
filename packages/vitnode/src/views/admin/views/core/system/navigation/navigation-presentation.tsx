import type {
  SiteNavigationIssue,
  SiteNavigationPresentation,
} from "@vitnode/api/lib/site-navigation";

import { ColumnsIcon, ImageIcon, LinkIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { AutoFormTip } from "@/components/form/common/tip";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { Field, FieldLabel, FieldTitle } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { lineIcon } from "@/lib/line-icon";
import { resolveHeaderNavLink } from "@/tanstack/site-navigation/resolve";
import { NavigationFeature } from "@/views/layouts/theme/header/nav-feature";
import { getVitNodeConfig } from "@/vitnode.config";

import type { DraftChild, DraftText } from "./navigation-model";

import { useGeneralLanguage } from "../general/preview-language";
import { NavigationTextField, useIssueMessage } from "./navigation-fields";
import { useNavItemCatalog } from "./navigation-items";
import { issuesAt } from "./navigation-model";

const NavigationImage = React.lazy(async () => import("./navigation-image"));

const choices = [
  { type: "link", icon: lineIcon(LinkIcon) },
  { type: "group", icon: ColumnsIcon },
  { type: "featured", icon: ImageIcon },
] as const;

const LayoutPanel = ({
  children,
  open,
}: {
  children: React.ReactNode;
  open: boolean;
}) => (
  <Collapsible open={open}>
    <CollapsibleContent className="grid grid-rows-[1fr] transition-[grid-template-rows,opacity] duration-200 ease-in-out data-ending-style:grid-rows-[0fr] data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:grid-rows-[0fr] data-starting-style:opacity-0 motion-reduce:transition-opacity">
      <div className="min-h-0 overflow-hidden">
        <div className="flex flex-col gap-3 px-1 pt-3 pb-1">{children}</div>
      </div>
    </CollapsibleContent>
  </Collapsible>
);

/** Layout travels with the link when it is dragged within or between dropdowns. */
export const NavigationPresentationField = ({
  link,
  issues,
  path,
  onChange,
  onBlur,
  revealed,
}: {
  link: DraftChild;
  issues: readonly SiteNavigationIssue[];
  path: (string | number)[];
  onChange: (value: SiteNavigationPresentation | undefined) => void;
  onBlur: () => void;
  revealed: boolean;
}) => {
  const t = useTranslations("admin.system.navigation.layout");
  const tGlobal = useTranslations("core.global");
  const issueMessage = useIssueMessage();
  const id = React.useId();
  const { language } = useGeneralLanguage();
  const { resolver } = useNavItemCatalog();
  const layout = link.presentation;
  const heading = layout?.type === "group" ? layout.heading : [];
  const image = layout?.type === "featured" ? (layout.image ?? "") : "";
  // Arrowing through the choices must not erase the text just entered.
  const previous = React.useRef<{ image?: string; heading?: DraftText }>({});
  const [failed, setFailed] = React.useState<string>();
  const imageIssue = issuesAt(issues, [...path, "image"])[0];
  const layoutIssue = issuesAt(issues, path)[0];
  const preview =
    layout?.type === "featured"
      ? resolveHeaderNavLink(
          {
            ...link,
            item: link.item ?? undefined,
            icon: link.icon ?? undefined,
            presentation: layout,
          },
          {
            locale: language,
            defaultLocale: getVitNodeConfig().i18n.defaultLocale,
          },
          resolver,
        )
      : null;

  return (
    <div className="@container/layout -mx-1">
      <div className="flex flex-col gap-2 px-1">
        <div className="flex items-center gap-1">
          <FieldTitle id={id}>{t("title")}</FieldTitle>
          <AutoFormTip labelId={id}>{t("tip")}</AutoFormTip>
        </div>
        <RadioGroup
          aria-labelledby={id}
          className="grid-cols-1 gap-2 @xl/layout:grid-cols-3"
          onValueChange={value => {
            if (layout?.type === "featured") previous.current.image = image;
            if (layout?.type === "group") previous.current.heading = heading;
            if (value === "featured")
              onChange({ type: "featured", image: previous.current.image });
            else if (value === "group")
              onChange({
                type: "group",
                heading: previous.current.heading ?? [],
              });
            else onChange(undefined);
          }}
          value={layout?.type ?? "link"}
        >
          {choices.map(({ type, icon: Icon }) => (
            <FieldLabel htmlFor={`${id}-${type}`} key={type}>
              <Field className="h-full gap-2" orientation="horizontal">
                <Icon
                  aria-hidden
                  className="text-muted-foreground size-4 shrink-0"
                  weight="duotone"
                />
                <span className="flex-1">{t(type)}</span>
                <RadioGroupItem id={`${id}-${type}`} value={type} />
              </Field>
            </FieldLabel>
          ))}
        </RadioGroup>
        {layoutIssue ? (
          <p className="text-destructive text-sm leading-relaxed" role="alert">
            {issueMessage(layoutIssue)}
          </p>
        ) : null}
      </div>

      <LayoutPanel open={layout?.type === "group"}>
        <NavigationTextField
          issues={issuesAt(issues, [...path, "heading"])}
          kind="headerLabel"
          label={t("heading")}
          onBlur={onBlur}
          onChange={value => {
            onChange({ type: "group", heading: value });
          }}
          revealed={revealed}
          value={heading}
        />
      </LayoutPanel>

      <LayoutPanel open={layout?.type === "featured"}>
        <div className="grid items-start gap-3 @xl/layout:grid-cols-[minmax(0,1fr)_16rem]">
          <Field aria-labelledby={`${id}-image-label`}>
            <div className="flex items-center gap-1">
              <FieldTitle id={`${id}-image-label`}>
                {t("image")}
                <span className="text-muted-foreground text-xs font-normal">
                  {tGlobal("optional")}
                </span>
              </FieldTitle>
              <AutoFormTip labelId={`${id}-image-label`}>
                {t("image_tip")}
              </AutoFormTip>
            </div>
            <React.Suspense fallback={<Skeleton className="h-20 w-full" />}>
              <NavigationImage
                image={image}
                onChange={url => {
                  if (layout?.type !== "featured") return;
                  setFailed(undefined);
                  onChange({ type: "featured", image: url });
                }}
              />
            </React.Suspense>
            {imageIssue ? (
              <p
                className="text-destructive text-sm leading-relaxed"
                role="alert"
              >
                {issueMessage(imageIssue)}
              </p>
            ) : null}
            {!imageIssue && failed && failed === image.trim() ? (
              <p className="text-warn text-sm leading-relaxed" role="alert">
                {t("image_error")}
              </p>
            ) : null}
          </Field>
          {preview ? (
            <div className="flex w-full">
              <NavigationFeature
                item={preview}
                key={image}
                onImageError={() => {
                  setFailed(image);
                }}
              />
            </div>
          ) : null}
        </div>
      </LayoutPanel>
    </div>
  );
};
