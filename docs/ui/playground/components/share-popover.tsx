import { ShareNetworkIcon } from "@phosphor-icons/react/ssr";
import { SharePopover } from "@vitnode/core/components/share-popover";
import { Button } from "@vitnode/core/components/ui/button";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  align: "center" | "end" | "start";
  description: string;
  heading: string;
  side: "bottom" | "left" | "right" | "top";
  title: string;
  url: string;
}

export default definePlayground<Values>({
  initial: {
    align: "start",
    description: "Share Popover docs",
    heading: "",
    side: "bottom",
    title: "Share Popover - VitNode",
    url: "/docs/ui/share-popover",
  },
  controls: {
    url: { kind: "text" },
    title: { kind: "text" },
    heading: { kind: "text", placeholder: "Share" },
    description: { kind: "text" },
    side: { kind: "select" },
    align: { kind: "select" },
  },
  render: values => (
    <SharePopover
      align={values.align}
      description={values.description || undefined}
      heading={values.heading || undefined}
      side={values.side}
      title={values.title}
      url={values.url || "/docs/ui/share-popover"}
    >
      <Button variant="outline">
        <ShareNetworkIcon aria-hidden weight="duotone" />
        Share
      </Button>
    </SharePopover>
  ),
  code: values => ({
    name: "SharePopover",
    props: {
      align: unlessDefault(values.align, "start"),
      description: values.description || undefined,
      heading: values.heading || undefined,
      side: unlessDefault(values.side, "bottom"),
      title: values.title || undefined,
      url: values.url || "/docs/ui/share-popover",
    },
    children: [
      {
        name: "Button",
        props: { variant: "outline" },
        children: [
          {
            name: "ShareNetworkIcon",
            props: { "aria-hidden": true, weight: "duotone" },
          },
          "Share",
        ],
      },
    ],
  }),
});
