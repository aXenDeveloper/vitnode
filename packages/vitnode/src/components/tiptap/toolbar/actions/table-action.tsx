import {
  BrowserIcon,
  ColumnsPlusLeftIcon,
  GridNineIcon,
  RowsPlusTopIcon,
  SidebarSimpleIcon,
  SquaresFourIcon,
  TrashIcon,
  UniteIcon,
} from "@phosphor-icons/react/ssr";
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
import { TooltipWithContent } from "@/components/ui/tooltip";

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
      icon: <ColumnsPlusLeftIcon aria-hidden weight="duotone" />,
      label: t("add_column_before"),
      run: () => editor.chain().focus().addColumnBefore().run(),
    },
    {
      icon: (
        <ColumnsPlusLeftIcon
          aria-hidden
          className="rotate-180"
          weight="duotone"
        />
      ),
      label: t("add_column_after"),
      run: () => editor.chain().focus().addColumnAfter().run(),
    },
    {
      icon: <RowsPlusTopIcon aria-hidden weight="duotone" />,
      label: t("add_row_before"),
      run: () => editor.chain().focus().addRowBefore().run(),
    },
    {
      icon: (
        <RowsPlusTopIcon aria-hidden className="rotate-180" weight="duotone" />
      ),
      label: t("add_row_after"),
      run: () => editor.chain().focus().addRowAfter().run(),
    },
    {
      icon: <BrowserIcon aria-hidden weight="duotone" />,
      label: t("toggle_header_row"),
      run: () => editor.chain().focus().toggleHeaderRow().run(),
    },
    {
      icon: <SidebarSimpleIcon aria-hidden weight="duotone" />,
      label: t("toggle_header_column"),
      run: () => editor.chain().focus().toggleHeaderColumn().run(),
    },
    {
      icon: <UniteIcon aria-hidden weight="duotone" />,
      label: t("merge_or_split"),
      run: () => editor.chain().focus().mergeOrSplit().run(),
    },
  ];

  return (
    <DropdownMenu>
      <TooltipWithContent text={t("label")}>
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
          <GridNineIcon aria-hidden weight="duotone" />
        </DropdownMenuTrigger>
      </TooltipWithContent>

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
          <SquaresFourIcon aria-hidden weight="duotone" />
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
              <TrashIcon aria-hidden weight="duotone" />
              {t("delete_column")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => editor.chain().focus().deleteRow().run()}
              variant="destructive"
            >
              <TrashIcon aria-hidden weight="duotone" />
              {t("delete_row")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => editor.chain().focus().deleteTable().run()}
              variant="destructive"
            >
              <TrashIcon aria-hidden weight="duotone" />
              {t("delete")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
