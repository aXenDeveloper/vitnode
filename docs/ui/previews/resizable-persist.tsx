import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@vitnode/core/components/ui/resizable";
import React from "react";

type Layout = Record<string, number>;

const storageKey = "vitnode-docs-resizable-layout";

const subscribe = () => () => {};

const readLayout = (): null | string => {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
};

const saveLayout = (layout: Layout) => {
  try {
    localStorage.setItem(storageKey, JSON.stringify(layout));
  } catch {
    return;
  }
};

const parseLayout = (value: null | string): Layout | undefined => {
  if (!value) return undefined;

  try {
    const parsed: unknown = JSON.parse(value);

    if (typeof parsed !== "object" || parsed === null) return undefined;

    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, number] => typeof entry[1] === "number",
      ),
    );
  } catch {
    return undefined;
  }
};

export default function ResizablePersistDemo() {
  const storedLayout = React.useSyncExternalStore(
    subscribe,
    readLayout,
    () => null,
  );
  const defaultLayout = React.useMemo(
    () => parseLayout(storedLayout),
    [storedLayout],
  );

  return (
    <div className="not-prose h-48 w-full max-w-md">
      <ResizablePanelGroup
        className="bg-card text-card-foreground rounded-xl border shadow-xs"
        defaultLayout={defaultLayout}
        id="docs-resizable-persist"
        onLayoutChanged={(layout, meta) => {
          if (meta.isUserInteraction)
            saveLayout(meta.requestedLayout ?? layout);
        }}
      >
        <ResizablePanel defaultSize="40%" id="sidebar" minSize="30%">
          <div className="flex h-full items-center justify-center p-2">
            <span className="text-sm font-medium">Sidebar</span>
          </div>
        </ResizablePanel>
        <ResizableHandle aria-label="Resize sidebar" withHandle />
        <ResizablePanel id="content" minSize="30%">
          <div className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center wrap-anywhere">
            <span className="text-sm font-medium">Content</span>
            <span className="text-muted-foreground text-xs text-pretty">
              Reload to check the saved layout.
            </span>
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
