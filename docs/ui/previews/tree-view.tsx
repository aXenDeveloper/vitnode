import {
  ChatsCircleIcon,
  LifebuoyIcon,
  LightbulbIcon,
  MegaphoneIcon,
  PaintBrushIcon,
  PlugsIcon,
  PuzzlePieceIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import {
  Card,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  TreeView,
  type TreeViewItem,
} from "@vitnode/core/components/ui/tree-view";
import React from "react";

const icon = "text-muted-foreground size-4";

const FORUMS: TreeViewItem[] = [
  {
    children: [
      {
        icon: <MegaphoneIcon className={icon} weight="duotone" />,
        id: "announcements",
        label: "Announcements",
      },
      {
        icon: <LightbulbIcon className={icon} weight="duotone" />,
        id: "ideas",
        label: "Ideas",
      },
    ],
    icon: <UsersThreeIcon className={icon} weight="duotone" />,
    id: "community",
    label: "Community",
  },
  {
    children: [
      {
        icon: <ChatsCircleIcon className={icon} weight="duotone" />,
        id: "questions",
        label: "Questions",
      },
      {
        children: [
          {
            icon: <PaintBrushIcon className={icon} weight="duotone" />,
            id: "themes",
            label: "Themes",
          },
          {
            icon: <PuzzlePieceIcon className={icon} weight="duotone" />,
            id: "integrations",
            label: "Integrations",
          },
        ],
        icon: <PlugsIcon className={icon} weight="duotone" />,
        id: "plugins",
        label: "Plugins",
      },
    ],
    icon: <LifebuoyIcon className={icon} weight="duotone" />,
    id: "support",
    label: "Support",
  },
];

const pathOf = (
  items: readonly TreeViewItem[],
  id: string,
): React.ReactNode[] => {
  for (const item of items) {
    if (item.id === id) return [item.label];
    const path = pathOf(item.children ?? [], id);
    if (path.length) return [item.label, ...path];
  }

  return [];
};

const TreeViewPreview = () => {
  const [forum, setForum] = React.useState("ideas");

  return (
    <Card className="not-prose w-full max-w-sm" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Default forum</CardTitle>
      </CardHeader>
      <CardPanel className="p-2">
        <TreeView
          aria-label="Forums"
          defaultExpanded
          items={FORUMS}
          onSelect={setForum}
          selectedIds={[forum]}
        />
      </CardPanel>
      <CardFooter role="status">
        New topics start in {pathOf(FORUMS, forum).join(" / ")}
      </CardFooter>
    </Card>
  );
};

export default TreeViewPreview;
