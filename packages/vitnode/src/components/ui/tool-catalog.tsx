import {
  CaretDownIcon,
  MagnifyingGlassIcon,
  PlugsIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";

import { Badge } from "./badge";
import { EmptyMessage } from "./empty";
import { Input } from "./input";

export interface ToolCatalogEntry {
  description: string;
  inputs: readonly { name: string; required: boolean }[];
  name: string;
}

export interface ToolCatalogProps {
  labels: {
    empty: string;
    noInputs: string;
    noMatches: string;
    required: string;
    search: string;
  };
  tools: readonly ToolCatalogEntry[];
}

/** Search tool metadata and inspect input names without invoking a tool. */
export function ToolCatalog({ labels, tools }: ToolCatalogProps) {
  const [search, setSearch] = React.useState("");
  const term = search.trim().toLowerCase();
  const matches = tools.filter(tool =>
    [tool.name, tool.description, ...tool.inputs.map(input => input.name)].some(
      value => value.toLowerCase().includes(term),
    ),
  );

  return (
    <div className="min-w-0 text-sm wrap-anywhere" data-slot="tool-catalog">
      {tools.length > 0 && (
        <div className="relative m-3">
          <MagnifyingGlassIcon
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 z-10 size-4 -translate-y-1/2"
          />
          <Input
            aria-label={labels.search}
            className="ps-9 pe-20"
            onChange={event => setSearch(event.currentTarget.value)}
            placeholder={labels.search}
            type="search"
            value={search}
          />
          <span
            className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs tabular-nums"
            role="status"
          >
            {matches.length} / {tools.length}
          </span>
        </div>
      )}
      {matches.length === 0 ? (
        <EmptyMessage
          illustration={tools.length ? "search" : "integrations"}
          role={tools.length ? undefined : "status"}
          icon={
            tools.length ? (
              <MagnifyingGlassIcon aria-hidden />
            ) : (
              <PlugsIcon aria-hidden weight="duotone" />
            )
          }
        >
          {tools.length ? labels.noMatches : labels.empty}
        </EmptyMessage>
      ) : (
        <ul className="divide-y border-t">
          {matches.map(tool => (
            <li key={tool.name}>
              <details className="group/tool">
                <summary className="hover:bg-muted/50 focus-visible:outline-ring flex cursor-pointer list-none items-center gap-3 rounded-lg px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <code className="font-medium">{tool.name}</code>
                    {tool.description !== tool.name && (
                      <span className="text-muted-foreground mt-1 block text-sm">
                        {tool.description}
                      </span>
                    )}
                  </span>
                  <CaretDownIcon
                    aria-hidden="true"
                    className="text-muted-foreground size-4 shrink-0 group-open/tool:rotate-180 motion-safe:transition-transform"
                  />
                </summary>
                {tool.inputs.length ? (
                  <ul className="flex flex-wrap gap-2 px-4 pb-4">
                    {tool.inputs.map(input => (
                      <li
                        className="bg-muted flex min-w-0 flex-wrap items-center gap-1.5 rounded-md px-2 py-1 text-xs"
                        key={input.name}
                      >
                        <code>{input.name}</code>
                        {input.required && (
                          <Badge variant="outline">{labels.required}</Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground px-4 pb-4 text-xs">
                    {labels.noInputs}
                  </p>
                )}
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
