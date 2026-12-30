import { CopyIcon } from "@phosphor-icons/react/ssr";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@vitnode/core/components/ui/avatar";
import { Bubble, BubbleContent } from "@vitnode/core/components/ui/bubble";
import { Button } from "@vitnode/core/components/ui/button";
import { Label } from "@vitnode/core/components/ui/label";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
} from "@vitnode/core/components/ui/message";
import { Switch } from "@vitnode/core/components/ui/switch";
import { cn } from "cn";

import type { JsxNode } from "../jsx-code";

import { definePlayground, PlaygroundText, unlessDefault } from "../shell";

const LOGO = "/logo_vitnode_icon.svg";

const PARTS = [
  ["avatar", "MessageAvatar"],
  ["header", "MessageHeader"],
  ["footer", "MessageFooter"],
] as const;

interface Values extends Record<string, unknown> {
  align: "end" | "start";
  avatar: boolean;
  /** Narrows the message in the presets strip. */
  compact: boolean;
  footer: boolean;
  header: boolean;
  text: string;
}

/** Replies from others are muted; your own messages use the default bubble. */
const bubbleVariant = (align: Values["align"]) =>
  align === "end" ? undefined : "muted";

export default definePlayground<Values>({
  initial: {
    align: "start",
    avatar: true,
    compact: false,
    footer: false,
    header: false,
    text: "How can I help you today?",
  },
  presetValues: { compact: true, footer: false, header: false },
  presets: [
    {
      label: "start",
      values: { align: "start", avatar: true, text: "How can I help?" },
    },
    {
      label: "end",
      values: { align: "end", avatar: false, text: "Did the build pass?" },
    },
  ],
  controls: {
    align: { kind: "select" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-3">
          <PlaygroundText
            id={id}
            onChange={text => set({ text })}
            value={values.text}
          />
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {PARTS.map(([key, label]) => (
              <Label htmlFor={`${id}-${key}`} key={key}>
                <Switch
                  checked={values[key]}
                  id={`${id}-${key}`}
                  onCheckedChange={checked => set({ [key]: checked })}
                />
                {label}
              </Label>
            ))}
          </div>
        </div>
      ),
    },
  },
  render: values => (
    <Message
      align={values.align}
      className={cn(values.compact ? "w-60" : "w-md")}
    >
      {values.avatar ? (
        <MessageAvatar>
          <Avatar>
            <AvatarImage alt="VitNode assistant" src={LOGO} />
            <AvatarFallback>VN</AvatarFallback>
          </Avatar>
        </MessageAvatar>
      ) : null}
      <MessageContent>
        {values.header ? (
          <MessageHeader className="gap-1.5">
            <span className="text-foreground">VitNode assistant</span>
            <time dateTime="2026-10-02T09:41">9:41 AM</time>
          </MessageHeader>
        ) : null}
        <Bubble variant={bubbleVariant(values.align)}>
          <BubbleContent>{values.text || "Message"}</BubbleContent>
        </Bubble>
        {values.footer ? (
          <MessageFooter>
            <Button aria-label="Copy message" size="icon-xs" variant="ghost">
              <CopyIcon aria-hidden weight="duotone" />
            </Button>
          </MessageFooter>
        ) : null}
      </MessageContent>
    </Message>
  ),
  code: values => {
    const avatar: JsxNode = {
      name: "MessageAvatar",
      children: [
        {
          name: "Avatar",
          children: [
            {
              name: "AvatarImage",
              props: { alt: "VitNode assistant", src: LOGO },
            },
            { name: "AvatarFallback", children: ["VN"] },
          ],
        },
      ],
    };

    return {
      name: "Message",
      props: { align: unlessDefault(values.align, "start") },
      children: [
        values.avatar && avatar,
        {
          name: "MessageContent",
          children: [
            values.header && {
              name: "MessageHeader",
              props: { className: "gap-1.5" },
              children: [
                {
                  name: "span",
                  props: { className: "text-foreground" },
                  children: ["VitNode assistant"],
                },
                {
                  name: "time",
                  props: { dateTime: "2026-10-02T09:41" },
                  children: ["9:41 AM"],
                },
              ],
            },
            {
              name: "Bubble",
              props: { variant: bubbleVariant(values.align) },
              children: [
                { name: "BubbleContent", children: [values.text || "Message"] },
              ],
            },
            values.footer && {
              name: "MessageFooter",
              children: [
                {
                  name: "Button",
                  props: {
                    "aria-label": "Copy message",
                    size: "icon-xs",
                    variant: "ghost",
                  },
                  children: [
                    {
                      name: "CopyIcon",
                      props: { "aria-hidden": true, weight: "duotone" },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
  },
});
