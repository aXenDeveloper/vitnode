import type React from "react";

import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { getColorPresetValue } from "@vitnode/api/lib/color-presets";
import { parseEmojiIcon } from "@vitnode/api/lib/emoji-icon";
import { lazyDrawer } from "@vitnode/core/components/lazy-drawer";
import { Button } from "@vitnode/core/components/ui/button";
import { EmojiIcon } from "@vitnode/core/components/ui/emoji-icon";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vitnode/core/components/ui/select";
import { useIdlePrepare } from "@vitnode/core/hooks/use-idle-prepare";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { useLocale } from "use-intl";

import type { PrefixLabel } from "@/content/prefix";

import { prefixName } from "@/content/prefix";

const { Drawer: PrefixDrawer, prepare } = lazyDrawer(
  async () => (await import("./topic-prefix-drawer")).TopicPrefixDrawer,
);

const phoneQuery = "(max-width: 39.999rem)";
const subscribe = (changed: () => void) => {
  const media = window.matchMedia(phoneQuery);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};
const isPhone = () => window.matchMedia(phoneQuery).matches;
const desktop = () => false;

export type BadgePrefix = Pick<PrefixLabel, "color" | "icon" | "name">;

/**
 * A prefix in its color: a soft tint with text mixed towards the page's own,
 * which keeps every preset at 5:1 or more in both themes. `href` makes it a
 * link, such as to the forum's topics with this prefix.
 */
export const PrefixBadge = ({
  className,
  href,
  prefix,
}: {
  className?: string;
  href?: string;
  prefix: BadgePrefix;
}) => {
  const locale = useLocale();
  const color = prefix.color ? getColorPresetValue(prefix.color) : "";
  const shared = {
    className: cn(
      "inline-flex min-h-5.5 max-w-full items-center gap-1 rounded-full px-2 py-0.5 align-middle text-xs leading-tight font-medium tracking-normal",
      color
        ? "bg-[color-mix(in_oklab,var(--prefix)_var(--status-tint),transparent)] text-[color-mix(in_oklab,var(--prefix)_65%,var(--foreground))]"
        : "bg-muted text-muted-foreground",
      className,
    ),
    style: color ? ({ "--prefix": color } as React.CSSProperties) : undefined,
  };
  const content = (
    <>
      <EmojiIcon
        className="size-3.5 text-xs"
        value={parseEmojiIcon(prefix.icon)}
      />
      <bdi className="min-w-0 wrap-anywhere whitespace-normal">
        {prefixName(prefix, locale)}
      </bdi>
    </>
  );

  return href ? (
    <HrefLink
      {...shared}
      className={cn(
        shared.className,
        "focus-visible:outline-ring relative underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-2.5",
      )}
      href={href}
    >
      {content}
    </HrefLink>
  ) : (
    <span {...shared}>{content}</span>
  );
};

/** A topic's prefix before its title, on the title's first line. */
export const TopicPrefix = ({
  href,
  prefix,
}: {
  href?: string;
  prefix: BadgePrefix | null | undefined;
}) =>
  prefix ? <PrefixBadge className="me-2" href={href} prefix={prefix} /> : null;

/** Nothing chosen: Base UI keeps `null` for "no value yet". */
const NONE = "none";

/** Pick a prefix by its badge: a menu on larger screens, a bottom drawer on phones. */
export const PrefixSelect = ({
  className,
  descriptionId,
  errorId,
  id,
  label,
  none,
  onBlur,
  onChange,
  options,
  value,
}: {
  className?: string;
  /** Help text under the picker, by its element's id. */
  descriptionId?: string;
  /** The message under it while its value is refused. */
  errorId?: string;
  id?: string;
  label: string;
  /** What no prefix is called here, such as "All prefixes". */
  none: string;
  onBlur?: () => void;
  onChange: (prefix: null | PrefixLabel) => void;
  options: readonly PrefixLabel[];
  value: null | PrefixLabel;
}) => {
  const phone = useSyncExternalStore(subscribe, isPhone, desktop);
  const [open, setOpen] = useState<boolean | null>(null);
  const drawerId = useId();
  useIdlePrepare(prepare);
  const finalFocus = useRef<HTMLButtonElement>(null);
  // One the forum no longer offers stays listed while it is the one chosen.
  const choices =
    value && options.every(option => option.id !== value.id)
      ? [value, ...options]
      : options;
  const current = value ? <PrefixBadge prefix={value} /> : none;
  const shared = {
    "aria-describedby": errorId ?? descriptionId,
    "aria-invalid": !!errorId,
    id,
    onBlur,
  };

  if (!phone) {
    return (
      <Select
        onValueChange={next => {
          onChange(choices.find(option => String(option.id) === next) ?? null);
        }}
        value={value ? String(value.id) : NONE}
      >
        <SelectTrigger
          {...shared}
          aria-label={label}
          className={cn("min-w-44", className)}
        >
          <SelectValue>{() => current}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{none}</SelectItem>
          {choices.map(option => (
            <SelectItem key={option.id} value={String(option.id)}>
              <PrefixBadge prefix={option} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  return (
    <>
      <Button
        {...shared}
        aria-controls={open ? drawerId : undefined}
        aria-expanded={!!open}
        aria-haspopup="dialog"
        className={cn("min-h-11 w-full min-w-0 text-base", className)}
        onClick={() => setOpen(true)}
        onFocus={prepare}
        onPointerDown={prepare}
        ref={finalFocus}
        type="button"
        variant="outline"
      >
        <span className="sr-only">{label}</span>
        <span className="min-w-0 flex-1 truncate text-start">{current}</span>
        <CaretDownIcon aria-hidden className="size-4" />
      </Button>
      {open !== null && (
        <PrefixDrawer
          finalFocus={finalFocus}
          id={drawerId}
          label={label}
          none={none}
          onChange={onChange}
          onOpenChange={setOpen}
          open={open}
          options={choices}
          value={value}
        />
      )}
    </>
  );
};
