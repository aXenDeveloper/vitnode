import { ArrowsOutLineHorizontalIcon } from "@phosphor-icons/react/ssr";
import {
  Comparison,
  ComparisonHandle,
  ComparisonItem,
  ComparisonLabel,
} from "@vitnode/core/components/ui/comparison";
import { Label } from "@vitnode/core/components/ui/label";
import { Switch } from "@vitnode/core/components/ui/switch";
import React from "react";

import adminDashboardDark from "@/docs/assets/admin-dashboard-dark-800.webp";
import adminDashboardLight from "@/docs/assets/admin-dashboard-light-800.webp";

import type { JsxNode } from "../jsx-code";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  customHandle: boolean;
  defaultPosition: number;
  disabled: boolean;
  hint: boolean;
  labels: boolean;
  mode: "drag" | "hover";
}

const PARTS = [
  ["labels", "ComparisonLabel"],
  ["customHandle", "Custom ComparisonHandle"],
] as const;

const Screenshot = ({ src }: { src: string }) => (
  <img
    alt=""
    decoding="async"
    draggable={false}
    height={433}
    loading="lazy"
    src={src}
    width={800}
  />
);

const Stage = (values: Values) => {
  const [position, setPosition] = React.useState(values.defaultPosition);

  return (
    <figure className="flex w-full flex-col gap-2">
      <Comparison
        aria-label="Light and dark theme"
        className="aspect-video rounded-lg border"
        defaultPosition={values.defaultPosition}
        disabled={values.disabled}
        hint={values.hint}
        mode={values.mode}
        onPositionChange={setPosition}
      >
        <ComparisonItem position="left">
          <Screenshot src={adminDashboardLight} />
        </ComparisonItem>
        <ComparisonItem position="right">
          <Screenshot src={adminDashboardDark} />
        </ComparisonItem>
        {values.labels ? (
          <>
            <ComparisonLabel position="left">Light</ComparisonLabel>
            <ComparisonLabel position="right">Dark</ComparisonLabel>
          </>
        ) : null}
        {values.customHandle ? (
          <ComparisonHandle>
            <div className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-full shadow-md">
              <ArrowsOutLineHorizontalIcon
                aria-hidden
                className="size-4"
                weight="duotone"
              />
            </div>
          </ComparisonHandle>
        ) : (
          <ComparisonHandle />
        )}
      </Comparison>
      <figcaption className="text-muted-foreground text-center text-sm leading-relaxed">
        <span className="text-foreground font-medium tabular-nums">
          {Math.round(position)}%
        </span>{" "}
        light
      </figcaption>
    </figure>
  );
};

const handleCode = (customHandle: boolean): JsxNode =>
  customHandle
    ? {
        name: "ComparisonHandle",
        children: [
          {
            name: "div",
            props: {
              className:
                "bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-full",
            },
            children: [
              {
                name: "ArrowsOutLineHorizontalIcon",
                props: { className: "size-4" },
              },
            ],
          },
        ],
      }
    : { name: "ComparisonHandle" };

export default definePlayground<Values>({
  initial: {
    customHandle: false,
    defaultPosition: 50,
    disabled: false,
    hint: true,
    labels: true,
    mode: "drag",
  },
  controls: {
    mode: { kind: "select" },
    defaultPosition: { kind: "number", max: 100, min: 0, step: 10 },
    hint: { kind: "boolean", disabled: values => values.mode === "hover" },
    disabled: { kind: "boolean" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          {PARTS.map(([key, label]) => (
            <div className="flex items-center gap-2" key={key}>
              <Switch
                checked={values[key]}
                id={`${id}-${key}`}
                onCheckedChange={checked => set({ [key]: checked })}
              />
              <Label className="font-mono" htmlFor={`${id}-${key}`}>
                {label}
              </Label>
            </div>
          ))}
        </div>
      ),
    },
  },
  // A remount replays the hint and applies the new starting position.
  render: values => <Stage key={JSON.stringify(values)} {...values} />,
  code: values => ({
    name: "Comparison",
    props: {
      "aria-label": "Light and dark theme",
      className: "aspect-video rounded-lg border",
      mode: unlessDefault(values.mode, "drag"),
      defaultPosition: unlessDefault(values.defaultPosition, 50),
      hint:
        values.mode === "drag" && !values.hint
          ? { expression: "false" }
          : undefined,
      disabled: values.disabled,
    },
    children: [
      {
        name: "ComparisonItem",
        props: { position: "left" },
        children: [
          {
            name: "img",
            props: {
              alt: "",
              draggable: { expression: "false" },
              src: { expression: "light" },
            },
          },
        ],
      },
      {
        name: "ComparisonItem",
        props: { position: "right" },
        children: [
          {
            name: "img",
            props: {
              alt: "",
              draggable: { expression: "false" },
              src: { expression: "dark" },
            },
          },
        ],
      },
      values.labels && {
        name: "ComparisonLabel",
        props: { position: "left" },
        children: ["Light"],
      },
      values.labels && {
        name: "ComparisonLabel",
        props: { position: "right" },
        children: ["Dark"],
      },
      handleCode(values.customHandle),
    ],
  }),
});
