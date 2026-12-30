import { FlagIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@vitnode/core/components/ui/drawer";
import { toast } from "sonner";

import { definePlayground, unlessDefault } from "../shell";
import { textFields } from "../text-fields";

interface Values extends Record<string, unknown> {
  description: string;
  direction: "bottom" | "left" | "right" | "top";
  "DrawerContent.handle": boolean;
  title: string;
}

const reasons = ["Spam", "Harassment", "Off-topic", "Something else"];

export default definePlayground<Values>({
  initial: {
    description: "Moderators see your report. The author doesn’t.",
    direction: "bottom",
    "DrawerContent.handle": true,
    title: "What’s wrong with this post?",
  },
  controls: {
    direction: { kind: "select" },
    children: textFields<Values>([
      { key: "title", label: "Title" },
      { key: "description", label: "Description" },
    ]),
    "DrawerContent.handle": {
      kind: "boolean",
      disabled: values => values.direction !== "bottom",
    },
  },
  render: values => (
    <Drawer direction={values.direction}>
      <DrawerTrigger asChild>
        <Button variant="outline">
          <FlagIcon aria-hidden weight="duotone" />
          Report post
        </Button>
      </DrawerTrigger>
      <DrawerContent handle={values["DrawerContent.handle"]}>
        <div className="mx-auto flex w-full max-w-sm flex-col">
          <DrawerHeader>
            <DrawerTitle>
              {values.title || "What’s wrong with this post?"}
            </DrawerTitle>
            {values.description ? (
              <DrawerDescription>{values.description}</DrawerDescription>
            ) : null}
          </DrawerHeader>
          <div className="flex flex-col gap-2 px-4">
            {reasons.map(reason => (
              <DrawerClose asChild key={reason}>
                <Button
                  className="justify-start"
                  onClick={() =>
                    toast.success("Report sent", {
                      description: `Reason: ${reason}`,
                    })
                  }
                  variant="secondary"
                >
                  {reason}
                </Button>
              </DrawerClose>
            ))}
          </div>
          <DrawerFooter>
            <DrawerClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DrawerClose>
          </DrawerFooter>
        </div>
      </DrawerContent>
    </Drawer>
  ),
  code: values => ({
    name: "Drawer",
    props: { direction: unlessDefault(values.direction, "bottom") },
    children: [
      {
        name: "DrawerTrigger",
        props: { asChild: true },
        children: [
          {
            name: "Button",
            props: { variant: "outline" },
            children: [
              {
                name: "FlagIcon",
                props: { "aria-hidden": true, weight: "duotone" },
              },
              "Report post",
            ],
          },
        ],
      },
      {
        name: "DrawerContent",
        props: {
          handle:
            values.direction === "bottom" && !values["DrawerContent.handle"]
              ? { expression: "false" }
              : undefined,
        },
        children: [
          {
            name: "div",
            props: { className: "mx-auto flex w-full max-w-sm flex-col" },
            children: [
              {
                name: "DrawerHeader",
                children: [
                  {
                    name: "DrawerTitle",
                    children: [values.title || "What’s wrong with this post?"],
                  },
                  values.description
                    ? {
                        name: "DrawerDescription",
                        children: [values.description],
                      }
                    : null,
                ],
              },
              {
                name: "div",
                props: { className: "flex flex-col gap-2 px-4" },
                children: ["{/* One DrawerClose button per reason */}"],
              },
              {
                name: "DrawerFooter",
                children: [
                  {
                    name: "DrawerClose",
                    props: { asChild: true },
                    children: [
                      {
                        name: "Button",
                        props: { variant: "ghost" },
                        children: ["Cancel"],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  }),
});
