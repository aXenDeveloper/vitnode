import { TrashIcon } from "@phosphor-icons/react/ssr";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@vitnode/core/components/ui/alert-dialog";
import { Button } from "@vitnode/core/components/ui/button";
import { Switch } from "@vitnode/core/components/ui/switch";

import { definePlayground, PlaygroundSelect } from "../shell";
import { PlaygroundTextFields } from "../text-fields";

type ButtonVariant =
  | "default"
  | "destructive"
  | "ghost"
  | "link"
  | "outline"
  | "secondary"
  | "success"
  | "warning";

interface Values extends Record<string, unknown> {
  actionVariant: ButtonVariant;
  cancelVariant: ButtonVariant;
  description: string;
  media: boolean;
  size: "default" | "sm";
  title: string;
}

const VARIANTS: ButtonVariant[] = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "link",
  "success",
  "warning",
  "destructive",
];

const attrs = (props: Record<string, string | undefined>) =>
  Object.entries(props)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join("");

// `footer` takes JSX, which the generated code can only print as an
// expression, so its lines are indented here to sit under the prop.
const footerExpression = (values: Values) => {
  const cancel = values.cancelVariant;
  const action = values.actionVariant;
  const lines = [
    "<AlertDialogFooter>",
    `  <AlertDialogCancel${attrs({ variant: cancel === "outline" ? undefined : cancel })}>Cancel</AlertDialogCancel>`,
    `  <AlertDialogAction${attrs({ variant: action === "default" ? undefined : action })}>`,
    '    <TrashIcon aria-hidden weight="duotone" />',
    "    Delete thread",
    "  </AlertDialogAction>",
    "</AlertDialogFooter>",
  ];

  return `\n${lines.map(line => `      ${line}`).join("\n")}\n    `;
};

export default definePlayground<Values>({
  initial: {
    actionVariant: "destructive",
    cancelVariant: "link",
    description: "All 42 replies go with it. You can’t undo this.",
    media: true,
    size: "default",
    title: "Delete this thread?",
  },
  controls: {
    size: { kind: "select" },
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
              checked={context.values.media}
              id={`${context.id}-media`}
              onCheckedChange={media => context.set({ media })}
            />
            <label className="text-sm" htmlFor={`${context.id}-media`}>
              Show an icon
            </label>
          </div>
        </div>
      ),
    },
    footer: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-wrap gap-3">
          <div className="flex w-48 flex-col gap-1.5">
            <label className="text-muted-foreground text-xs" htmlFor={id}>
              AlertDialogCancel variant
            </label>
            <PlaygroundSelect
              id={id}
              onChange={cancelVariant =>
                set({ cancelVariant: cancelVariant as ButtonVariant })
              }
              options={VARIANTS}
              value={values.cancelVariant}
            />
          </div>
          <div className="flex w-48 flex-col gap-1.5">
            <label
              className="text-muted-foreground text-xs"
              htmlFor={`${id}-action`}
            >
              AlertDialogAction variant
            </label>
            <PlaygroundSelect
              id={`${id}-action`}
              onChange={actionVariant =>
                set({ actionVariant: actionVariant as ButtonVariant })
              }
              options={VARIANTS}
              value={values.actionVariant}
            />
          </div>
        </div>
      ),
    },
  },
  render: values => (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" />}>
        <TrashIcon aria-hidden weight="duotone" />
        Delete thread
      </AlertDialogTrigger>
      <AlertDialogContent
        footer={
          <AlertDialogFooter>
            <AlertDialogCancel variant={values.cancelVariant}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction variant={values.actionVariant}>
              <TrashIcon aria-hidden weight="duotone" />
              Delete thread
            </AlertDialogAction>
          </AlertDialogFooter>
        }
        size={values.size}
      >
        <AlertDialogHeader>
          {values.media ? (
            <AlertDialogMedia
              aria-hidden
              className={
                values.actionVariant === "destructive"
                  ? "text-destructive"
                  : undefined
              }
            >
              <TrashIcon aria-hidden weight="duotone" />
            </AlertDialogMedia>
          ) : null}
          <AlertDialogTitle>
            {values.title || "Delete this thread?"}
          </AlertDialogTitle>
          {values.description ? (
            <AlertDialogDescription>
              {values.description}
            </AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
      </AlertDialogContent>
    </AlertDialog>
  ),
  code: values => ({
    name: "AlertDialog",
    children: [
      {
        name: "AlertDialogTrigger",
        props: { render: { expression: '<Button variant="destructive" />' } },
        children: [
          {
            name: "TrashIcon",
            props: { "aria-hidden": true, weight: "duotone" },
          },
          "Delete thread",
        ],
      },
      {
        name: "AlertDialogContent",
        props: {
          footer: { expression: footerExpression(values) },
          size: values.size === "default" ? undefined : values.size,
        },
        children: [
          {
            name: "AlertDialogHeader",
            children: [
              values.media && {
                name: "AlertDialogMedia",
                props: {
                  "aria-hidden": true,
                  className:
                    values.actionVariant === "destructive"
                      ? "text-destructive"
                      : undefined,
                },
                children: [
                  {
                    name: "TrashIcon",
                    props: { "aria-hidden": true, weight: "duotone" },
                  },
                ],
              },
              {
                name: "AlertDialogTitle",
                children: [values.title || "Delete this thread?"],
              },
              values.description
                ? {
                    name: "AlertDialogDescription",
                    children: [values.description],
                  }
                : null,
            ],
          },
        ],
      },
    ],
  }),
});
