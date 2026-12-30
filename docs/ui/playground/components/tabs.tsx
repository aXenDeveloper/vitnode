import {
  Tabs,
  TabsContent,
  TabsList,
  TabsPanels,
  TabsTrigger,
} from "@vitnode/core/components/ui/tabs";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  /** Presets draw only the tab row. */
  compact: boolean;
  disabled: boolean;
  keepMounted: boolean;
  orientation: "horizontal" | "vertical";
  variant: "default" | "line";
}

const TABS = [
  {
    value: "overview",
    label: "Overview",
    body: "Your team has 8 members on the Pro plan.",
  },
  {
    value: "activity",
    label: "Activity",
    body: "Maya invited Sam to the team yesterday. Sam joined this morning and published the first draft of the release notes.",
  },
  {
    value: "billing",
    label: "Billing",
    body: "Your next invoice is due on July 1.",
  },
];

const LIST_LABEL = "Team workspace";
const DISABLED_TAB = "billing";
const COUNT_CLASS =
  "bg-foreground/10 text-foreground rounded-full px-1.5 text-xs tabular-nums";
const PANEL_CLASS = "text-muted-foreground leading-relaxed text-pretty";

const preset = (
  label: string,
  variant: Values["variant"],
  orientation: Values["orientation"],
) => ({ label, values: { orientation, variant } });

export default definePlayground<Values>({
  initial: {
    compact: false,
    disabled: false,
    keepMounted: false,
    orientation: "horizontal",
    variant: "default",
  },
  presetValues: { compact: true },
  presets: [
    preset("default", "default", "horizontal"),
    preset("line", "line", "horizontal"),
    preset("vertical", "default", "vertical"),
  ],
  controls: {
    variant: { kind: "select" },
    orientation: { kind: "select" },
    disabled: { kind: "boolean" },
    keepMounted: { kind: "boolean" },
  },
  stageClassName: "items-start",
  render: values => (
    <Tabs
      className={values.compact ? undefined : "w-full max-w-md"}
      defaultValue="overview"
      orientation={values.orientation}
    >
      <TabsList aria-label={LIST_LABEL} variant={values.variant}>
        {TABS.map(({ label, value }) => (
          <TabsTrigger
            disabled={values.disabled && value === DISABLED_TAB}
            key={value}
            value={value}
          >
            {value === "activity" ? (
              <>
                {label}
                <span className={COUNT_CLASS}>2</span>
              </>
            ) : (
              label
            )}
          </TabsTrigger>
        ))}
      </TabsList>
      {values.compact ? null : (
        <TabsPanels
          className={values.orientation === "vertical" ? "flex-1" : undefined}
        >
          {TABS.map(({ body, value }) => (
            <TabsContent
              className={PANEL_CLASS}
              keepMounted={values.keepMounted}
              key={value}
              value={value}
            >
              {body}
            </TabsContent>
          ))}
        </TabsPanels>
      )}
    </Tabs>
  ),
  code: values => ({
    name: "Tabs",
    props: {
      defaultValue: "overview",
      orientation: unlessDefault(values.orientation, "horizontal"),
    },
    children: [
      {
        name: "TabsList",
        props: {
          "aria-label": LIST_LABEL,
          variant: unlessDefault(values.variant, "default"),
        },
        children: TABS.map(({ label, value }) => ({
          name: "TabsTrigger",
          props: {
            disabled: values.disabled && value === DISABLED_TAB,
            value,
          },
          children:
            value === "activity"
              ? [
                  label,
                  {
                    name: "span",
                    props: { className: COUNT_CLASS },
                    children: ["2"],
                  },
                ]
              : [label],
        })),
      },
      {
        name: "TabsPanels",
        props: {
          className: values.orientation === "vertical" ? "flex-1" : undefined,
        },
        children: TABS.map(({ body, value }) => ({
          name: "TabsContent",
          props: {
            className: PANEL_CLASS,
            keepMounted: values.keepMounted,
            value,
          },
          children: [body],
        })),
      },
    ],
  }),
});
