import {
  MagnifyingGlassIcon,
  PuzzlePieceIcon,
} from "@phosphor-icons/react/ssr";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@vitnode/core/components/ui/avatar";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { cn } from "cn";

import type { JsxNode } from "../jsx-code";

import { definePlayground, PlaygroundSelect } from "../shell";

const LOGO = "/logo_vitnode_icon.svg";

interface Values extends Record<string, unknown> {
  className: "border" | "none";
  /** Shrinks the padding in the presets strip. */
  compact: boolean;
  EmptyContent: boolean;
  EmptyDescription: string;
  EmptyTitle: string;
  media: "default" | "icon";
}

const mediaCode = (media: Values["media"]): JsxNode =>
  media === "icon"
    ? {
        name: "EmptyMedia",
        props: { variant: "icon" },
        children: [
          {
            name: "PuzzlePieceIcon",
            props: { "aria-hidden": true, weight: "duotone" },
          },
        ],
      }
    : {
        name: "EmptyMedia",
        children: [
          {
            name: "Avatar",
            props: { size: "lg" },
            children: [
              { name: "AvatarImage", props: { alt: "", src: LOGO } },
              { name: "AvatarFallback", children: ["VN"] },
            ],
          },
        ],
      };

export default definePlayground<Values>({
  initial: {
    className: "border",
    compact: false,
    EmptyContent: true,
    EmptyDescription:
      "Install a plugin to add a blog, a forum or another feature to your site.",
    EmptyTitle: "No plugins yet",
    media: "icon",
  },
  stageClassName: "*:max-w-110",
  presetValues: { compact: true, EmptyContent: false, EmptyDescription: "" },
  presets: [
    { label: "icon", values: { EmptyTitle: "No plugins yet", media: "icon" } },
    {
      label: "default",
      values: { EmptyTitle: "No plugins yet", media: "default" },
    },
  ],
  controls: {
    "EmptyMedia variant": {
      kind: "custom",
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={media => set({ media: media as Values["media"] })}
          options={["icon", "default"]}
          value={values.media}
        />
      ),
    },
    EmptyTitle: { kind: "text" },
    EmptyDescription: { kind: "text" },
    EmptyContent: { kind: "boolean" },
    className: { kind: "select", options: ["none", "border"] },
  },
  render: values => (
    <Empty
      className={cn(
        values.className === "border" && "border",
        values.compact && "min-h-29 w-32 p-4",
      )}
    >
      <EmptyHeader>
        {values.media === "icon" ? (
          <EmptyMedia variant="icon">
            <PuzzlePieceIcon aria-hidden weight="duotone" />
          </EmptyMedia>
        ) : (
          <EmptyMedia>
            <Avatar size="lg">
              <AvatarImage alt="" src={LOGO} />
              <AvatarFallback>VN</AvatarFallback>
            </Avatar>
          </EmptyMedia>
        )}
        <EmptyTitle>{values.EmptyTitle || "No plugins yet"}</EmptyTitle>
        {values.EmptyDescription ? (
          <EmptyDescription>{values.EmptyDescription}</EmptyDescription>
        ) : null}
      </EmptyHeader>
      {values.EmptyContent ? (
        <EmptyContent>
          <a
            className={buttonVariants({ size: "sm", variant: "secondary" })}
            href="/plugins"
          >
            <MagnifyingGlassIcon aria-hidden weight="duotone" />
            Browse plugins
          </a>
        </EmptyContent>
      ) : null}
    </Empty>
  ),
  code: values => ({
    name: "Empty",
    props: { className: values.className === "border" ? "border" : undefined },
    children: [
      {
        name: "EmptyHeader",
        children: [
          mediaCode(values.media),
          {
            name: "EmptyTitle",
            children: [values.EmptyTitle || "No plugins yet"],
          },
          values.EmptyDescription
            ? { name: "EmptyDescription", children: [values.EmptyDescription] }
            : null,
        ],
      },
      values.EmptyContent && {
        name: "EmptyContent",
        children: [
          {
            name: "a",
            props: {
              className: {
                expression:
                  "buttonVariants({ size: 'sm', variant: 'secondary' })",
              },
              href: "/plugins",
            },
            children: [
              {
                name: "MagnifyingGlassIcon",
                props: { "aria-hidden": true, weight: "duotone" },
              },
              "Browse plugins",
            ],
          },
        ],
      },
    ],
  }),
});
