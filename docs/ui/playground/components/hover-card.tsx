import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@vitnode/core/components/ui/avatar";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@vitnode/core/components/ui/hover-card";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  align: "center" | "end" | "start";
  alignOffset: number;
  closeDelay: number;
  delay: number;
  side: "bottom" | "inline-end" | "inline-start" | "left" | "right" | "top";
  sideOffset: number;
}

const HREF = "https://github.com/aXenDeveloper";
const linkClassName =
  "text-primary font-medium underline-offset-4 hover:underline";
const bio =
  "Creator of VitNode, an open source framework for building apps with plugins.";

export default definePlayground<Values>({
  initial: {
    align: "start",
    alignOffset: 0,
    closeDelay: 300,
    delay: 600,
    side: "bottom",
    sideOffset: 8,
  },
  controls: {
    side: { kind: "select" },
    align: { kind: "select" },
    sideOffset: { kind: "number", min: 0, max: 48, step: 2 },
    alignOffset: { kind: "number", min: -48, max: 48, step: 2 },
    delay: { kind: "number", min: 0, max: 2000, step: 100 },
    closeDelay: { kind: "number", min: 0, max: 2000, step: 100 },
  },
  render: values => (
    <HoverCard>
      <HoverCardTrigger
        className={linkClassName}
        closeDelay={values.closeDelay}
        delay={values.delay}
        href={HREF}
      >
        @axendev
      </HoverCardTrigger>
      <HoverCardContent
        align={values.align}
        alignOffset={values.alignOffset}
        className="flex w-72 flex-col gap-3"
        side={values.side}
        sideOffset={values.sideOffset}
      >
        <div className="flex items-center gap-3">
          <Avatar size="lg">
            <AvatarImage alt="" src="https://github.com/aXenDeveloper.png" />
            <AvatarFallback>AX</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="font-semibold">aXenDev</p>
            <p className="text-muted-foreground">VitNode maintainer</p>
          </div>
        </div>
        <p className="leading-relaxed text-pretty">{bio}</p>
        <a className={linkClassName} href={HREF}>
          View GitHub profile
        </a>
      </HoverCardContent>
    </HoverCard>
  ),
  code: values => ({
    name: "HoverCard",
    children: [
      {
        name: "HoverCardTrigger",
        props: {
          className: linkClassName,
          href: HREF,
          delay: unlessDefault(values.delay, 600),
          closeDelay: unlessDefault(values.closeDelay, 300),
        },
        children: ["@axendev"],
      },
      {
        name: "HoverCardContent",
        props: {
          className: "flex w-72 flex-col gap-3",
          side: unlessDefault(values.side, "bottom"),
          align: unlessDefault(values.align, "start"),
          sideOffset: unlessDefault(values.sideOffset, 8),
          alignOffset: unlessDefault(values.alignOffset, 0),
        },
        children: [
          {
            name: "div",
            props: { className: "flex items-center gap-3" },
            children: [
              {
                name: "Avatar",
                props: { size: "lg" },
                children: [
                  {
                    name: "AvatarImage",
                    props: {
                      alt: "",
                      src: "https://github.com/aXenDeveloper.png",
                    },
                  },
                  { name: "AvatarFallback", children: ["AX"] },
                ],
              },
              {
                name: "div",
                props: { className: "min-w-0" },
                children: [
                  {
                    name: "p",
                    props: { className: "font-semibold" },
                    children: ["aXenDev"],
                  },
                  {
                    name: "p",
                    props: { className: "text-muted-foreground" },
                    children: ["VitNode maintainer"],
                  },
                ],
              },
            ],
          },
          {
            name: "p",
            props: { className: "leading-relaxed text-pretty" },
            children: [bio],
          },
          {
            name: "a",
            props: { className: linkClassName, href: HREF },
            children: ["View GitHub profile"],
          },
        ],
      },
    ],
  }),
});
