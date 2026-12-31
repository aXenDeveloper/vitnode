import { ShareNetworkIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { CopyButton } from "@vitnode/core/components/ui/copy-button";
import { Input } from "@vitnode/core/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@vitnode/core/components/ui/popover";

import { definePlayground, unlessDefault } from "../shell";
import { textFields } from "../text-fields";

interface Values extends Record<string, unknown> {
  align: "center" | "end" | "start";
  alignOffset: number;
  description: string;
  side: "bottom" | "inline-end" | "inline-start" | "left" | "right" | "top";
  sideOffset: number;
  title: string;
}

const inviteLink = "https://community.example.com/invite/7Hq2x";

export default definePlayground<Values>({
  initial: {
    align: "center",
    alignOffset: 0,
    description: "The link works for 7 days and up to 10 sign-ups.",
    side: "bottom",
    sideOffset: 4,
    title: "Invite friends",
  },
  controls: {
    side: { kind: "select" },
    align: { kind: "select" },
    sideOffset: { kind: "number", min: 0, max: 32 },
    alignOffset: { kind: "number", min: -32, max: 32 },
    children: textFields<Values>([
      { key: "title", label: "Title" },
      { key: "description", label: "Description" },
    ]),
  },
  render: values => (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        <ShareNetworkIcon aria-hidden weight="duotone" />
        Invite
      </PopoverTrigger>
      <PopoverContent
        align={values.align}
        alignOffset={values.alignOffset}
        side={values.side}
        sideOffset={values.sideOffset}
      >
        <PopoverHeader>
          <PopoverTitle>{values.title || "Invite friends"}</PopoverTitle>
          {values.description ? (
            <PopoverDescription>{values.description}</PopoverDescription>
          ) : null}
        </PopoverHeader>
        <div className="flex items-center gap-2">
          <Input aria-label="Invite link" readOnly value={inviteLink} />
          <CopyButton
            aria-label="Copy invite link"
            content={inviteLink}
            size="icon"
          />
        </div>
      </PopoverContent>
    </Popover>
  ),
  code: values => ({
    name: "Popover",
    children: [
      {
        name: "PopoverTrigger",
        props: { render: { expression: '<Button variant="outline" />' } },
        children: [
          {
            name: "ShareNetworkIcon",
            props: { "aria-hidden": true, weight: "duotone" },
          },
          "Invite",
        ],
      },
      {
        name: "PopoverContent",
        props: {
          side: unlessDefault(values.side, "bottom"),
          align: unlessDefault(values.align, "center"),
          sideOffset: unlessDefault(values.sideOffset, 4),
          alignOffset: unlessDefault(values.alignOffset, 0),
        },
        children: [
          {
            name: "PopoverHeader",
            children: [
              {
                name: "PopoverTitle",
                children: [values.title || "Invite friends"],
              },
              values.description
                ? { name: "PopoverDescription", children: [values.description] }
                : null,
            ],
          },
          {
            name: "div",
            props: { className: "flex items-center gap-2" },
            children: [
              {
                name: "Input",
                props: {
                  "aria-label": "Invite link",
                  readOnly: true,
                  value: { expression: "inviteLink" },
                },
              },
              {
                name: "CopyButton",
                props: {
                  "aria-label": "Copy invite link",
                  content: { expression: "inviteLink" },
                  size: "icon",
                },
              },
            ],
          },
        ],
      },
    ],
  }),
});
