import { BookmarkIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Kbd, KbdGroup } from "@vitnode/core/components/ui/kbd";
import { Switch } from "@vitnode/core/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vitnode/core/components/ui/tooltip";

import type { JsxNode } from "../jsx-code";

import { definePlayground, PlaygroundText, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  align: "center" | "end" | "start";
  alignOffset: number;
  children: string;
  shortcut: boolean;
  side: "bottom" | "inline-end" | "inline-start" | "left" | "right" | "top";
  sideOffset: number;
  variant: "card" | "default";
}

const SHORTCUT = ["⌘", "D"];

export default definePlayground<Values>({
  initial: {
    align: "center",
    alignOffset: 0,
    children: "Bookmark thread",
    shortcut: false,
    side: "top",
    sideOffset: 8,
    variant: "default",
  },
  controls: {
    side: { kind: "select" },
    align: { kind: "select" },
    sideOffset: { kind: "number", min: 0, max: 32 },
    alignOffset: { kind: "number", min: -32, max: 32 },
    variant: { kind: "select" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-3">
          <PlaygroundText
            id={id}
            onChange={children => set({ children })}
            value={values.children}
          />
          <div className="flex items-center gap-2">
            <Switch
              checked={values.shortcut}
              id={`${id}-shortcut`}
              onCheckedChange={shortcut => set({ shortcut })}
            />
            <label className="text-sm" htmlFor={`${id}-shortcut`}>
              Show a shortcut
            </label>
          </div>
        </div>
      ),
    },
  },
  render: values => (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button aria-label="Bookmark thread" size="icon" variant="outline" />
        }
      >
        <BookmarkIcon aria-hidden weight="duotone" />
      </TooltipTrigger>
      <TooltipContent
        align={values.align}
        alignOffset={values.alignOffset}
        side={values.side}
        sideOffset={values.sideOffset}
        variant={values.variant}
      >
        {values.children || "Bookmark thread"}
        {values.shortcut ? (
          <KbdGroup>
            {SHORTCUT.map(key => (
              <Kbd key={key}>{key}</Kbd>
            ))}
          </KbdGroup>
        ) : null}
      </TooltipContent>
    </Tooltip>
  ),
  code: values => {
    const shortcut: JsxNode = {
      name: "KbdGroup",
      children: SHORTCUT.map(key => ({ name: "Kbd", children: [key] })),
    };

    return {
      name: "Tooltip",
      children: [
        {
          name: "TooltipTrigger",
          props: {
            render: {
              expression:
                '<Button aria-label="Bookmark thread" size="icon" variant="outline" />',
            },
          },
          children: [
            {
              name: "BookmarkIcon",
              props: { "aria-hidden": true, weight: "duotone" },
            },
          ],
        },
        {
          name: "TooltipContent",
          props: {
            side: unlessDefault(values.side, "top"),
            align: unlessDefault(values.align, "center"),
            sideOffset: unlessDefault(values.sideOffset, 8),
            alignOffset: unlessDefault(values.alignOffset, 0),
            variant: unlessDefault(values.variant, "default"),
          },
          children: [
            values.children || "Bookmark thread",
            values.shortcut && shortcut,
          ],
        },
      ],
    };
  },
});
