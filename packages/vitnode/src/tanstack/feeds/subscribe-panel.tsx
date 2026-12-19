import type { ContentFeedFormat } from "@vitnode/api/content/feed-url";

import {
  ArrowSquareOutIcon,
  CheckIcon,
  CopyIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useIsMobile } from "@/hooks/use-mobile";

import type { ContentFeedTarget } from "./links";

import { feedAlternateLinks } from "../metadata/alternates";
import { contentFeedHref } from "./links";

const COPIED_MS = 2000;

type CopyState = "copied" | "failed" | "idle";

/** The absolute, localized URL of one feed, on the site's configured origin. */
const useFeedUrl = (
  target: ContentFeedTarget & { format: ContentFeedFormat },
): string => {
  const locale = useLocale();
  const path = contentFeedHref(target);

  return (
    feedAlternateLinks({
      feeds: [{ format: target.format, path, title: path }],
      locale,
    })[0]?.href ?? path
  );
};

const SubscribeBody = ({ feedKey, scope }: ContentFeedTarget) => {
  const t = useTranslations("core.feeds");
  const [format, setFormat] = React.useState<ContentFeedFormat>("rss");
  const [copy, setCopy] = React.useState<CopyState>("idle");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const inputId = React.useId();
  const statusId = React.useId();
  const url = useFeedUrl({ feedKey, format, scope });

  React.useEffect(() => {
    if (copy !== "copied") return;
    const timer = setTimeout(() => {
      setCopy("idle");
    }, COPIED_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [copy]);

  const selectUrl = () => {
    inputRef.current?.focus();
    inputRef.current?.select();
  };

  const copyUrl = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("No clipboard");
      await navigator.clipboard.writeText(url);
      setCopy("copied");
      toast.success(t("copied"), { description: t("copied_desc") });
    } catch {
      // Without clipboard access (an insecure origin, a denied permission,
      // an old browser) the URL is selected so one keystroke copies it.
      setCopy("failed");
      selectUrl();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <ToggleGroup
        aria-label={t("format")}
        className="w-full"
        onValueChange={value => {
          const next = value[0];
          if (next === "rss" || next === "atom") {
            setFormat(next);
            setCopy("idle");
          }
        }}
        value={[format]}
      >
        <ToggleGroupItem className="flex-1" value="rss">
          {t("rss")}
        </ToggleGroupItem>
        <ToggleGroupItem className="flex-1" value="atom">
          {t("atom")}
        </ToggleGroupItem>
      </ToggleGroup>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium" htmlFor={inputId}>
          {t("url_label")}
        </label>
        <Input
          aria-describedby={statusId}
          className="font-mono text-sm"
          id={inputId}
          onFocus={event => {
            event.currentTarget.select();
          }}
          readOnly
          ref={inputRef}
          spellCheck={false}
          value={url}
        />
        {/* The hint and the fallback share two reserved lines, so the
            buttons never move when one replaces the other. */}
        <p
          aria-live="polite"
          className={cn(
            "min-h-12 text-sm leading-relaxed text-pretty",
            copy === "failed" ? "text-foreground" : "text-muted-foreground",
          )}
          id={statusId}
        >
          {copy === "failed" ? t("copy_failed") : t("hint")}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          className="min-w-32 flex-1"
          onClick={() => {
            void copyUrl();
          }}
        >
          <ActionSwapIcon value={copy === "copied" ? "copied" : "copy"}>
            {copy === "copied" ? (
              <CheckIcon weight="duotone" />
            ) : (
              <CopyIcon weight="duotone" />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={copy === "copied" ? "copied" : "copy"}>
            {copy === "copied" ? t("copied") : t("copy")}
          </ActionSwapText>
        </Button>
        <a
          className={buttonVariants({
            className: "min-w-32 flex-1",
            variant: "outline",
          })}
          href={url}
          rel="noopener"
          target="_blank"
          type={
            format === "rss" ? "application/rss+xml" : "application/atom+xml"
          }
        >
          <ArrowSquareOutIcon aria-hidden weight="duotone" />
          {t("open")}
        </a>
      </div>
    </div>
  );
};

/**
 * The open half of `ContentFeedSubscribe`: a popover anchored to the trigger
 * on wide screens, a bottom sheet on phones. Loaded on demand.
 */
export const ContentFeedSubscribePanel = ({
  feedKey,
  id,
  name,
  onOpenChange,
  open,
  scope,
  triggerRef,
}: ContentFeedTarget & {
  id: string;
  name: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) => {
  const t = useTranslations("core.feeds");
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Drawer onOpenChange={onOpenChange} open={open}>
        <DrawerContent finalFocus={triggerRef} id={id}>
          <div className="flex items-start justify-between gap-2 px-4 pt-3">
            <div className="flex min-w-0 flex-col gap-1">
              <DrawerTitle className="text-base font-semibold text-balance">
                {t("title", { name })}
              </DrawerTitle>
              <DrawerDescription className="text-muted-foreground leading-relaxed text-pretty">
                {t("desc")}
              </DrawerDescription>
            </div>
            <DrawerClose asChild>
              <Button aria-label={t("close")} size="icon" variant="ghost">
                <XIcon aria-hidden weight="duotone" />
              </Button>
            </DrawerClose>
          </div>
          <div className="px-4 pt-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
            <SubscribeBody feedKey={feedKey} scope={scope} />
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover
      onOpenChange={(next, details) => {
        // The trigger toggles itself; a press on it is not "outside".
        const target = details.event?.target;
        if (
          !next &&
          details.reason === "outside-press" &&
          target instanceof Node &&
          triggerRef.current?.contains(target)
        ) {
          return;
        }
        onOpenChange(next);
      }}
      open={open}
    >
      <PopoverContent
        align="end"
        anchor={triggerRef}
        className="w-96 max-w-[calc(100vw-2rem)]"
        finalFocus={triggerRef}
        id={id}
      >
        <PopoverHeader>
          <PopoverTitle className="text-base text-balance">
            {t("title", { name })}
          </PopoverTitle>
          <PopoverDescription className="leading-relaxed text-pretty">
            {t("desc")}
          </PopoverDescription>
        </PopoverHeader>
        <SubscribeBody feedKey={feedKey} scope={scope} />
      </PopoverContent>
    </Popover>
  );
};
