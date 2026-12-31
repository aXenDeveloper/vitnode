import {
  BellIcon,
  DotsThreeOutlineIcon,
  GearIcon,
  SignOutIcon,
  UserCircleIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";

import type { JsxNode } from "../jsx-code";

import { iconNode } from "../jsx-code";
import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  align: "center" | "end" | "start";
  alignOffset: number;
  disabled: boolean;
  inset: boolean;
  side: "bottom" | "inline-end" | "inline-start" | "left" | "right" | "top";
  sideOffset: number;
  variant: "default" | "destructive";
}

const shortcut = (keys: string): JsxNode => ({
  name: "DropdownMenuShortcut",
  children: [keys],
});

export default definePlayground<Values>({
  initial: {
    align: "start",
    alignOffset: 0,
    disabled: false,
    inset: false,
    side: "bottom",
    sideOffset: 4,
    variant: "destructive",
  },
  controls: {
    side: { kind: "select" },
    align: { kind: "select" },
    sideOffset: { kind: "number", min: 0, max: 48, step: 2 },
    alignOffset: { kind: "number", min: -48, max: 48, step: 2 },
    variant: { kind: "select" },
    inset: { kind: "boolean" },
    disabled: { kind: "boolean" },
  },
  render: values => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline">
            <DotsThreeOutlineIcon aria-hidden weight="duotone" />
            Open menu
          </Button>
        }
      />
      <DropdownMenuContent
        align={values.align}
        alignOffset={values.alignOffset}
        className="w-56"
        side={values.side}
        sideOffset={values.sideOffset}
      >
        <DropdownMenuLabel inset={values.inset}>My account</DropdownMenuLabel>
        <DropdownMenuItem inset={values.inset}>
          {!values.inset && <UserCircleIcon aria-hidden weight="duotone" />}
          Profile
          <DropdownMenuShortcut>⇧⌘P</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={values.disabled} inset={values.inset}>
          {!values.inset && <GearIcon aria-hidden weight="duotone" />}
          Settings
          <DropdownMenuShortcut>⌘S</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger inset={values.inset}>
            {!values.inset && <BellIcon aria-hidden weight="duotone" />}
            Notifications
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup defaultValue="mentions">
              <DropdownMenuRadioItem value="all">
                All activity
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="mentions">
                Mentions only
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="none">Off</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuCheckboxItem defaultChecked>
          Show online status
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem inset={values.inset} variant={values.variant}>
          {!values.inset && <SignOutIcon aria-hidden weight="duotone" />}
          Sign out
          <DropdownMenuShortcut>⇧⌘Q</DropdownMenuShortcut>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  code: values => ({
    name: "DropdownMenu",
    children: [
      {
        name: "DropdownMenuTrigger",
        props: {
          render: {
            expression:
              '<Button variant="outline"><DotsThreeOutlineIcon aria-hidden weight="duotone" />Open menu</Button>',
          },
        },
      },
      {
        name: "DropdownMenuContent",
        props: {
          className: "w-56",
          side: unlessDefault(values.side, "bottom"),
          align: unlessDefault(values.align, "start"),
          sideOffset: unlessDefault(values.sideOffset, 4),
          alignOffset: unlessDefault(values.alignOffset, 0),
        },
        children: [
          {
            name: "DropdownMenuLabel",
            props: { inset: values.inset },
            children: ["My account"],
          },
          {
            name: "DropdownMenuItem",
            props: { inset: values.inset },
            children: [
              !values.inset && iconNode("UserCircleIcon"),
              "Profile",
              shortcut("⇧⌘P"),
            ],
          },
          {
            name: "DropdownMenuItem",
            props: { inset: values.inset, disabled: values.disabled },
            children: [
              !values.inset && iconNode("GearIcon"),
              "Settings",
              shortcut("⌘S"),
            ],
          },
          { name: "DropdownMenuSeparator" },
          {
            name: "DropdownMenuSub",
            children: [
              {
                name: "DropdownMenuSubTrigger",
                props: { inset: values.inset },
                children: [
                  !values.inset && iconNode("BellIcon"),
                  "Notifications",
                ],
              },
              {
                name: "DropdownMenuSubContent",
                children: [
                  {
                    name: "DropdownMenuRadioGroup",
                    props: { defaultValue: "mentions" },
                    children: [
                      {
                        name: "DropdownMenuRadioItem",
                        props: { value: "all" },
                        children: ["All activity"],
                      },
                      {
                        name: "DropdownMenuRadioItem",
                        props: { value: "mentions" },
                        children: ["Mentions only"],
                      },
                      {
                        name: "DropdownMenuRadioItem",
                        props: { value: "none" },
                        children: ["Off"],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            name: "DropdownMenuCheckboxItem",
            props: { defaultChecked: true },
            children: ["Show online status"],
          },
          { name: "DropdownMenuSeparator" },
          {
            name: "DropdownMenuItem",
            props: {
              inset: values.inset,
              variant: unlessDefault(values.variant, "default"),
            },
            children: [
              !values.inset && iconNode("SignOutIcon"),
              "Sign out",
              shortcut("⇧⌘Q"),
            ],
          },
        ],
      },
    ],
  }),
});
