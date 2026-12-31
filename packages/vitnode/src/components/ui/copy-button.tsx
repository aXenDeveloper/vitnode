import type { VariantProps } from "class-variance-authority";

import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { CopyIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { ActionSwapText } from "./action-swap";
import { buttonVariants } from "./button";

const checkPath = "M4 12l5 5 11-11";

type CopyButtonProps = Omit<
  ButtonPrimitive.Props,
  "children" | "className" | "content"
> &
  VariantProps<typeof buttonVariants> & {
    /**
     * `morph` shows a label that morphs letter by letter, keeping the letters
     * "Copy" and "Copied" share, and tints the button while copied. Icon sizes
     * skip the label. `icon` swaps only the icon. Defaults to `"morph"`.
     */
    animation?: "icon" | "morph";
    /**
     * Visible label. With `animation="morph"` it defaults to the translated
     * "Copy" / "Copied" (except on icon sizes), and a string label morphs
     * whenever it changes.
     */
    children?: React.ReactNode;
    className?: string;
    /**
     * The text to copy, or a function returning it (possibly async). A function
     * is called on click, with the button showing as busy until it resolves.
     */
    content: (() => Promise<string> | string) | string;
    /** Controls the copied state yourself. */
    copied?: boolean;
    /** How long the copied state lasts, in milliseconds. Defaults to `2000`. */
    delay?: number;
    /** Called when the copied state turns on or off. */
    onCopiedChange?: (copied: boolean) => void;
  };

const useIconMotion = () => {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1 },
      transition: { duration: 0.15 },
      check: { initial: { pathLength: 1 }, transition: { duration: 0 } },
    };
  }

  return {
    hidden: { opacity: 0, scale: 0.4, filter: "blur(4px)" },
    visible: { opacity: 1, scale: 1, filter: "blur(0px)" },
    transition: { type: "spring", duration: 0.3, bounce: 0 } as const,
    check: {
      initial: { pathLength: 0 },
      transition: {
        type: "spring",
        duration: 0.35,
        bounce: 0,
        delay: 0.05,
      } as const,
    },
  };
};

const writeToClipboard = async (content: CopyButtonProps["content"]) => {
  if (typeof content === "string") {
    await navigator.clipboard.writeText(content);

    return;
  }

  if (typeof ClipboardItem === "undefined" || !navigator.clipboard.write) {
    await navigator.clipboard.writeText(await content());

    return;
  }

  await navigator.clipboard.write([
    new ClipboardItem({
      "text/plain": Promise.resolve()
        .then(content)
        .then(text => new Blob([text], { type: "text/plain" })),
    }),
  ]);
};

const CopiedCheck = ({
  initial,
  transition,
}: Pick<React.ComponentProps<typeof m.path>, "initial" | "transition">) => (
  <svg
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={2}
    viewBox="0 0 24 24"
  >
    <m.path
      animate={{ pathLength: 1 }}
      d={checkPath}
      initial={initial}
      transition={transition}
    />
  </svg>
);

/** The copy icon, swapped for a drawn check while copied. */
const CopyStateIcon = ({
  hasLabel,
  isCopied,
}: {
  hasLabel: boolean;
  isCopied: boolean;
}) => {
  const iconMotion = useIconMotion();

  return (
    <AnimatePresence initial={false} mode="popLayout">
      <m.span
        animate={iconMotion.visible}
        className="flex items-center justify-center"
        data-icon={hasLabel ? "inline-start" : undefined}
        data-slot="copy-button-icon"
        exit={iconMotion.hidden}
        initial={iconMotion.hidden}
        key={isCopied ? "check" : "copy"}
        transition={iconMotion.transition}
      >
        {isCopied ? (
          <CopiedCheck {...iconMotion.check} />
        ) : (
          <CopyIcon aria-hidden="true" weight="duotone" />
        )}
      </m.span>
    </AnimatePresence>
  );
};

/** Morphs letter by letter, keeping the ones "Copy" and "Copied" share. */
const CopyLabel = ({
  children,
  isCopied,
}: {
  children: React.ReactNode;
  isCopied: boolean;
}) => (
  <ActionSwapText animation="morph" value={isCopied ? "copied" : "copy"}>
    {children}
  </ActionSwapText>
);

