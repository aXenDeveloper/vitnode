import { ShareNetworkIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { CopyButton } from "@vitnode/core/components/ui/copy-button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vitnode/core/components/ui/dialog";
import { Input } from "@vitnode/core/components/ui/input";
import { Switch } from "@vitnode/core/components/ui/switch";

import { definePlayground } from "../shell";
import { PlaygroundTextFields } from "../text-fields";

interface Values extends Record<string, unknown> {
  description: string;
  footerCloseButton: boolean;
  showCloseButton: boolean;
  title: string;
}

const shareLink = "https://vitnode.com/docs/ui/dialog";

export default definePlayground<Values>({
  initial: {
    description:
      "Anyone with the link can read it - no account needed. Spread the word!",
    footerCloseButton: false,
    showCloseButton: true,
    title: "Share this page",
  },
  controls: {
    showCloseButton: { kind: "boolean" },
    children: {
      kind: "custom",
      render: context => (
        <div className="flex flex-col gap-3">
          <PlaygroundTextFields
            context={context}
            fields={[
              { key: "title", label: "Title" },
              { key: "description", label: "Description" },
            ]}
          />
          <div className="flex items-center gap-2">
            <Switch
              checked={context.values.footerCloseButton}
              id={`${context.id}-footer-close`}
              onCheckedChange={footerCloseButton =>
                context.set({ footerCloseButton })
              }
            />
            <label className="text-sm" htmlFor={`${context.id}-footer-close`}>
              Close button in the footer
            </label>
          </div>
        </div>
      ),
    },
  },
  render: values => (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        <ShareNetworkIcon aria-hidden weight="duotone" />
        Share
      </DialogTrigger>
      <DialogContent showCloseButton={values.showCloseButton}>
        <DialogHeader>
          <DialogTitle>{values.title || "Share this page"}</DialogTitle>
          {values.description ? (
            <DialogDescription>{values.description}</DialogDescription>
          ) : null}
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Input
            aria-label="Page link"
            className="flex-1"
            readOnly
            value={shareLink}
          />
          <CopyButton aria-label="Copy link" content={shareLink} size="icon" />
        </div>
        <DialogFooter showCloseButton={values.footerCloseButton}>
          <DialogClose render={<Button />}>Done</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  code: values => ({
    name: "Dialog",
    children: [
      {
        name: "DialogTrigger",
        props: { render: { expression: '<Button variant="outline" />' } },
        children: [
          {
            name: "ShareNetworkIcon",
            props: { "aria-hidden": true, weight: "duotone" },
          },
          "Share",
        ],
      },
      {
        name: "DialogContent",
        props: {
          showCloseButton: values.showCloseButton
            ? undefined
            : { expression: "false" },
        },
        children: [
          {
            name: "DialogHeader",
            children: [
              {
                name: "DialogTitle",
                children: [values.title || "Share this page"],
              },
              values.description
                ? { name: "DialogDescription", children: [values.description] }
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
                  "aria-label": "Page link",
                  className: "flex-1",
                  readOnly: true,
                  value: { expression: "shareLink" },
                },
              },
              {
                name: "CopyButton",
                props: {
                  "aria-label": "Copy link",
                  content: { expression: "shareLink" },
                  size: "icon",
                },
              },
            ],
          },
          {
            name: "DialogFooter",
            props: {
              showCloseButton: values.footerCloseButton,
            },
            children: [
              {
                name: "DialogClose",
                props: { render: { expression: "<Button />" } },
                children: ["Done"],
              },
            ],
          },
        ],
      },
    ],
  }),
});
