import { MapPinIcon, UserPlusIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { NavigationIcon } from "@/lib/navigation";

import { buttonVariants } from "@/components/ui/button";
import { appFeatureLinks } from "@/lib/app-features";
import { useSessionQuery } from "@/tanstack/auth";

import type { HomeContent } from "./content";

import { RouteMessages } from "../i18n/route-messages";
import { useMainShell } from "../layout/main-shell";
import { HrefLink } from "../link/href-link";
import { useSiteMetadata } from "../site-settings/hooks";
import { itemSections, VISIT_ID } from "./content";
import { SiteIcon } from "./site-icon";

const MAX_LINKS = 5;
const MAX_SATELLITES = 4;

/** Where the small icons sit around the large one. */
const SATELLITES = [
  "top-[6%] left-[10%] -rotate-8",
  "right-[6%] bottom-[12%] rotate-6",
  "top-[14%] right-[4%] rotate-10",
  "bottom-[6%] left-[4%] -rotate-6",
];

/** A button of the {@link Hero}. */
export interface HeroLink {
  href: string;
  icon?: NavigationIcon;
  label: string;
}

/** The site's icon on soft rings, with the icons of what it offers around it. */
const HeroArt = ({
  icon,
  satellites,
}: {
  icon: string;
  satellites: readonly string[];
}) => (
  <div
    aria-hidden
    className="text-primary relative mx-auto flex aspect-square w-44 shrink-0 items-center justify-center sm:w-64 lg:mx-0 lg:w-96"
  >
    <span className="absolute inset-0 rounded-full border border-current opacity-15" />
    <span className="absolute inset-[9%] rounded-full bg-current opacity-10" />
    <span className="absolute inset-[22%] rounded-full bg-current opacity-10" />
    <SiteIcon
      className="relative size-1/2 text-7xl sm:text-9xl lg:text-[11rem]"
      name={icon}
    />
    {satellites.map((name, index) => (
      <span
        className={cn(
          "bg-card absolute flex size-10 items-center justify-center rounded-xl shadow-md sm:size-14 lg:size-18 lg:rounded-2xl",
          SATELLITES[index],
        )}
        key={name}
      >
        <SiteIcon
          className="size-6 text-2xl sm:size-8 sm:text-3xl lg:size-10 lg:text-4xl"
          name={name}
        />
      </span>
    ))}
  </div>
);

const HeroLinks = ({
  hasVisit,
  links,
}: {
  hasVisit: boolean;
  links: readonly HeroLink[];
}) => {
  const t = useTranslations("core.home");
  const { data } = useSessionQuery();
  const { translate } = useMainShell();
  // What the site was extended with is what people come for.
  const features = appFeatureLinks()
    .filter(({ isSubPage }) => !isSubPage)
    .map(({ item: { href = "", icon, title } }): HeroLink => ({
      href,
      icon,
      label: translate(title) ?? title,
    }));
  const shown = [
    ...features,
    ...links,
    ...(hasVisit
      ? [{ href: `/#${VISIT_ID}`, icon: MapPinIcon, label: t("visit") }]
      : data?.user
        ? []
        : [{ href: "/register", icon: UserPlusIcon, label: t("sign_up") }]),
  ].slice(0, MAX_LINKS);

  return (
    <div className="flex flex-wrap gap-3">
      {shown.map(({ href, icon: Icon, label }, index) => (
        <HrefLink
          className={buttonVariants({
            size: "lg",
            variant: index === 0 ? "default" : "outline",
          })}
          href={href}
          key={href}
        >
          {Icon ? <Icon aria-hidden weight="duotone" /> : null}
          {label}
        </HrefLink>
      ))}
    </div>
  );
};

/** Props of {@link Hero}. */
export interface HeroProps extends HomeContent {
  /** Buttons after the ones to the app's own features, e.g. to the blog. */
  links?: readonly HeroLink[];
}

/**
 * The top of the home page: heading, intro, buttons and artwork made from the
 * site's icon. The app's features get a button by themselves, and so does the
 * address, or sign-up on a site without one.
 *
 * @example
 * ```tsx
 * <Hero icon="bread" links={[{ href: "/blog", label: "Read the blog" }]} />
 * ```
 */
export const Hero = ({
  heading,
  icon,
  links = [],
  sections,
  text,
  visit,
}: HeroProps) => {
  const { description, title } = useSiteMetadata();
  const satellites = [
    ...new Set(
      itemSections(sections).flatMap(([, items]) =>
        items.flatMap(item => item.icon ?? []),
      ),
    ),
  ]
    .filter(name => name !== icon)
    .slice(0, MAX_SATELLITES);

  return (
    // Only a tint of the brand color, so the text is readable on any.
    <section className="flex flex-col gap-8 overflow-hidden rounded-3xl bg-[color-mix(in_oklab,var(--primary)_14%,var(--background))] p-6 sm:p-10 lg:flex-row lg:items-center lg:justify-between lg:px-14 lg:py-12">
      <div className="flex min-w-0 flex-col gap-6 py-4">
        <h1 className="text-foreground max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
          {heading ?? title}
        </h1>
        <p className="text-foreground/80 max-w-xl text-lg leading-relaxed text-pretty">
          {text ?? description}
        </p>
        <RouteMessages inherit namespaces={["core.home"]}>
          <HeroLinks hasVisit={visit !== undefined} links={links} />
        </RouteMessages>
      </div>
      {icon === undefined ? null : (
        <HeroArt icon={icon} satellites={satellites} />
      )}
    </section>
  );
};
