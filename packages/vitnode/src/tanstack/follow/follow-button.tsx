import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { FollowDelivery } from "@vitnode/api/lib/notifications/follow";
import type { NotificationEmailMode } from "@vitnode/api/lib/notifications/types";

import {
  ArrowClockwiseIcon,
  BellIcon,
  BellSimpleIcon,
  BellSlashIcon,
  CalendarBlankIcon,
  CalendarDotsIcon,
  CaretDownIcon,
  CheckIcon,
  EnvelopeSimpleIcon,
  EyeSlashIcon,
  LightningIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  ButtonGroup,
  ButtonGroupSeparator,
} from "@/components/ui/button-group";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { countFormatter } from "@/components/ui/sliding-number-utils";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { NOTIFICATION_SETTINGS_HREF } from "@/views/notifications/notifications-query";

import type {
  ContentFollowConfig,
  ContentFollowState,
  FollowMessages,
} from "./query";

import { LOGIN_PATH, returnToFor } from "../auth/redirects";
import { useSessionQuery } from "../auth/session-query";
import { RouteMessages } from "../i18n/route-messages";
import { FollowToggle, useFollowBeat } from "./follow-toggle";
import {
  contentFollowersQueryOptions,
  contentFollowQueryKey,
  contentFollowQueryOptions,
  ContentFollowRequestError,
  readContentFollowResponse,
} from "./query";

const FollowersDialog = React.lazy(
  async () => await import("./followers-dialog"),
);

/** The message namespaces the follow control renders with. */
export const CONTENT_FOLLOW_NAMESPACES = [
  "core.global",
  "core.follow",
] as const;

/** The control's texts unless `messages` names others. */
const DEFAULT_MESSAGES: FollowMessages = "core.follow";

const EMAIL_OPTIONS = [
  { icon: EnvelopeSimpleIcon, mode: "none" },
  { icon: LightningIcon, mode: "immediate" },
  { icon: CalendarDotsIcon, mode: "daily" },
  { icon: CalendarBlankIcon, mode: "weekly" },
] as const satisfies readonly {
  icon: PhosphorIcon;
  mode: NotificationEmailMode;
}[];

/** What a follow starts with before the viewer picks anything. */
const FIRST_DELIVERY: FollowDelivery = { email: "none", inApp: true };

/** The saved delivery and visibility, so Undo can put an unfollow back. */
interface FollowChoice {
  anonymous: boolean;
  delivery: FollowDelivery;
}

type FollowAction =
  | (FollowChoice & { kind: "save" })
  | { kind: "follow" }
  | { kind: "unfollow" };

const notifies = (delivery: FollowDelivery, emailOffered: boolean) =>
  delivery.inApp || (emailOffered && delivery.email !== "none");

/**
 * The signed-in viewer's follow of one record, with the actions that change
 * it. Each action sends one request and keeps the answer as the cached
 * state; a failed one shows an error toast and leaves the state as it was.
 */
