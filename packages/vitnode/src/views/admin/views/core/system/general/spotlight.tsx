import { cn } from "cn";
import React from "react";

import type { GeneralFormValues } from "./general-model";

type FieldKey = keyof GeneralFormValues;

/** A part of the General previews that a setting changes. */
export type PreviewPart =
  | "app"
  | "headerDark"
  | "headerLight"
  | "social"
  | "tab";

/** Which preview parts each setting changes, so Spotlight can light them. */
export const PREVIEW_PARTS: Record<FieldKey, readonly PreviewPart[]> = {
  appIcon: ["app"],
  backgroundColor: ["app"],
  description: ["social"],
  favicon: ["tab"],
  homeTitle: ["tab", "social"],
  logo: ["headerLight", "headerDark"],
  logoDark: ["headerDark"],
  shortName: ["tab", "app"],
  siteName: ["tab", "social"],
  socialImage: ["social"],
  themeColor: ["app"],
  twitterSite: ["social"],
};

const SpotlightContext = React.createContext<{
  active: FieldKey | null;
  setFocused: React.Dispatch<React.SetStateAction<FieldKey | null>>;
  setHovered: React.Dispatch<React.SetStateAction<FieldKey | null>>;
}>({ active: null, setFocused: () => {}, setHovered: () => {} });

/** Tracks the setting being hovered, else the one being edited. */
export const SpotlightProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const [focused, setFocused] = React.useState<FieldKey | null>(null);
  const [hovered, setHovered] = React.useState<FieldKey | null>(null);
  const value = React.useMemo(
    () => ({ active: hovered ?? focused, setFocused, setHovered }),
    [focused, hovered],
  );

  return <SpotlightContext value={value}>{children}</SpotlightContext>;
};

/** The setting Spotlight shows: hovered, else focused, else none. */
export const useSpotlightField = () => React.use(SpotlightContext).active;

/**
 * Wraps one setting: hovering it or moving focus into it lights the preview
 * parts it changes. Tinted while active, so the field and its preview read as
 * one pair.
 */
export const SpotlightField = ({
  children,
  field,
}: {
  children: React.ReactNode;
  field: FieldKey;
}) => {
  const { active, setFocused, setHovered } = React.use(SpotlightContext);

  return (
    <div
      className={cn(
        "-mx-3 flex flex-col rounded-lg px-3 py-2 transition-colors duration-200 ease-out motion-reduce:transition-none",
        active === field ? "bg-primary/5" : undefined,
      )}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(current => (current === field ? null : current));
        }
      }}
      onFocus={() => {
        setFocused(field);
      }}
      onPointerEnter={() => {
        setHovered(field);
      }}
      onPointerLeave={() => {
        setHovered(current => (current === field ? null : current));
      }}
    >
      {children}
    </div>
  );
};

/**
 * One preview part under Spotlight: ringed and tagged with the setting's name
 * while that setting is active, dimmed while another setting of the same
 * section is, plain otherwise. The tag is decorative; the field itself is the
 * accessible name.
 */
export const Spot = ({
  children,
  label,
  state,
}: {
  children: React.ReactNode;
  label: null | string;
  state: "idle" | "off" | "on";
}) => (
  <div className="relative">
    <div
      className={cn(
        "-m-2 rounded-xl p-2 transition-[opacity,filter,box-shadow,background-color] duration-300 ease-out motion-reduce:transition-none",
        state === "on" && "bg-primary/5 ring-primary/60 ring-2",
        state === "off" && "opacity-30 saturate-0",
      )}
    >
      {children}
    </div>
    <span
      aria-hidden="true"
      className={cn(
        "bg-primary text-primary-foreground pointer-events-none absolute end-0 -top-5 max-w-full truncate rounded-full px-2 py-0.5 text-xs font-medium shadow-sm transition-[opacity,translate] duration-200 ease-out motion-reduce:transition-none",
        state === "on" && label
          ? "translate-y-0 opacity-100"
          : "translate-y-1 opacity-0",
      )}
    >
      {label}
    </span>
  </div>
);
