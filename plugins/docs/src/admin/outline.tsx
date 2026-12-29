import {
  ArrowDownIcon,
  ArrowUpIcon,
  CaretRightIcon,
  FileTextIcon,
  FolderIcon,
  GitBranchIcon,
  LinkIcon,
  MinusIcon,
  PencilSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { DynamicIcon } from "@vitnode/core/components/ui/dynamic-icon";
import React from "react";
import { useTranslations } from "use-intl";

import type { TreeRow } from "./tree";

interface OutlineProps {
  rows: TreeRow[];
  active?: string;
  select: (row: TreeRow) => void;
  move?: (rows: TreeRow[], from: number, to: number) => void;
  locked: ReadonlySet<string>;
  parent?: string;
}

const icons = {
  page: FileTextIcon,
  folder: FolderIcon,
  link: LinkIcon,
  separator: MinusIcon,
};

export const Outline = ({
  rows,
  active,
  select,
  move,
  locked,
  parent = "",
}: OutlineProps) => {
  const t = useTranslations("@vitnode/docs.admin");
  const [collapsed, setCollapsed] = React.useState<string[]>([]);
  const moving =
    !!move &&
    rows.length > 1 &&
    !locked.has(parent) &&
    rows.every(row => row.item);
  return (
    <ul className="flex min-w-0 flex-col gap-1">
      {rows.map((row, index) => {
        const Icon = icons[row.kind];
        const shown = !collapsed.includes(row.key);
        const selected = row.key === active;
        return (
          <li key={row.key}>
            <div
              className="hover:bg-muted data-[active=true]:bg-primary/10 data-[active=true]:text-primary flex min-w-0 items-center rounded-lg"
              data-active={selected}
              draggable={moving}
              onDragOver={event => {
                if (moving) event.preventDefault();
              }}
              onDragStart={event => {
                if (moving)
                  event.dataTransfer.setData(
                    "application/x-docs-item",
                    row.key,
                  );
              }}
              onDrop={event => {
                if (!moving) return;
                event.preventDefault();
                const key = event.dataTransfer.getData(
                  "application/x-docs-item",
                );
                move?.(
                  rows,
                  rows.findIndex(entry => entry.key === key),
                  index,
                );
              }}
            >
              {row.children.length ? (
                <button
                  aria-expanded={shown}
                  aria-label={row.title}
                  className="flex size-8 shrink-0 items-center justify-center pointer-coarse:size-11"
                  onClick={() =>
                    setCollapsed(previous =>
                      shown
                        ? [...previous, row.key]
                        : previous.filter(key => key !== row.key),
                    )
                  }
                  type="button"
                >
                  <CaretRightIcon
                    aria-hidden
                    className={shown ? "rotate-90" : "rtl:rotate-180"}
                  />
                </button>
              ) : null}
              <button
                aria-current={selected ? "page" : undefined}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-start"
                onClick={() => select(row)}
                title={row.title}
                type="button"
              >
                {row.item?.icon ? (
                  <DynamicIcon
                    className="size-4 shrink-0"
                    name={row.item.icon}
                  />
                ) : (
                  <Icon
                    aria-hidden
                    className="size-4 shrink-0"
                    weight={
                      row.kind === "separator" || row.kind === "link"
                        ? "regular"
                        : "duotone"
                    }
                  />
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">
                    {row.title}
                  </span>
                  <span className="text-muted-foreground flex min-w-0 items-center gap-1 text-xs">
                    {row.source !== "admin" ? (
                      <GitBranchIcon aria-hidden weight="duotone" />
                    ) : (
                      <PencilSimpleIcon aria-hidden weight="duotone" />
                    )}
                    <span className="truncate">
                      {t(`source.${row.source}`)} · {t(`status.${row.status}`)}
                    </span>
                  </span>
                </span>
              </button>
              {moving && selected ? (
                <div className="flex shrink-0 gap-1">
                  <Button
                    aria-label={t("up")}
                    disabled={index === 0}
                    onClick={() => move?.(rows, index, index - 1)}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <ArrowUpIcon aria-hidden />
                  </Button>
                  <Button
                    aria-label={t("down")}
                    disabled={index === rows.length - 1}
                    onClick={() => move?.(rows, index, index + 1)}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <ArrowDownIcon aria-hidden />
                  </Button>
                </div>
              ) : null}
            </div>
            {shown && row.children.length ? (
              <div className="ms-2 border-s ps-1">
                <Outline
                  active={active}
                  locked={locked}
                  move={move}
                  parent={row.path}
                  rows={row.children}
                  select={select}
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};
