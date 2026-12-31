import {
  CaretDownIcon,
  MagnifyingGlassIcon,
  PlugsIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { RevealPanel } from "@/components/reveal-panel";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "./accordion";
import { Alert } from "./alert";
import { Badge } from "./badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./collapsible";
import { EmptyMessage } from "./empty";
import { Input } from "./input";
import { SlidingNumber } from "./sliding-number";
import { Switch } from "./switch";
import { Tabs, TabsList, TabsTrigger } from "./tabs";

/** What an agent may do with one tool. */
export type ToolAccess = "off" | "read" | "write";

export interface ToolCatalogEntry {
  /**
   * What the tool can do. `both` lets people choose between reading and writing.
   * @default "read"
   */
  access?: "both" | "read" | "write";
  description: string;
  /** Section heading. Tools with the same group share a folding section. */
  group?: string;
  /** A duotone icon. */
  icon?: React.ReactNode;
  /** Adds a fold with the input names. An empty list says the tool takes none. */
  inputs?: readonly { name: string; required: boolean }[];
  /** The unique name an agent calls. */
  name: string;
  /** What writing lets the agent do. Shown while the tool can write. */
  risk?: string;
  /** A readable name shown instead of `name`. */
  title?: string;
}

interface ToolCatalogLabels {
  empty: string;
  noInputs: string;
  noMatches: string;
  required: string;
  search: string;
}

interface ToolAccessLabels {
  /** Names the read or write choice, e.g. "Access for Upload files". */
  access: (tool: string) => string;
  /** Counts the tools turned on in a section. `on` rolls to its new value. */
  count: (on: React.ReactNode, total: number) => React.ReactNode;
  read: string;
  readWrite: string;
  /** Counts for the whole catalog. */
  summary: (counts: {
    on: React.ReactNode;
    total: number;
    writes: React.ReactNode;
  }) => React.ReactNode;
  /** Marks a tool that always writes. */
  writes: string;
}

export type ToolCatalogProps = {
  className?: string;
  /** Groups folded at first. Searching opens every match. */
  defaultClosed?: readonly string[];
  tools: readonly ToolCatalogEntry[];
} & (
  | {
      labels: ToolCatalogLabels;
      onValueChange?: undefined;
      value?: undefined;
    }
  | {
      labels: ToolAccessLabels & ToolCatalogLabels;
      /** Receives the access of every tool that was changed or set before. */
      onValueChange: (value: Record<string, ToolAccess>) => void;
      /** Access by tool name. A missing tool is off. */
      value: Readonly<Record<string, ToolAccess>>;
    }
);

const ToolText = ({
  isOff,
  tool,
  writes,
}: {
  isOff: boolean;
  tool: ToolCatalogEntry;
  /** Marks a writing tool here when there's no room beside the switch. */
  writes?: string;
}) => {
  const Name = tool.title === undefined ? "code" : "span";

  return (
    <>
      {tool.icon !== undefined && (
        <span
          aria-hidden
          className={cn(
            "bg-card text-foreground dark:bg-input/30 grid size-9 shrink-0 place-items-center rounded-lg border transition-colors duration-150 motion-reduce:transition-none @max-3xs/tools:hidden [&_svg]:size-4.5",
            isOff && "text-muted-foreground",
          )}
        >
          {tool.icon}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Name
          className={cn(
            "font-medium transition-colors duration-150 motion-reduce:transition-none",
            isOff && "text-muted-foreground",
          )}
        >
          {tool.title ?? tool.name}
        </Name>
        {writes !== undefined && (
          <Badge className="@sm/tools:hidden" variant="outline">
            {writes}
          </Badge>
        )}
        {tool.description !== tool.name && (
          <span className="text-muted-foreground leading-relaxed text-pretty">
            {tool.description}
          </span>
        )}
      </span>
    </>
  );
};

const ToolInputs = ({
  inputs,
  labels,
}: {
  inputs: NonNullable<ToolCatalogEntry["inputs"]>;
  labels: ToolCatalogLabels;
}) =>
  inputs.length ? (
    <ul className="flex flex-wrap gap-2">
      {inputs.map(input => (
        <li
          className="bg-muted flex min-w-0 flex-wrap items-center gap-1.5 rounded-md px-2 py-1 text-xs"
          key={input.name}
        >
          <code>{input.name}</code>
          {input.required && <Badge variant="outline">{labels.required}</Badge>}
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-muted-foreground">{labels.noInputs}</p>
  );

const ToolRow = ({
  access,
  accessLabels,
  labels,
  onAccessChange,
  tool,
}: {
  access: ToolAccess;
  accessLabels?: ToolAccessLabels;
  labels: ToolCatalogLabels;
  onAccessChange: (access: ToolAccess) => void;
  tool: ToolCatalogEntry;
}) => {
  const id = React.useId();
  const name = tool.title ?? tool.name;
  const isOn = access !== "off";
  const text = (
    <ToolText
      isOff={accessLabels !== undefined && !isOn}
      tool={tool}
      writes={tool.access === "write" ? accessLabels?.writes : undefined}
    />
  );
  // Lines the content under a row up with the row's text.
  const indent = cn("px-3", tool.icon !== undefined && "@sm/tools:ps-15");

  return (
    <li className="relative">
      <Collapsible>
        <div className="flex items-center">
          {tool.inputs ? (
            <CollapsibleTrigger className="group/tool focus-visible:outline-ring hover:bg-muted/50 flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-3 py-3 text-start transition-[background-color] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 motion-reduce:transition-none">
              {text}
              <CaretDownIcon
                aria-hidden
                className="text-muted-foreground ease-fluid size-4 shrink-0 transition-transform duration-(--motion-collapse) group-aria-expanded/tool:rotate-180 motion-reduce:transition-none"
              />
            </CollapsibleTrigger>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3">
              {text}
            </div>
          )}
          {accessLabels && (
            <div className="flex shrink-0 items-center gap-2.5 pe-3">
              {tool.access === "write" && (
                <Badge
                  className="hidden @sm/tools:inline-flex"
                  variant="outline"
                >
                  {accessLabels.writes}
                </Badge>
              )}
              <Switch
                aria-label={name}
                checked={isOn}
                onCheckedChange={checked => {
                  onAccessChange(
                    checked
                      ? tool.access === "write"
                        ? "write"
                        : "read"
                      : "off",
                  );
                }}
              />
            </div>
          )}
        </div>
        {tool.inputs && (
          <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-(--motion-collapse) data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-[opacity]">
            <div className={cn("pb-3", indent)}>
              <ToolInputs inputs={tool.inputs} labels={labels} />
            </div>
          </CollapsibleContent>
        )}
      </Collapsible>
      {accessLabels && tool.access === "both" && (
        <RevealPanel
          className="overflow-hidden"
          id={`${id}-access`}
          open={isOn}
        >
          <div className={cn("pb-3", indent)}>
            <Tabs
              onValueChange={(next: unknown) => {
                if (next === "read" || next === "write") onAccessChange(next);
              }}
              value={access}
            >
              <TabsList aria-label={accessLabels.access(name)}>
                <TabsTrigger value="read">{accessLabels.read}</TabsTrigger>
                <TabsTrigger value="write">
                  {accessLabels.readWrite}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </RevealPanel>
      )}
      {accessLabels && tool.risk !== undefined && (
        <RevealPanel
          className="overflow-hidden"
          id={`${id}-risk`}
          open={access === "write"}
        >
          <div className={cn("pb-3", indent)}>
            <Alert
              className="rounded-lg px-3 py-2"
              role="status"
              variant="warning"
            >
              {tool.risk}
            </Alert>
          </div>
        </RevealPanel>
      )}
    </li>
  );
};

/**
 * Tools an agent can call, searchable by name, description or input, in folding
 * sections. Without `onValueChange` it only describes them. With it, every tool
 * gets a switch, and tools that can also write ask how far access goes. The
 * caller saves and enforces the choice. Place it in a `CardContent`.
 *
 * @example
 * <ToolCatalog labels={labels} onValueChange={setAccess} tools={tools} value={access} />
 */
export const ToolCatalog = ({
  className,
  defaultClosed = [],
  tools,
  ...props
}: ToolCatalogProps) => {
  const [search, setSearch] = React.useState("");
  const [closed, setClosed] = React.useState(defaultClosed);
  const { labels } = props;
  const accessLabels = props.onValueChange ? props.labels : undefined;
  const term = search.trim().toLowerCase();
  const matches = tools.filter(tool =>
    [
      tool.name,
      tool.title ?? "",
      tool.group ?? "",
      tool.description,
      ...(tool.inputs ?? []).map(input => input.name),
    ].some(value => value.toLowerCase().includes(term)),
  );
  const accessOf = (tool: ToolCatalogEntry) =>
    props.value?.[tool.name] ?? "off";
  const countOn = (list: readonly ToolCatalogEntry[]) =>
    list.filter(tool => accessOf(tool) !== "off").length;

  const groups = [...new Set(matches.map(tool => tool.group ?? ""))].map(
    label => ({
      all: tools.filter(tool => (tool.group ?? "") === label),
      label,
      matches: matches.filter(tool => (tool.group ?? "") === label),
    }),
  );
  const names = groups.map(group => group.label);

  const rows = (list: readonly ToolCatalogEntry[]) => (
    <ul className="divide-y">
      {list.map(tool => (
        <ToolRow
          access={accessOf(tool)}
          accessLabels={accessLabels}
          key={tool.name}
          labels={labels}
          onAccessChange={access => {
            props.onValueChange?.({ ...props.value, [tool.name]: access });
          }}
          tool={tool}
        />
      ))}
    </ul>
  );

  return (
    <div
      className={cn(
        "@container/tools flex min-w-0 flex-col gap-3 text-sm wrap-anywhere",
        className,
      )}
      data-slot="tool-catalog"
    >
      {tools.length > 0 && (
        <div className="flex flex-col gap-2.5 @sm/tools:flex-row @sm/tools:items-center @sm/tools:justify-between">
          {accessLabels && (
            <span className="text-muted-foreground tabular-nums">
              {accessLabels.summary({
                on: <SlidingNumber value={countOn(tools)} />,
                total: tools.length,
                writes: (
                  <SlidingNumber
                    value={
                      tools.filter(tool => accessOf(tool) === "write").length
                    }
                  />
                ),
              })}
            </span>
          )}
          <div
            className={cn(
              "relative min-w-0",
              accessLabels ? "@sm/tools:w-52" : "flex-1",
            )}
          >
            <MagnifyingGlassIcon
              aria-hidden
              className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 z-10 size-4 -translate-y-1/2"
            />
            <Input
              aria-label={labels.search}
              className="ps-9 pe-16"
              onChange={event => setSearch(event.currentTarget.value)}
              placeholder={labels.search}
              type="search"
              value={search}
            />
            <span
              className={cn(
                "text-muted-foreground pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs tabular-nums",
                accessLabels && !term && "opacity-0",
              )}
              role="status"
            >
              {matches.length} / {tools.length}
            </span>
          </div>
        </div>
      )}
      {matches.length === 0 ? (
        <EmptyMessage
          icon={
            tools.length ? (
              <MagnifyingGlassIcon aria-hidden />
            ) : (
              <PlugsIcon aria-hidden weight="duotone" />
            )
          }
          illustration={tools.length ? "search" : "integrations"}
          role={tools.length ? undefined : "status"}
        >
          {tools.length ? labels.noMatches : labels.empty}
        </EmptyMessage>
      ) : names.length === 1 && names[0] === "" ? (
        <div className="rounded-lg border">{rows(matches)}</div>
      ) : (
        <Accordion
          className="gap-3"
          multiple
          onValueChange={(open: unknown[]) => {
            if (!term) setClosed(names.filter(name => !open.includes(name)));
          }}
          value={term ? names : names.filter(name => !closed.includes(name))}
        >
          {groups.map(group => (
            <AccordionItem
              className="rounded-lg border not-last:border-b"
              key={group.label}
              value={group.label}
            >
              <AccordionTrigger
                className="rounded-lg px-3 aria-disabled:opacity-100"
                disabled={term !== ""}
              >
                <span className="min-w-0 flex-1">{group.label}</span>
                <span className="text-muted-foreground shrink-0 font-normal tabular-nums">
                  {accessLabels
                    ? accessLabels.count(
                        <SlidingNumber value={countOn(group.all)} />,
                        group.all.length,
                      )
                    : group.matches.length}
                </span>
              </AccordionTrigger>
              <AccordionContent className="text-foreground px-0 pt-0 pb-0 leading-normal">
                <div className="border-t">{rows(group.matches)}</div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
};
