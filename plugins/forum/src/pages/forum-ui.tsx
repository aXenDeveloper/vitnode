import { ArrowLeftIcon, ChatsIcon } from "@phosphor-icons/react/ssr";
import { parseContentContainerColor } from "@vitnode/api/content/containers/color";
import { parseContentContainerIcon } from "@vitnode/api/content/containers/icon";
import { AuthorAttribution } from "@vitnode/core/components/author-attribution";
import { Avatar } from "@vitnode/core/components/avatar";
import {
  resolveRoleName,
  roleTextColor,
} from "@vitnode/core/components/role-name";
import { Badge } from "@vitnode/core/components/ui/badge";
import {
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@vitnode/core/components/ui/breadcrumb";
import { ContainerIcon } from "@vitnode/core/components/ui/container-icon";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { UserFormat } from "@vitnode/core/components/user-format";
import { UserPreview } from "@vitnode/core/components/user-preview";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import { useLocale, useTranslations } from "use-intl";

import type { ForumAttribution, ForumPerson } from "./forum-data";

import { FORUM_HREF } from "./forum-links";

const ForumsCrumb = () => {
  const t = useTranslations("@vitnode/forum.forums");

  return <>{t("title")}</>;
};

/**
 * The breadcrumb of a page under the forum that sits in no forum (start a
 * topic, edit one, my pending posts): Forum, then the page. The route's
 * messages need `@vitnode/forum.forums`.
 */
export const forumPageCrumbs = (Page: React.ComponentType) => ({
  group: () => (
    <>
      <BreadcrumbItem>
        <BreadcrumbLink render={<HrefLink href={FORUM_HREF} />}>
          <ForumsCrumb />
        </BreadcrumbLink>
      </BreadcrumbItem>
      <BreadcrumbSeparator />
      <BreadcrumbItem>
        <BreadcrumbPage>
          <Page />
        </BreadcrumbPage>
      </BreadcrumbItem>
    </>
  ),
});

/** The way back above a page's title. */
export const BackLink = ({
  children,
  href,
}: {
  children: React.ReactNode;
  href: string;
}) => (
  <HrefLink
    className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex min-h-11 w-fit max-w-full min-w-0 items-center gap-2 rounded-md text-sm font-medium wrap-anywhere underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:outline-none"
    data-page-transition="back"
    href={href}
  >
    <ArrowLeftIcon
      aria-hidden="true"
      className="size-4 shrink-0 rtl:rotate-180"
    />
    {children}
  </HrefLink>
);

export const ForumShell = ({
  actions,
  children,
  description,
  title,
}: {
  actions?: React.ReactNode;
  children: React.ReactNode;
  description?: null | string;
  title: React.ReactNode;
}) => (
  <div className="container mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 md:gap-8 md:py-12">
    <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="text-foreground flex items-center gap-3 text-2xl font-semibold tracking-tight text-balance wrap-anywhere sm:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="text-muted-foreground max-w-prose leading-relaxed text-pretty wrap-anywhere">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>

    {children}
  </div>
);

export const RefusedState = ({
  action,
  description,
  icon,
  title,
}: {
  action?: React.ReactNode;
  description: string;
  icon: React.ReactNode;
  title: string;
}) => (
  <div className="container mx-auto flex max-w-3xl px-4 py-8 md:py-12">
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon}</EmptyMedia>
        <EmptyTitle render={<h1 />}>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  </div>
);

/**
 * A forum's color as the tile's background and glyph color: a light wash of
 * it behind, and the color nudged toward the text color in front, so pale
 * palette entries stay readable in both themes.
 */
const forumTint = (color: string): React.CSSProperties => ({
  backgroundColor: `color-mix(in oklch, ${color} 14%, transparent)`,
  color: `color-mix(in oklch, ${color} 85%, var(--foreground) 15%)`,
});

export const ForumIcon = ({
  className,
  color,
  icon,
  ...props
}: Omit<React.ComponentProps<"span">, "children" | "color" | "style"> & {
  /** The forum's `color` field; the primary color when unset. */
  color?: null | string;
  icon: null | string | undefined;
}) => {
  const isImage = parseContentContainerIcon(icon)?.type === "image";
  const tint = isImage ? undefined : parseContentContainerColor(color);

  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg",
        isImage ? "bg-muted" : !tint && "bg-primary/10 text-primary",
        className,
      )}
      style={tint ? forumTint(tint) : undefined}
      {...props}
    >
      <ContainerIcon
        className={isImage ? "size-full rounded-none" : "size-5 text-xl"}
        fallback={<ChatsIcon aria-hidden className="size-5" weight="duotone" />}
        value={icon}
      />
    </span>
  );
};

const AVATAR_SIZE_CLASS = { 24: "size-6", 32: "size-8", 40: "size-10" };

export const PersonAvatar = ({
  person,
  size = 32,
}: {
  person: ForumPerson;
  size?: keyof typeof AVATAR_SIZE_CLASS;
}) =>
  person ? (
    <UserPreview
      className="shrink-0 rounded-full"
      decorative
      nameCode={person.nameCode}
    >
      <Avatar
        alt=""
        className={AVATAR_SIZE_CLASS[size]}
        size={size}
        user={person}
      />
    </UserPreview>
  ) : (
    <span
      aria-hidden="true"
      className={cn("bg-muted shrink-0 rounded-full", AVATAR_SIZE_CLASS[size])}
    />
  );

/** A member with a link to their profile, or who wrote it without an account. */
export const PersonName = ({
  attribution,
  person,
}: {
  attribution: ForumAttribution;
  person: ForumPerson;
}) =>
  person ? (
    <UserFormat format link user={person} />
  ) : (
    <AuthorAttribution attribution={attribution} />
  );

/** The member's primary role in the reader's language, in the role's color. */
export const PersonRole = ({ person }: { person: ForumPerson }) => {
  const locale = useLocale();
  const name = resolveRoleName({ name: person?.role.name ?? [] }, locale);
  if (!name) return null;

  return (
    <Badge
      className="max-w-40 shrink"
      style={
        person?.role.color
          ? { color: roleTextColor(person.role.color) }
          : undefined
      }
      variant="outline"
    >
      <span className="truncate">{name}</span>
    </Badge>
  );
};

export { DateFormat as TimeAgo } from "@vitnode/core/components/date-format";
