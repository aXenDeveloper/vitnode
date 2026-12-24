import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";

import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import { userProfileQueryOptions } from "@/views/profile/profile-query";

import { lazyDrawer } from "./lazy-drawer";
import { HoverCard, HoverCardTrigger } from "./ui/hover-card";
import { UserPreviewHandleContext } from "./user-preview-context";
import { loadUserPreviewCard, UserPreviewPopup } from "./user-preview-popup";
import { userProfileHref } from "./user-profile-href";

interface UserPreviewProps {
  children: React.ReactNode;
  className?: string;
  /**
   * Hides the trigger from screen readers and the tab order, for a duplicate
   * of a linked name right beside it - an avatar, usually. Pointer and touch
   * users still get the preview. Defaults to `false`.
   */
  decorative?: boolean;
  /** The member's URL name: the profile to link to and to load. */
  nameCode: string;
  style?: React.CSSProperties;
  title?: string;
}

const useWarmPreview = (nameCode: string) => {
  const queryClient = useQueryClient();

  return () => {
    void loadUserPreviewCard().catch(() => undefined);
    void queryClient
      .query(userProfileQueryOptions({ nameCode }))
      .catch(() => undefined);
  };
};

const UserPreviewHoverCard = ({
  children,
  className,
  decorative,
  nameCode,
  style,
  title,
}: UserPreviewProps) => {
  const handle = React.use(UserPreviewHandleContext);
  const warmPreview = useWarmPreview(nameCode);
  // The shared card reads a new payload as a move to another trigger.
  const payload = React.useMemo(() => ({ nameCode }), [nameCode]);

  const trigger = (
    <HoverCardTrigger
      closeDelay={100}
      delay={400}
      handle={handle ?? undefined}
      onFocus={warmPreview}
      payload={payload}
      render={
        <Link
          aria-hidden={decorative ? true : undefined}
          className={cn(
            "focus-visible:ring-ring/50 rounded-sm outline-none focus-visible:ring-3",
            className,
          )}
          preload={false}
          style={style}
          tabIndex={decorative ? -1 : undefined}
          title={title}
          to={userProfileHref(nameCode)}
        />
      }
    >
      {children}
    </HoverCardTrigger>
  );

  if (handle) return trigger;

  return (
    <HoverCard>
      {trigger}
      <UserPreviewPopup payload={payload} />
    </HoverCard>
  );
};

const { Drawer: UserPreviewDrawer, prepare: prepareDrawer } = lazyDrawer(
  async () => (await import("./user-preview-drawer")).UserPreviewDrawer,
);

const UserPreviewSheet = ({
  children,
  className,
  decorative,
  nameCode,
  style,
  title,
}: UserPreviewProps) => {
  const router = useRouter();
  const warmPreview = useWarmPreview(nameCode);
  const [open, setOpen] = React.useState<boolean | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const id = React.useId();
  const prepare = () => {
    prepareDrawer();
    warmPreview();
  };

  React.useEffect(() => {
    if (!open) return;

    return router.subscribe("onBeforeNavigate", () => {
      setOpen(false);
    });
  }, [open, router]);

  return (
    <>
      <button
        aria-controls={open ? id : undefined}
        aria-expanded={!!open}
        aria-haspopup="dialog"
        aria-hidden={decorative ? true : undefined}
        className={cn(
          // Names are ~20px and avatars ~32px tall: a centred 44px tall touch
          // target, without changing the layout.
          "focus-visible:ring-ring/50 relative cursor-pointer touch-manipulation rounded-sm text-start outline-none after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 focus-visible:ring-3",
          className,
        )}
        data-slot="drawer-trigger"
        onClick={() => setOpen(true)}
        onFocus={prepare}
        onPointerDown={prepare}
        ref={triggerRef}
        style={style}
        tabIndex={decorative ? -1 : undefined}
        title={title}
        type="button"
      >
        {children}
      </button>
      {open !== null && (
        <UserPreviewDrawer
          id={id}
          nameCode={nameCode}
          onOpenChange={setOpen}
          open={open}
          triggerRef={triggerRef}
        />
      )}
    </>
  );
};

/**
 * A link to a member's profile that previews it: cover, avatar with online
 * status, name, primary role, reputation, join date and last visit - plus the
 * member's warning summary for moderators. With a mouse it opens as a hover
 * card after the pointer rests on it or it gets keyboard focus; on touch
 * screens a tap opens it as a swipeable bottom sheet with a "View profile"
 * button. The preview fetches the public profile itself (shared with the
 * profile page's cache), so pass only the `nameCode`. Universal; renders the
 * link on the server and switches to the sheet trigger after hydration on
 * touch devices.
 *
 * `UserFormat` with `link` already uses it; reach for it directly to give an
 * avatar or any other element the same preview. Under a `UserPreviewProvider`
 * (`VitNodeRootProviders` renders one) the hover card is shared with every
 * other preview instead of mounted per link.
 *
 * @example
 * ```tsx
 * import { Avatar } from "@vitnode/core/components/avatar";
 * import { UserPreview } from "@vitnode/core/components/user-preview";
 *
 * <UserPreview decorative nameCode={user.nameCode}>
 *   <Avatar alt="" size={32} user={user} />
 * </UserPreview>;
 * ```
 */
export const UserPreview = (props: UserPreviewProps) =>
  useCoarsePointer() ? (
    <UserPreviewSheet {...props} />
  ) : (
    <UserPreviewHoverCard {...props} />
  );

export { UserPreviewProvider } from "./user-preview-provider";
