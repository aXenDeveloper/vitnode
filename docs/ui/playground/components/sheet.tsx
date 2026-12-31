import { BellIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Label } from "@vitnode/core/components/ui/label";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@vitnode/core/components/ui/sheet";
import { Switch } from "@vitnode/core/components/ui/switch";

import { definePlayground, unlessDefault } from "../shell";
import { textFields } from "../text-fields";

interface Values extends Record<string, unknown> {
  description: string;
  showCloseButton: boolean;
  side: "bottom" | "left" | "right" | "top";
  title: string;
}

const preferences = [
  {
    id: "replies",
    label: "Replies to my posts",
    hint: "Someone answered you. Exciting!",
    defaultChecked: true,
  },
  {
    id: "mentions",
    label: "Mentions",
    hint: "Someone wrote your @name.",
    defaultChecked: true,
  },
  {
    id: "followers",
    label: "New followers",
    hint: "Your fan club is growing.",
    defaultChecked: false,
  },
  {
    id: "digest",
    label: "Weekly digest",
    hint: "The best threads, every Monday.",
    defaultChecked: false,
  },
];

export default definePlayground<Values>({
  initial: {
    description: "Pick what lands in your inbox. Changes save right away.",
    showCloseButton: true,
    side: "right",
    title: "Notifications",
  },
  controls: {
    side: { kind: "select" },
    showCloseButton: { kind: "boolean" },
    children: textFields<Values>([
      { key: "title", label: "Title" },
      { key: "description", label: "Description" },
    ]),
  },
  render: values => (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" />}>
        <BellIcon aria-hidden weight="duotone" />
        Notifications
      </SheetTrigger>
      <SheetContent showCloseButton={values.showCloseButton} side={values.side}>
        <SheetHeader>
          <SheetTitle>{values.title || "Notifications"}</SheetTitle>
          {values.description ? (
            <SheetDescription>{values.description}</SheetDescription>
          ) : null}
        </SheetHeader>
        <ul className="flex flex-col gap-5 overflow-y-auto px-4">
          {preferences.map(({ defaultChecked, hint, id, label }) => (
            <li className="flex items-center justify-between gap-4" key={id}>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`sheet-${id}`}>{label}</Label>
                <span className="text-muted-foreground text-sm leading-relaxed">
                  {hint}
                </span>
              </div>
              <Switch defaultChecked={defaultChecked} id={`sheet-${id}`} />
            </li>
          ))}
        </ul>
        <SheetFooter>
          <SheetClose render={<Button variant="outline" />}>Done</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
  code: values => ({
    name: "Sheet",
    children: [
      {
        name: "SheetTrigger",
        props: { render: { expression: '<Button variant="outline" />' } },
        children: [
          {
            name: "BellIcon",
            props: { "aria-hidden": true, weight: "duotone" },
          },
          "Notifications",
        ],
      },
      {
        name: "SheetContent",
        props: {
          side: unlessDefault(values.side, "right"),
          showCloseButton: values.showCloseButton
            ? undefined
            : { expression: "false" },
        },
        children: [
          {
            name: "SheetHeader",
            children: [
              {
                name: "SheetTitle",
                children: [values.title || "Notifications"],
              },
              values.description
                ? { name: "SheetDescription", children: [values.description] }
                : null,
            ],
          },
          {
            name: "ul",
            props: { className: "flex flex-col gap-5 px-4" },
            children: ["{/* One row per notification switch */}"],
          },
          {
            name: "SheetFooter",
            children: [
              {
                name: "SheetClose",
                props: {
                  render: { expression: '<Button variant="outline" />' },
                },
                children: ["Done"],
              },
            ],
          },
        ],
      },
    ],
  }),
});
