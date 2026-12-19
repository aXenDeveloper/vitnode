import { RssIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { ButtonProps } from "@/components/ui/button";

import { lazyDrawer } from "@/components/lazy-drawer";
import { Button } from "@/components/ui/button";

import type { ContentFeedTarget } from "./links";

const { Drawer: SubscribePanel, prepare: prepareSubscribePanel } = lazyDrawer(
  async () => (await import("./subscribe-panel")).ContentFeedSubscribePanel,
);

/**
 * "Subscribe": a button that opens the RSS / Atom choice for one feed - the
 * scope's name, the feed URL with Copy URL (selecting the text when the
 * clipboard is unavailable) and a direct link. A popover on wide screens, a
 * bottom sheet on phones; its code loads on the first hover, focus or tap,
 * never with the page. Distinct from Follow, which notifies on this site.
 *
 * Render it only where the feed exists for a guest - `guestCanRead` on a
 * category or forum - since a feed is always read as one. Needs the
 * `core.feeds` route messages.
 *
 * @example
 * ```tsx
 * <ContentFeedSubscribe feedKey="forum" name={forum.name} scope={forum.id} />
 * ```
 */
export const ContentFeedSubscribe = ({
  className,
  feedKey,
  name,
  scope = null,
  size,
  variant = "outline",
}: ContentFeedTarget & {
  className?: string;
  /** What the feed is of, e.g. "Blog" or a forum's name. */
  name: string;
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
}) => {
  const t = useTranslations("core.feeds");
  const [open, setOpen] = React.useState<boolean | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  // A press on the trigger also counts as a press outside the open popover,
  // which closes it first: remember whether it was open when the press began.
  const openAtPress = React.useRef<boolean | null>(null);
  const id = React.useId();

  return (
    <>
      <Button
        aria-controls={open ? id : undefined}
        aria-expanded={!!open}
        aria-haspopup="dialog"
        aria-label={t("subscribe_label", { name })}
        className={className}
        onClick={() => {
          const wasOpen = openAtPress.current ?? open === true;
          openAtPress.current = null;
          setOpen(!wasOpen);
        }}
        onFocus={prepareSubscribePanel}
        onPointerDown={() => {
          openAtPress.current = open === true;
          prepareSubscribePanel();
        }}
        onPointerEnter={prepareSubscribePanel}
        ref={triggerRef}
        size={size}
        variant={variant}
      >
        <RssIcon aria-hidden weight="duotone" />
        {t("subscribe")}
      </Button>
      {open === null ? null : (
        <SubscribePanel
          feedKey={feedKey}
          id={id}
          name={name}
          onOpenChange={setOpen}
          open={open}
          scope={scope}
          triggerRef={triggerRef}
        />
      )}
    </>
  );
};
