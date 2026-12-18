import { useEditorState } from "@tiptap/react";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BrowserIcon } from "@/icons/browser";
import { ColumnsPlusLeftIcon } from "@/icons/columns-plus-left";
import { GridNineIcon } from "@/icons/grid-nine";
import { RowsPlusTopIcon } from "@/icons/rows-plus-top";
import { SidebarSimpleIcon } from "@/icons/sidebar-simple";
import { SquaresFourIcon } from "@/icons/squares-four";
import { TrashIcon } from "@/icons/trash";
import { UniteIcon } from "@/icons/unite";

import { useToolbarEditor } from "../use-toolbar-editor";

export const TableAction = () => {
  const t = useTranslations("core.global.editor.table");
  const { editor } = useToolbarEditor();
  const isInTable = useEditorState({
    editor,
    selector: ctx => ctx.editor.isActive("table"),
  });

  const actions = [
    {
      icon: <ColumnsPlusLeftIcon />,
      label: t("add_column_before"),
      run: () => editor.chain().focus().addColumnBefore().run(),
    },
    {
      icon: <ColumnsPlusLeftIcon className="rotate-180" />,
      label: t("add_column_after"),
      run: () => editor.chain().focus().addColumnAfter().run(),
    },
    {
      icon: <RowsPlusTopIcon />,
      label: t("add_row_before"),
      run: () => editor.chain().focus().addRowBefore().run(),
    },
    {
      icon: <RowsPlusTopIcon className="rotate-180" />,
      label: t("add_row_after"),
      run: () => editor.chain().focus().addRowAfter().run(),
    },
    {
      icon: <BrowserIcon />,
      label: t("toggle_header_row"),
      run: () => editor.chain().focus().toggleHeaderRow().run(),
    },
    {
      icon: <SidebarSimpleIcon />,
      label: t("toggle_header_column"),
      run: () => editor.chain().focus().toggleHeaderColumn().run(),
    },
    {
      icon: <UniteIcon />,
      label: t("merge_or_split"),
      run: () => editor.chain().focus().mergeOrSplit().run(),
    },
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={t("label")}
            className={cn({ "bg-accent": isInTable })}
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <GridNineIcon />
      </DropdownMenuTrigger>

      <DropdownMenuContent className="min-w-56">
        <DropdownMenuItem
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
              .run()
          }
        >
          <SquaresFourIcon />
          {t("insert")}
        </DropdownMenuItem>

        {isInTable && (
          <>
            <DropdownMenuSeparator />

            {actions.map(item => (
              <DropdownMenuItem key={item.label} onClick={item.run}>
                {item.icon}
                {item.label}
              </DropdownMenuItem>
            ))}

            <DropdownMenuSeparator />

            <DropdownMenuItem
              onClick={() => editor.chain().focus().deleteColumn().run()}
              variant="destructive"
            >
              <TrashIcon />
              {t("delete_column")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => editor.chain().focus().deleteRow().run()}
              variant="destructive"
            >
              <TrashIcon />
              {t("delete_row")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => editor.chain().focus().deleteTable().run()}
              variant="destructive"
            >
              <TrashIcon />
              {t("delete")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
