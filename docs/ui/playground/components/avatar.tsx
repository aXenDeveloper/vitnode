import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarImage,
} from "@vitnode/core/components/ui/avatar";
import { Label } from "@vitnode/core/components/ui/label";
import { Switch } from "@vitnode/core/components/ui/switch";

import {
  definePlayground,
  PlaygroundSelect,
  PlaygroundText,
  unlessDefault,
} from "../shell";

const IMAGES = {
  broken: "/missing-avatar.png",
  loaded: "/logo_vitnode_icon.svg",
};

type ImageState = "none" | keyof typeof IMAGES;

interface Values extends Record<string, unknown> {
  badge: boolean;
  fallback: string;
  image: ImageState;
  size: "default" | "lg" | "sm";
}

export default definePlayground<Values>({
  initial: {
    badge: false,
    fallback: "VN",
    image: "loaded",
    size: "default",
  },
  presets: [
    { label: "sm", values: { badge: false, image: "loaded", size: "sm" } },
    {
      label: "default",
      values: { badge: false, image: "loaded", size: "default" },
    },
    { label: "lg", values: { badge: false, image: "loaded", size: "lg" } },
    {
      label: "lg with a badge",
      values: { badge: true, image: "loaded", size: "lg" },
    },
    {
      label: "lg without an image",
      values: { badge: false, fallback: "AL", image: "none", size: "lg" },
    },
  ],
  controls: {
    size: { kind: "select" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <div className="w-40">
              <PlaygroundSelect
                id={id}
                onChange={image => set({ image: image as ImageState })}
                options={["loaded", "broken", "none"]}
                value={values.image}
              />
            </div>
            <PlaygroundText
              className="w-24"
              id={`${id}-fallback`}
              onChange={fallback => set({ fallback })}
              placeholder="Initials"
              value={values.fallback}
            />
          </div>
          <Label htmlFor={`${id}-badge`}>
            <Switch
              checked={values.badge}
              id={`${id}-badge`}
              onCheckedChange={badge => set({ badge })}
            />
            AvatarBadge
          </Label>
        </div>
      ),
    },
  },
  render: values => (
    <Avatar size={values.size}>
      {values.image === "none" ? null : (
        <AvatarImage alt="VitNode" src={IMAGES[values.image]} />
      )}
      <AvatarFallback>{values.fallback}</AvatarFallback>
      {values.badge ? <AvatarBadge className="bg-success" /> : null}
    </Avatar>
  ),
  code: values => ({
    name: "Avatar",
    props: { size: unlessDefault(values.size, "default") },
    children: [
      values.image !== "none" && {
        name: "AvatarImage",
        props: { alt: "VitNode", src: IMAGES[values.image] },
      },
      { name: "AvatarFallback", children: [values.fallback] },
      values.badge && {
        name: "AvatarBadge",
        props: { className: "bg-success" },
      },
    ],
  }),
});