export const useContentFollow = (
  config: ContentFollowConfig & {
    /** Message namespace of the texts; see `ContentFollowButton`. */
    messages?: FollowMessages;
    /** Called after each saved change, to refresh data that shows it. */
    onChange?: () => void;
    userId: number;
  },
) => {
  const t = useTranslations(config.messages ?? DEFAULT_MESSAGES);
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const query = useQuery(
    contentFollowQueryOptions({ config, userId: config.userId }),
  );
  const key = contentFollowQueryKey(
    config.userId,
    config.contentTypeId,
    config.id,
  );
  const followersKey = contentFollowersQueryOptions({
    config,
    userId: config.userId,
  }).queryKey;

  const mutation = useMutation({
    // The choice an unfollow ends, so its toast can put it back.
    onMutate: (): FollowChoice | null => {
      const state = queryClient.getQueryData<ContentFollowState>(key);

      return state?.delivery
        ? { anonymous: state.anonymous, delivery: state.delivery }
        : null;
    },
    mutationFn: async (
      action: FollowAction,
    ): Promise<ContentFollowState | null> => {
      if (action.kind === "unfollow") {
        const response = await config.unfollow();
        if (!response.ok) throw new ContentFollowRequestError(response.status);

        return null;
      }

      return await readContentFollowResponse(
        await config.save(
          action.kind === "save"
            ? { anonymous: action.anonymous, delivery: action.delivery }
            : {},
        ),
      );
    },
    onError: error => {
      toast.error(t("error.title"), {
        description:
          error instanceof ContentFollowRequestError && error.status === 404
            ? t("error.gone")
            : error instanceof ContentFollowRequestError && error.status === 403
              ? t("error.forbidden")
              : tErrors("internal_server_error"),
      });
    },
    onSuccess: (state, action, previous) => {
      config.onChange?.();
      queryClient.setQueryData<ContentFollowState>(
        key,
        current =>
          state ??
          // Unfollow answers 204; keep the rest until the refetch below.
          (current && {
            ...current,
            delivery: null,
            followerCount: current.followerCount - (current.following ? 1 : 0),
            following: false,
          }),
      );
      // The list shows the viewer's row and its visibility.
      void queryClient.invalidateQueries({ queryKey: followersKey });
      // Following and delivery changes confirm themselves in the control.
      // Unfollow is one click away, so it offers an undo.
      if (action.kind !== "unfollow") return;
      // While not following, `anonymous` is the account's default for a new
      // follow, which only the server knows.
      void queryClient.invalidateQueries({ exact: true, queryKey: key });
      toast.success(t("toast.unfollowed"), {
        action: previous
          ? {
              label: t("undo"),
              onClick: () => {
                mutation.mutate({ kind: "save", ...previous });
              },
            }
          : undefined,
        description: t("panel.silent"),
      });
    },
  });

  return { mutation, query };
};

/** The placeholder while the session or the follow state loads, sized like what replaces it. */
const followSkeletonClassName = (
  iconOnly: boolean | undefined,
  hideCount?: boolean,
  size: "default" | "sm" = "sm",
) => {
  const height = size === "default" ? "h-9" : "h-8";

  return iconOnly
    ? "size-9 rounded-md"
    : hideCount
      ? `${height} w-32 rounded-md`
      : `${height} w-44 rounded-md`;
};

const GuestFollowButton = ({
  className,
  iconOnly,
  messages,
  size = "sm",
}: {
  className?: string;
  iconOnly?: boolean;
  messages: FollowMessages;
  size?: "default" | "sm";
}) => {
  const t = useTranslations(messages);
  const returnTo = useRouterState({
    select: state => returnToFor(state.location),
  });

  return (
    <Link
      aria-label={t("sign_in_to_follow")}
      className={cn(
        buttonVariants({ size: iconOnly ? "icon" : size, variant: "default" }),
        className,
      )}
      search={{ returnTo }}
      to={LOGIN_PATH}
    >
      <PlusIcon aria-hidden="true" />
      {iconOnly ? null : t("follow")}
    </Link>
  );
};

/**
 * The delivery and visibility form. Mounted with each open, so it always
 * starts from what is saved; nothing changes until Follow or Save.
 */
