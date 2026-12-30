import { ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@vitnode/core/components/ui/avatar";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@vitnode/core/components/ui/item";
import { Label } from "@vitnode/core/components/ui/label";
import { Switch } from "@vitnode/core/components/ui/switch";

import type { JsxNode } from "../jsx-code";

import {
  definePlayground,
  PlaygroundSelect,
  PlaygroundText,
  unlessDefault,
} from "../shell";

const MEDIA = ["none", "icon", "tile", "image", "avatar"] as const;

const LOGO = "/logo_vitnode_icon.svg";

interface Values extends Record<string, unknown> {
  action: boolean;
  /** Narrows the row in the presets strip. */
  compact: boolean;
  description: string;
  media: (typeof MEDIA)[number];
  size: "default" | "sm" | "xs";
  title: string;
  variant: "default" | "muted" | "outline";
}

const renderMedia = (media: Values["media"]) => {
  switch (media) {
    case "avatar":
      return (
        <ItemMedia>
          <Avatar>
            <AvatarImage alt="" src={LOGO} />
            <AvatarFallback>VN</AvatarFallback>
          </Avatar>
        </ItemMedia>
      );
    case "icon":
    case "tile":
      return (
        <ItemMedia variant={media}>
          <ShieldCheckIcon aria-hidden weight="duotone" />
        </ItemMedia>
      );
    case "image":
      return (
        <ItemMedia className="bg-muted p-1" variant="image">
          <img alt="" height={40} src={LOGO} width={40} />
        </ItemMedia>
      );
    case "none":
      return null;
  }
};

const mediaCode = (media: Values["media"]): JsxNode | null => {
  switch (media) {
    case "avatar":
      return {
        name: "ItemMedia",
        children: [
          {
            name: "Avatar",
            children: [
              { name: "AvatarImage", props: { alt: "", src: LOGO } },
              { name: "AvatarFallback", children: ["VN"] },
            ],
          },
        ],
      };
    case "icon":
    case "tile":
      return {
        name: "ItemMedia",
        props: { variant: media },
        children: [
          {
            name: "ShieldCheckIcon",
            props: { "aria-hidden": true, weight: "duotone" },
          },
        ],
      };
    case "image":
      return {
        name: "ItemMedia",
        props: { variant: "image" },
        children: [{ name: "img", props: { alt: "", src: LOGO } }],
      };
    case "none":
      return null;
  }
};

const preset = (variant: Values["variant"], title: string) => ({
  label: variant,
  values: { media: "icon", title, variant } satisfies Partial<Values>,
});

export default definePlayground<Values>({
  initial: {
    action: true,
    compact: false,
    description: "Add a second lock to your account.",
    media: "icon",
    size: "default",
    title: "Two-factor authentication",
    variant: "outline",
  },
  presetValues: { action: false, compact: true, description: "" },
  presets: [
    preset("default", "Sign-in alerts"),
    preset("outline", "Two-factor sign-in"),
    preset("muted", "Passkeys"),
  ],
  controls: {
    variant: { kind: "select" },
    size: { kind: "select" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          <PlaygroundText
            id={id}
            onChange={title => set({ title })}
            placeholder="ItemTitle"
            value={values.title}
          />
          <PlaygroundText
            id={`${id}-description`}
            onChange={description => set({ description })}
            placeholder="ItemDescription"
            value={values.description}
          />
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-40">
              <PlaygroundSelect
                aria-label="Media"
                id={`${id}-media`}
                onChange={media => set({ media: media as Values["media"] })}
                options={MEDIA}
                value={values.media}
              />
            </div>
            <Label htmlFor={`${id}-action`}>
              <Switch
                checked={values.action}
                id={`${id}-action`}
                onCheckedChange={action => set({ action })}
              />
              ItemActions
            </Label>
          </div>
        </div>
      ),
    },
  },
  render: values => (
    <Item
      className={values.compact ? "w-56" : "w-md"}
      size={values.size}
      variant={values.variant}
    >
      {renderMedia(values.media)}
      <ItemContent>
        <ItemTitle>{values.title || "Item"}</ItemTitle>
        {values.description ? (
          <ItemDescription>{values.description}</ItemDescription>
        ) : null}
      </ItemContent>
      {values.action ? (
        <ItemActions>
          <Button size="sm" variant="outline">
            Enable
          </Button>
        </ItemActions>
      ) : null}
    </Item>
  ),
  code: values => ({
    name: "Item",
    props: {
      variant: unlessDefault(values.variant, "default"),
      size: unlessDefault(values.size, "default"),
    },
    children: [
      mediaCode(values.media),
      {
        name: "ItemContent",
        children: [
          { name: "ItemTitle", children: [values.title || "Item"] },
          values.description
            ? { name: "ItemDescription", children: [values.description] }
            : null,
        ],
      },
      values.action && {
        name: "ItemActions",
        children: [
          {
            name: "Button",
            props: { size: "sm", variant: "outline" },
            children: ["Enable"],
          },
        ],
      },
    ],
  }),
});
