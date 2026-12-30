import { Label } from "@vitnode/core/components/ui/label";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@vitnode/core/components/ui/resizable";
import { Spinner } from "@vitnode/core/components/ui/spinner";
import { Switch } from "@vitnode/core/components/ui/switch";

import type { JsxNode } from "../jsx-code";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  collapsible: boolean;
  disabled: boolean;
  nested: boolean;
  orientation: "horizontal" | "vertical";
  withHandle: boolean;
}

const OPTIONS = [
  ["withHandle", "ResizableHandle withHandle"],
  ["collapsible", "ResizablePanel collapsible"],
  ["nested", "Nested ResizablePanelGroup"],
] as const;

const runs = [
  ["Summarize feedback", "Running", "1m 12s"],
  ["Index forum posts", "Done", "3m 40s"],
  ["Tag support tickets", "Done", "58s"],
  ["Sync subscriptions", "Failed", "12s"],
  ["Weekly activity report", "Done", "4m 05s"],
] as const;

const log = [
  ["14:02:07", "Read 18 feedback posts"],
  ["14:02:19", "Grouped posts by topic"],
  ["14:02:44", "Found 3 recurring requests"],
  ["14:03:01", "Writing the summary…"],
] as const;

const frame = "bg-card text-card-foreground rounded-xl border shadow-xs";
const heading =
  "text-muted-foreground flex h-9 items-center justify-between px-3.5 text-xs font-medium tracking-wide uppercase";
const firstPanel = { defaultSize: "34%", minSize: "20%", maxSize: "55%" };
const outputPanel = { defaultSize: "62%", minSize: "30%" };

const Runs = () => (
  <div className="@container">
    <div className={heading}>
      <span className="truncate">Runs</span>
      <span className="hidden tabular-nums @[5rem]:block">{runs.length}</span>
    </div>
    <ul className="grid gap-0.5 px-1.5 pb-1.5">
      {runs.map(([name, status, duration]) => (
        <li
          className="first:bg-muted first:text-foreground flex h-12 min-w-0 items-center gap-2 rounded-md px-2"
          key={name}
          title={name}
        >
          {status === "Running" ? (
            <Spinner
              aria-hidden
              className="text-primary motion-reduce:animate-none"
              size="sm"
            />
          ) : (
            <span
              aria-hidden
              className={
                status === "Failed"
                  ? "border-destructive size-2.5 shrink-0 rounded-full border-2"
                  : "bg-muted-foreground/50 size-2.5 shrink-0 rounded-full"
              }
            />
          )}
          <span className="grid min-w-0">
            <span className="truncate text-sm">{name}</span>
            <span className="text-muted-foreground truncate text-xs">
              {status} · {duration}
            </span>
          </span>
        </li>
      ))}
    </ul>
  </div>
);

const Output = () => (
  <>
    <div className={heading}>Output</div>
    <div className="px-3.5 pb-3.5 text-sm leading-relaxed wrap-anywhere">
      <p className="font-medium">{runs[0][0]}</p>
      <p className="text-muted-foreground">
        Members asked for better search filters, a weekly digest and a way to
        bookmark replies. Search came up most often, especially in longer
        threads.
      </p>
    </div>
  </>
);

const Log = () => (
  <>
    <div className={heading}>Log</div>
    <ol className="@container grid gap-0.5 px-3.5 pb-3.5 font-mono text-xs leading-relaxed">
      {log.map(([time, line]) => (
        <li
          className="flex flex-col gap-x-2.5 wrap-anywhere @[14rem]:flex-row"
          key={time}
        >
          <span className="text-muted-foreground">{time}</span>
          {line}
        </li>
      ))}
    </ol>
  </>
);

const nestedCode = (values: Values): JsxNode[] => [
  {
    name: "ResizablePanelGroup",
    props: {
      disabled: values.disabled,
      orientation: values.orientation === "horizontal" ? "vertical" : undefined,
    },
    children: [
      {
        name: "ResizablePanel",
        props: { ...outputPanel, collapsible: values.collapsible },
        children: ["Output"],
      },
      { name: "ResizableHandle", props: { "aria-label": "Resize output" } },
      {
        name: "ResizablePanel",
        props: { minSize: "15%" },
        children: ["Log"],
      },
    ],
  },
];

export default definePlayground<Values>({
  initial: {
    collapsible: true,
    disabled: false,
    nested: true,
    orientation: "horizontal",
    withHandle: true,
  },
  controls: {
    orientation: { kind: "select" },
    disabled: { kind: "boolean" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          {OPTIONS.map(([key, label]) => (
            <div className="flex items-center gap-2" key={key}>
              <Switch
                checked={values[key]}
                id={`${id}-${key}`}
                onCheckedChange={checked => set({ [key]: checked })}
              />
              <Label className="font-mono" htmlFor={`${id}-${key}`}>
                {label}
              </Label>
            </div>
          ))}
        </div>
      ),
    },
  },
  render: values => (
    <div className="h-85 w-full max-w-xl">
      <ResizablePanelGroup
        className={frame}
        disabled={values.disabled}
        // Panels measure their group once, so a new shape needs a fresh group.
        key={`${values.orientation}-${values.collapsible}-${values.nested}`}
        orientation={values.orientation}
      >
        <ResizablePanel {...firstPanel} collapsible={values.collapsible}>
          <Runs />
        </ResizablePanel>
        <ResizableHandle
          aria-label="Resize runs"
          withHandle={values.withHandle}
        />
        <ResizablePanel minSize="45%">
          {values.nested ? (
            <ResizablePanelGroup
              disabled={values.disabled}
              orientation={
                values.orientation === "horizontal" ? "vertical" : "horizontal"
              }
            >
              <ResizablePanel {...outputPanel} collapsible={values.collapsible}>
                <Output />
              </ResizablePanel>
              <ResizableHandle aria-label="Resize output" />
              <ResizablePanel minSize="15%">
                <Log />
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <Output />
          )}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  ),
  code: (values): JsxNode => ({
    name: "div",
    props: { className: "h-85 w-full max-w-xl" },
    children: [
      {
        name: "ResizablePanelGroup",
        props: {
          className: frame,
          disabled: values.disabled,
          orientation: unlessDefault(values.orientation, "horizontal"),
        },
        children: [
          {
            name: "ResizablePanel",
            props: { ...firstPanel, collapsible: values.collapsible },
            children: ["Runs"],
          },
          {
            name: "ResizableHandle",
            props: {
              "aria-label": "Resize runs",
              withHandle: values.withHandle,
            },
          },
          {
            name: "ResizablePanel",
            props: { minSize: "45%" },
            children: values.nested ? nestedCode(values) : ["Output"],
          },
        ],
      },
    ],
  }),
});