/** Writes to the clipboard and keeps the copied state on for `delay`. */
const useCopy = ({
  content,
  copied,
  delay,
  onCopiedChange,
}: Pick<CopyButtonProps, "content" | "copied" | "onCopiedChange"> & {
  delay: number;
}) => {
  const t = useTranslations("core.global");
  const [uncontrolledCopied, setUncontrolledCopied] = React.useState(false);
  const [copyCount, setCopyCount] = React.useState(0);
  const [isLoading, setIsLoading] = React.useState(false);
  const isCopied = copied ?? uncontrolledCopied;

  const setCopied = (next: boolean) => {
    setUncontrolledCopied(next);
    onCopiedChange?.(next);
  };

  const resetCopied = React.useEffectEvent(() => {
    setCopied(false);
  });

  React.useEffect(() => {
    if (!isCopied) return;

    const timer = setTimeout(resetCopied, delay);

    return () => {
      clearTimeout(timer);
    };
  }, [isCopied, delay, copyCount]);

  const copyToClipboard = async () => {
    if (isLoading) return;
    setIsLoading(typeof content !== "string");

    try {
      await writeToClipboard(content);
      setCopied(true);
      setCopyCount(count => count + 1);
    } catch {
      toast.error(t("errors.title"), { description: t("copy_failed") });
    } finally {
      setIsLoading(false);
    }
  };

  return { copyToClipboard, isCopied, isLoading };
};

/**
 * A button styled like {@link Button} that copies `content` to the clipboard,
 * swaps its icon for a check and morphs its "Copy" label into "Copied" while
 * tinting itself. `variant` defaults to `"outline"`. Icon sizes show only the
 * icon, labelled "Copy" / "Copied" for screen readers. `animation="icon"` keeps
 * the plain icon swap. A failed copy shows an error toast.
 *
 * @example
 * <CopyButton content={inviteLink} />
 * <CopyButton aria-label="Copy install command" content={command} size="icon-sm" variant="ghost" />
 */
function CopyButton({
  animation = "morph",
  "aria-label": ariaLabel,
  children,
  className,
  content,
  copied,
  delay = 2000,
  onClick,
  onCopiedChange,
  size,
  variant = "outline",
  ...props
}: CopyButtonProps) {
  const t = useTranslations("core.global");
  const { copyToClipboard, isCopied, isLoading } = useCopy({
    content,
    copied,
    delay,
    onCopiedChange,
  });
  const isMorph = animation === "morph";
  const showsMorphLabel = isMorph && !size?.startsWith("icon");
  const hasLabel =
    showsMorphLabel || (children !== undefined && children !== null);
  const stateLabel = isCopied ? t("copied") : t("copy");

  return (
    <MotionFeatures>
      <ButtonPrimitive
        aria-busy={isLoading || undefined}
        aria-label={ariaLabel ?? (hasLabel ? undefined : stateLabel)}
        className={cn(
          buttonVariants({
            variant,
            size: size ?? (hasLabel ? "default" : "icon"),
          }),
          "relative",
          isMorph &&
            "data-copied:border-primary/30 data-copied:bg-primary/10 data-copied:text-primary data-copied:hover:bg-primary/15 data-copied:hover:text-primary",
          className,
        )}
        data-copied={isCopied ? "" : undefined}
        data-slot="copy-button"
        onClick={event => {
          onClick?.(event);
          if (event.defaultPrevented) return;

          void copyToClipboard();
        }}
        type="button"
        {...props}
      >
        <CopyStateIcon hasLabel={hasLabel} isCopied={isCopied} />
        {showsMorphLabel ? (
          <CopyLabel isCopied={isCopied}>{children ?? stateLabel}</CopyLabel>
        ) : (
          children
        )}
      </ButtonPrimitive>
      <span aria-live="polite" className="sr-only" role="status">
        {isCopied ? t("copied") : ""}
      </span>
    </MotionFeatures>
  );
}

export { CopyButton, type CopyButtonProps };
