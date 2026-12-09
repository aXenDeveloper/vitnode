import { parseContentContainerColor } from "@vitnode/api/content/containers/color";
import { parseContentContainerIcon } from "@vitnode/api/content/containers/icon";
import { Avatar } from "@vitnode/core/components/avatar";
import { DateFormat } from "@vitnode/core/components/date-format";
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
import { MessagesSquareIcon } from "lucide-react";
import { useTranslations } from "use-intl";

import type { ForumPerson } from "./forum-data";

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
        <h1 className="text-foreground flex items-center gap-3 text-3xl font-semibold tracking-tight text-balance">
          {title}
        </h1>
        {description ? (
          <p className="text-muted-foreground leading-relaxed text-pretty">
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

/** A forum part's view-transition props; see `forum-transitions.tsx`. */
export interface ForumMorphProps {
  "data-forum-part": string;
  style?: React.CSSProperties;
}

export const ForumIcon = ({
  className,
  color,
  icon,
  morph,
}: {
  className?: string;
  /** The forum's `color` field; the primary color when unset. */
  color?: null | string;
  icon: null | string | undefined;
  /** Makes the icon a part of the forum morph. */
  morph?: ForumMorphProps;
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
      data-forum-part={morph?.["data-forum-part"]}
      style={
        tint || morph?.style
          ? { ...(tint ? forumTint(tint) : {}), ...morph?.style }
          : undefined
      }
    >
      <ContainerIcon
        className={isImage ? "size-full rounded-none" : "size-5 text-xl"}
        fallback={<MessagesSquareIcon className="size-5" />}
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

export const PersonName = ({ person }: { person: ForumPerson }) => {
  const t = useTranslations("@vitnode/forum.forums");

  return person ? (
    <UserFormat format link user={person} />
  ) : (
    <span className="text-muted-foreground font-medium">
      {t("deleted_user")}
    </span>
  );
};

export const TimeAgo = ({ date }: { date: string }) => (
  <time dateTime={new Date(date).toISOString()}>
    <DateFormat date={date} />
  </time>
);