const FollowPanel = ({
  isSaving,
  messages,
  onOpenFollowers,
  onSaved,
  onSubmit,
  state,
}: {
  isSaving: boolean;
  messages: FollowMessages;
  onOpenFollowers: () => void;
  onSaved: () => void;
  onSubmit: (choice: FollowChoice) => Promise<unknown>;
  state: ContentFollowState;
}) => {
  const t = useTranslations(messages);
  const id = React.useId();
  const saved = state.delivery ?? FIRST_DELIVERY;
  const [delivery, setDelivery] = React.useState(saved);
  // The form's starting value: the panel mounts anew with each open.
  // react-doctor-disable-next-line react-doctor/no-derived-useState
  const [anonymous, setAnonymous] = React.useState(state.anonymous);
  const emailModes = EMAIL_OPTIONS.filter(
    option =>
      option.mode === "none" ||
      state.availableDelivery.emailModes.includes(option.mode),
  );
  const emailOffered = emailModes.length > 1;
  const dirty =
    delivery.inApp !== saved.inApp ||
    delivery.email !== saved.email ||
    anonymous !== state.anonymous;
  const rowClassName =
    "-mx-2 flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 leading-relaxed hover:bg-muted/60";
  const iconClassName = "mt-1 size-4 shrink-0 text-muted-foreground";

  return (
    // Saves with the plugin's own `fetcher`, in a popover that needs JavaScript.
    // react-doctor-disable-next-line react-doctor/no-prevent-default
    <form
      className="flex flex-col"
      onSubmit={async event => {
        event.preventDefault();
        if (isSaving) return;
        try {
          await onSubmit({ anonymous, delivery });
        } catch {
          // A failed save keeps the panel open; the hook shows the error.
          return;
        }
        onSaved();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b p-4">
        <h2 className="text-foreground text-base font-semibold text-balance">
          {state.following ? t("panel.title_following") : t("panel.title")}
        </h2>
        <button
          className="text-muted-foreground hover:text-foreground relative flex items-center gap-1.5 text-sm tabular-nums underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3"
          onClick={onOpenFollowers}
          type="button"
        >
          <UsersIcon aria-hidden="true" className="size-4" weight="duotone" />
          {t("panel.followers", { count: state.followerCount })}
        </button>
      </div>

      <section
        aria-labelledby={`${id}-app`}
        className="flex flex-col gap-1 px-4 pt-4 pb-2"
      >
        <h3
          className="text-muted-foreground text-xs font-medium"
          id={`${id}-app`}
        >
          {t("panel.in_app_heading")}
        </h3>
        <label className={rowClassName} htmlFor={`${id}-in-app`}>
          <Checkbox
            checked={delivery.inApp}
            className="mt-1"
            id={`${id}-in-app`}
            onCheckedChange={checked => {
              setDelivery(current => ({ ...current, inApp: checked }));
            }}
          />
          <BellIcon
            aria-hidden="true"
            className={iconClassName}
            weight="duotone"
          />
          <span className="text-foreground">{t("panel.in_app")}</span>
        </label>
      </section>

      {emailOffered ? (
        <section
          aria-labelledby={`${id}-email`}
          className="flex flex-col gap-1 px-4 pt-2 pb-2"
        >
          <h3
            className="text-muted-foreground text-xs font-medium"
            id={`${id}-email`}
          >
            {t("panel.email_heading")}
          </h3>
          <RadioGroup
            aria-labelledby={`${id}-email`}
            className="gap-0"
            onValueChange={value => {
              setDelivery(current => ({
                ...current,
                email: value as NotificationEmailMode,
              }));
            }}
            value={delivery.email}
          >
            {emailModes.map(({ icon: Icon, mode }) => (
              <label
                className={rowClassName}
                htmlFor={`${id}-${mode}`}
                key={mode}
              >
                <RadioGroupItem
                  className="mt-1"
                  id={`${id}-${mode}`}
                  value={mode}
                />
                <Icon
                  aria-hidden="true"
                  className={iconClassName}
                  weight="duotone"
                />
                <span className="text-foreground">
                  {t(`panel.email_${mode}`)}
                </span>
              </label>
            ))}
          </RadioGroup>
        </section>
      ) : null}

      {notifies(delivery, emailOffered) ? null : (
        <p
          className="text-muted-foreground mx-4 mb-2 flex items-center gap-2 text-sm leading-relaxed"
          role="status"
        >
          <BellSlashIcon
            aria-hidden="true"
            className="size-4 shrink-0"
            weight="duotone"
          />
          {t("panel.silent")}
        </p>
      )}

      <Separator className="mx-4 my-1 data-[orientation=horizontal]:w-auto" />

      <label
        className="hover:bg-muted/60 mx-2 my-2 flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 leading-relaxed"
        htmlFor={`${id}-anonymous`}
      >
        <Checkbox
          checked={anonymous}
          id={`${id}-anonymous`}
          onCheckedChange={setAnonymous}
        />
        <EyeSlashIcon
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0"
          weight="duotone"
        />
        <span className="text-foreground">{t("panel.anonymous")}</span>
      </label>

      <div className="bg-muted/40 flex flex-wrap items-center gap-2 border-t p-3">
        <Button
          disabled={state.following && !dirty}
          isLoading={isSaving}
          size="sm"
          type="submit"
        >
          {state.following ? (
            <CheckIcon aria-hidden="true" />
          ) : (
            <BellSimpleIcon aria-hidden="true" weight="duotone" />
          )}
          {state.following ? t("panel.save") : t("follow")}
        </Button>
        <Link
          className="text-muted-foreground hover:text-foreground ms-auto flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
          onClick={onSaved}
          to={NOTIFICATION_SETTINGS_HREF}
        >
          <SlidersHorizontalIcon
            aria-hidden="true"
            className="size-4"
            weight="duotone"
          />
          {t("panel.settings")}
        </Link>
      </div>
    </form>
  );
};

/** A failed load: retry in place, announcing the error to screen readers. */
const FollowLoadError = ({
  className,
  iconOnly,
  isRetrying,
  messages,
  onRetry,
  size = "sm",
}: {
  className?: string;
  iconOnly?: boolean;
  isRetrying: boolean;
  messages: FollowMessages;
  onRetry: () => void;
  size?: "default" | "sm";
}) => {
  const t = useTranslations(messages);
  const alert = (
    <span className="sr-only" role="alert">
      {t("error.load")}
    </span>
  );

  return iconOnly ? (
    <Button
      aria-label={t("retry")}
      className={className}
      isLoading={isRetrying}
      onClick={onRetry}
      size="icon"
      variant="outline"
    >
      <ArrowClockwiseIcon aria-hidden="true" />
      {alert}
    </Button>
  ) : (
    <Button
      className={className}
      isLoading={isRetrying}
      onClick={onRetry}
      size={size}
      variant="outline"
    >
      <ArrowClockwiseIcon aria-hidden="true" />
      {t("retry")}
      {alert}
    </Button>
  );
};

/** The chevron at the end of the group and the panel it opens. */
const FollowOptions = ({
  busy,
  children,
  label,
  onOpenChange,
  open,
  size,
  variant,
}: {
  busy: boolean;
  /** The panel, mounted with each open. */
  children: React.ReactNode;
  label: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  size: "default" | "sm";
  variant: "default" | "outline";
}) => (
  <Popover onOpenChange={onOpenChange} open={open}>
    <PopoverTrigger
      render={
        <Button
          aria-label={label}
          disabled={busy && !open}
          size={size === "default" ? "icon" : "icon-sm"}
          variant={variant}
        />
      }
    >
      <CaretDownIcon aria-hidden="true" />
    </PopoverTrigger>
    <PopoverContent
      align="end"
      className="max-h-(--available-height) w-[min(26rem,calc(100vw-2rem))] gap-0 overflow-y-auto overscroll-contain p-0"
    >
      {children}
    </PopoverContent>
  </Popover>
);

/** The follower count segment; opens the followers list. */
const FollowerCount = ({
  count,
  messages,
  onOpen,
  size,
  variant,
}: {
  count: number;
  messages: FollowMessages;
  onOpen: () => void;
  size: "default" | "sm";
  variant: "default" | "outline";
}) => {
  const t = useTranslations(messages);
  const locale = useLocale();
  const label = t("followers_label", { count });

  return (
    <>
      <TooltipWithContent text={label}>
        <Button
          aria-label={label}
          className="min-w-9 px-2 tabular-nums"
          onClick={onOpen}
          size={size}
          variant={variant}
        >
          <SlidingNumber
            formatter={countFormatter(locale, count >= 1000)}
            value={count}
          />
        </Button>
      </TooltipWithContent>
      {variant === "default" ? <PrimarySeparator /> : null}
    </>
  );
};

/** The toggle's own request in flight, or `null` while saving or idle. */
const pendingToggle = (
  action: FollowAction | undefined,
): "follow" | "unfollow" | null =>
  action?.kind === "follow" || action?.kind === "unfollow" ? action.kind : null;

const SignedInFollowButton = ({
  className,
  hideCount,
  iconOnly,
  messages,
  onChange,
  size = "sm",
  userId,
  ...config
}: ContentFollowConfig & {
  className?: string;
  hideCount?: boolean;
  iconOnly?: boolean;
  messages: FollowMessages;
  onChange?: () => void;
  size?: "default" | "sm";
  userId: number;
}) => {
  const t = useTranslations(messages);
  const { mutation, query } = useContentFollow({
    ...config,
    messages,
    onChange,
    userId,
  });
  const { beat, play } = useFollowBeat();
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [followersOpen, setFollowersOpen] = React.useState(false);
  // Mounted on first open and kept, so the chunk and the list load only on
  // demand and the dialog still animates out.
  const [followersMounted, setFollowersMounted] = React.useState(false);

  if (query.isPending) {
    return (
      <Skeleton
        className={cn(
          followSkeletonClassName(iconOnly, hideCount, size),
          className,
        )}
        data-testid="content-follow-skeleton"
      />
    );
  }

  if (query.isError) {
    return (
      <FollowLoadError
        className={className}
        iconOnly={iconOnly}
        isRetrying={query.isFetching}
        messages={messages}
        onRetry={() => void query.refetch()}
        size={size}
      />
    );
  }

  const state = query.data;
  const { followerCount: count, following } = state;
  const pendingAction = mutation.isPending ? mutation.variables : undefined;
  const busy = mutation.isPending;
  // Follow is the call to action; Following settles into an outline once the
  // beat has played, so the whole group changes color together.
  const variant = following && beat === "idle" ? "outline" : "default";

  const toggle = (
    <FollowToggle
      beat={beat}
      className={iconOnly ? className : undefined}
      disabled={busy}
      following={following}
      iconOnly={iconOnly}
      messages={messages}
      onToggle={() => {
        if (following) mutation.mutate({ kind: "unfollow" });
        else play(mutation.mutateAsync({ kind: "follow" }));
      }}
      pending={pendingToggle(pendingAction)}
      size={size}
      variant={variant}
    />
  );

  // Only the toggle: the count and the delivery panel need the full control.
  if (iconOnly) return toggle;

  const openFollowers = () => {
    setPanelOpen(false);
    setFollowersMounted(true);
    setFollowersOpen(true);
  };

  return (
    <>
      <ButtonGroup
        aria-label={t("group_label")}
        className={cn(
          // Primary segments keep a transparent border; fill it so no page
          // shows between them.
          variant === "default" && "*:data-[slot=button]:border-primary",
          className,
        )}
      >
        {toggle}
        {variant === "default" ? <PrimarySeparator /> : null}
        {hideCount ? null : (
          <FollowerCount
            count={count}
            messages={messages}
            onOpen={openFollowers}
            size={size}
            variant={variant}
          />
        )}
        <FollowOptions
          busy={busy}
          label={t("menu_label")}
          onOpenChange={setPanelOpen}
          open={panelOpen}
          size={size}
          variant={variant}
        >
          <FollowPanel
            isSaving={pendingAction?.kind === "save"}
            messages={messages}
            onOpenFollowers={openFollowers}
            onSaved={() => {
              setPanelOpen(false);
            }}
            onSubmit={async choice =>
              await mutation.mutateAsync({ kind: "save", ...choice })
            }
            state={state}
          />
        </FollowOptions>
      </ButtonGroup>
      {followersMounted ? (
        <React.Suspense fallback={null}>
          <FollowersDialog
            config={config}
            followerCount={count}
            messages={messages}
            onOpenChange={setFollowersOpen}
            open={followersOpen}
            userId={userId}
          />
        </React.Suspense>
      ) : null}
    </>
  );
};

/** A hairline between primary segments; outline segments draw their own border. */
const PrimarySeparator = () => (
  <ButtonGroupSeparator className="my-0 bg-[color-mix(in_oklch,var(--primary),var(--primary-foreground)_35%)]" />
);

/**
 * A split Follow control for one record - a forum topic, a blog article:
 * `[Follow][count][v]`. The main button toggles the follow (account defaults
 * on follow; unfollow offers Undo in a toast). The count opens the followers
 * list, loaded on first open. The chevron opens a panel to pick in-app
 * notifications, an email mode (only when the site sends email) and whether
 * to follow anonymously; it saves on **Follow** or **Save**. Guests get a
 * sign-in link and never query follow state. Universal; renders on the
 * server as a skeleton unless the loader warmed it with `queryContentFollow`.
 *
 * The plugin passes typed handlers that call `fetcher` inline.
 *
 * @example
 * ```tsx
 * import { ContentFollowButton } from "@vitnode/core/tanstack/follow";
 * import { fetcher } from "@vitnode/core/tanstack/fetcher";
 *
 * <ContentFollowButton
 *   contentTypeId={topicContentType.id}
 *   followers={async ({ cursor }) =>
 *     await fetcher({
 *       plugin: "@vitnode/forum",
 *       module: "content/topics",
 *       method: "get",
 *       path: "/{id}/followers",
 *       args: { params: { id: topic.id }, query: { cursor } },
 *     })
 *   }
 *   id={topic.id}
 *   read={async () =>
 *     await fetcher({
 *       plugin: "@vitnode/forum",
 *       module: "content/topics",
 *       method: "get",
 *       path: "/{id}/follow",
 *       args: { params: { id: topic.id } },
 *     })
 *   }
 *   save={async body =>
 *     await fetcher({
 *       plugin: "@vitnode/forum",
 *       module: "content/topics",
 *       method: "put",
 *       path: "/{id}/follow",
 *       args: { params: { id: topic.id }, body },
 *     })
 *   }
 *   unfollow={async () =>
 *     await fetcher({
 *       plugin: "@vitnode/forum",
 *       module: "content/topics",
 *       method: "delete",
 *       path: "/{id}/follow",
 *       args: { params: { id: topic.id } },
 *     })
 *   }
 * />;
 * ```
 */
export const ContentFollowButton = ({
  className,
  hideCount,
  iconOnly,
  messages = DEFAULT_MESSAGES,
  onChange,
  size = "sm",
  ...config
}: ContentFollowConfig & {
  className?: string;
  /**
   * Leaves out the follower count segment: `[Follow][v]`. For a page that
   * already shows the count beside the control, such as a member profile. The
   * followers list stays one click away in the chevron panel.
   */
  hideCount?: boolean;
  /**
   * Only the toggle, as a 36px icon button: a member toggles following, a guest
   * signs in; the label is spoken, not shown. The follower count and the
   * delivery panel stay out, so render the full control somewhere too.
   */
  iconOnly?: boolean;
  /**
   * The message namespace of every text, loaded with `core.follow`. Defaults
   * to `core.follow` (wording about content and comments); the member follow
   * passes `core.follow.member`. A namespace needs the same keys.
   */
  messages?: FollowMessages;
  /** Called after each saved change - to refresh data that shows the count. */
  onChange?: () => void;
  /** Button height: `"sm"` (32px, default) or `"default"` (36px). */
  size?: "default" | "sm";
}) => {
  const session = useSessionQuery();
  const userId = session.data?.user?.id;
  const skeleton = (
    <Skeleton
      className={cn(
        followSkeletonClassName(iconOnly, hideCount, size),
        className,
      )}
    />
  );

  return (
    <React.Suspense fallback={skeleton}>
      <RouteMessages namespaces={CONTENT_FOLLOW_NAMESPACES}>
        {session.isPending ? (
          skeleton
        ) : userId === undefined ? (
          <GuestFollowButton
            className={className}
            iconOnly={iconOnly}
            messages={messages}
            size={size}
          />
        ) : (
          <SignedInFollowButton
            className={className}
            hideCount={hideCount}
            iconOnly={iconOnly}
            messages={messages}
            onChange={onChange}
            size={size}
            userId={userId}
            {...config}
          />
        )}
      </RouteMessages>
    </React.Suspense>
  );
};
