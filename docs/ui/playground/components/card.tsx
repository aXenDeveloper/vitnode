import { BookOpenIcon, ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { Label } from "@vitnode/core/components/ui/label";
import { Switch } from "@vitnode/core/components/ui/switch";

import { definePlayground, PlaygroundText, unlessDefault } from "../shell";

const PARTS = [
  ["icon", "CardIcon"],
  ["action", "CardAction"],
  ["content", "CardContent"],
  ["footer", "CardFooter"],
  ["headerBorder", "Header border"],
] as const;

const METRICS = [
  ["Reports", "142"],
  ["Resolved", "136"],
  ["Open", "6"],
] as const;
const METRICS_CLASS = "grid grid-cols-3 gap-2 tabular-nums";
const GUIDE = "/docs/dev/moderation/process-reports";

interface Values extends Record<string, unknown> {
  action: boolean;
  content: boolean;
  description: string;
  footer: boolean;
  headerBorder: boolean;
  icon: boolean;
  interactive: boolean;
  selected: boolean;
  size: "default" | "sm";
  title: string;
  variant: "default" | "secondary";
}

export default definePlayground<Values>({
  initial: {
    action: true,
    content: true,
    description: "Reports from the past 7 days",
    footer: true,
    headerBorder: false,
    icon: true,
    interactive: true,
    selected: false,
    size: "default",
    title: "Community reports",
    variant: "default",
  },
  controls: {
    size: { kind: "select" },
    variant: { kind: "select" },
    interactive: { kind: "boolean" },
    selected: { kind: "boolean" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          <PlaygroundText
            id={id}
            onChange={title => set({ title })}
            placeholder="CardTitle"
            value={values.title}
          />
          <PlaygroundText
            id={`${id}-description`}
            onChange={description => set({ description })}
            placeholder="CardDescription"
            value={values.description}
          />
          <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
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
  render: (values, set) => (
    <Card
      className="w-100 max-w-full"
      interactive={values.interactive}
      selected={values.selected}
      size={values.size}
      variant={values.variant}
    >
      <CardHeader className={values.headerBorder ? "border-b" : undefined}>
        {values.icon && (
          <CardIcon>
            <ShieldCheckIcon aria-hidden weight="duotone" />
          </CardIcon>
        )}
        <CardTitle>
          {values.interactive ? (
            <button
              aria-pressed={values.selected}
              className="text-start"
              onClick={() => set({ selected: !values.selected })}
              type="button"
            >
              {values.title || "Card"}
            </button>
          ) : (
            values.title || "Card"
          )}
        </CardTitle>
        {values.description && (
          <CardDescription>{values.description}</CardDescription>
        )}
        {values.action && (
          <CardAction>
            <Badge variant="success">Live</Badge>
          </CardAction>
        )}
      </CardHeader>
      {values.content && (
        <CardContent>
          <dl className={METRICS_CLASS}>
            {METRICS.map(([label, count]) => (
              <div key={label}>
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd className="text-base font-medium">{count}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      )}
      {values.footer && (
        <CardFooter className="justify-between">
          Updated 2 min ago
          <a
            className={buttonVariants({ size: "sm", variant: "outline" })}
            href={GUIDE}
          >
            <BookOpenIcon aria-hidden weight="duotone" />
            Read guide
          </a>
        </CardFooter>
      )}
    </Card>
  ),
  code: values => ({
    name: "Card",
    props: {
      interactive: values.interactive,
      selected: values.interactive
        ? { expression: "selected" }
        : values.selected,
      size: unlessDefault(values.size, "default"),
      variant: unlessDefault(values.variant, "default"),
    },
    children: [
      {
        name: "CardHeader",
        props: { className: values.headerBorder ? "border-b" : undefined },
        children: [
          values.icon && {
            name: "CardIcon",
            children: [
              {
                name: "ShieldCheckIcon",
                props: { "aria-hidden": true, weight: "duotone" },
              },
            ],
          },
          {
            name: "CardTitle",
            children: [
              values.interactive
                ? {
                    name: "button",
                    props: {
                      "aria-pressed": { expression: "selected" },
                      className: "text-start",
                      onClick: { expression: "() => setSelected(!selected)" },
                      type: "button",
                    },
                    children: [values.title || "Card"],
                  }
                : values.title || "Card",
            ],
          },
          values.description
            ? { name: "CardDescription", children: [values.description] }
            : null,
          values.action && {
            name: "CardAction",
            children: [
              {
                name: "Badge",
                props: { variant: "success" },
                children: ["Live"],
              },
            ],
          },
        ],
      },
      values.content && {
        name: "CardContent",
        children: [
          {
            name: "dl",
            props: { className: METRICS_CLASS },
            children: METRICS.map(([label, count]) => ({
              name: "div",
              children: [
                {
                  name: "dt",
                  props: { className: "text-muted-foreground text-xs" },
                  children: [label],
                },
                {
                  name: "dd",
                  props: { className: "text-base font-medium" },
                  children: [count],
                },
              ],
            })),
          },
        ],
      },
      values.footer && {
        name: "CardFooter",
        props: { className: "justify-between" },
        children: [
          "Updated 2 min ago",
          {
            name: "a",
            props: {
              className: {
                expression:
                  "buttonVariants({ size: 'sm', variant: 'outline' })",
              },
              href: GUIDE,
            },
            children: [
              {
                name: "BookOpenIcon",
                props: { "aria-hidden": true, weight: "duotone" },
              },
              "Read guide",
            ],
          },
        ],
      },
    ],
  }),
});
