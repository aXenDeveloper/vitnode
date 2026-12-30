import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { TreeView } from "@vitnode/core/components/ui/tree-view";
import React from "react";

const PAGES = [
  {
    children: [
      { description: "/blog", id: "blog-home", label: "All articles" },
      { description: "/blog/releases", id: "releases", label: "Releases" },
    ],
    id: "blog",
    label: "Blog",
  },
  {
    children: [
      {
        description: "Already in the menu",
        disabled: true,
        id: "forum-home",
        label: "Forum home",
      },
      {
        description: "/forum/unanswered",
        id: "unanswered",
        label: "Unanswered topics",
      },
    ],
    id: "forum",
    label: "Forum",
  },
];

const TreeViewMultiplePreview = () => {
  const [selected, setSelected] = React.useState(["releases"]);

  return (
    <Card className="not-prose w-full max-w-sm" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Pages for the menu</CardTitle>
        <CardAction>
          <Button
            disabled={!selected.length}
            onClick={() => setSelected([])}
            size="sm"
            variant="ghost"
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            Clear
          </Button>
        </CardAction>
      </CardHeader>
      <CardPanel className="p-2">
        <TreeView
          aria-label="Pages"
          defaultExpanded
          items={PAGES}
          multiple
          onSelect={id =>
            setSelected(current =>
              current.includes(id)
                ? current.filter(page => page !== id)
                : [...current, id],
            )
          }
          selectedIds={selected}
        />
      </CardPanel>
      <CardFooter role="status">{selected.length} selected</CardFooter>
    </Card>
  );
};

export default TreeViewMultiplePreview;
