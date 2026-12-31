import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { Avatar } from "@vitnode/core/components/avatar";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { KanbanBoard } from "@vitnode/core/components/ui/kanban-board";
import React from "react";

type Stage = "draft" | "published" | "review";

const COLUMNS: { id: Stage; label: string }[] = [
  { id: "draft", label: "Draft" },
  { id: "review", label: "Review" },
  { id: "published", label: "Published" },
];

const MAYA = { avatarColor: "0f766e", name: "Maya Chen", nameCode: "maya" };
const NOAH = { avatarColor: "b45309", name: "Noah Patel", nameCode: "noah" };
const LENA = { avatarColor: "1d4ed8", name: "Lena Fischer", nameCode: "lena" };

const ARTICLES: {
  author: typeof MAYA;
  id: number;
  section: string;
  stage: Stage;
  title: string;
}[] = [
  {
    author: MAYA,
    id: 1,
    section: "Product",
    stage: "draft",
    title: "Release notes for March",
  },
  {
    author: NOAH,
    id: 2,
    section: "Guides",
    stage: "draft",
    title: "Move your community to a new server",
  },
  {
    author: LENA,
    id: 3,
    section: "Community",
    stage: "review",
    title: "Spring meetup: pick a date",
  },
  {
    author: NOAH,
    id: 4,
    section: "Guides",
    stage: "published",
    title: "Set up two-factor sign-in",
  },
];

const KanbanBoardPreview = () => {
  const [articles, setArticles] = React.useState(ARTICLES);

  return (
    <div className="not-prose @container flex w-full min-w-0 flex-col gap-3">
      <KanbanBoard
        className="@xl:auto-cols-fr"
        columns={COLUMNS}
        getColumn={article => article.stage}
        getKey={article => article.id}
        items={articles}
        label="Editorial board"
        onMove={(article, stage) =>
          setArticles(current =>
            current.map(item =>
              item.id === article.id ? { ...item, stage } : item,
            ),
          )
        }
        renderCard={article => (
          <div className="flex flex-col gap-3 p-3 text-sm">
            <span className="leading-snug font-medium text-pretty">
              {article.title}
            </span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted-foreground flex items-center gap-2">
                <Avatar alt="" size={20} user={article.author} />
                {article.author.name}
              </span>
              <Badge variant="secondary">{article.section}</Badge>
            </div>
          </div>
        )}
      />
      <Button
        className="self-end"
        disabled={articles === ARTICLES}
        onClick={() => setArticles(ARTICLES)}
        size="sm"
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden />
        Reset board
      </Button>
    </div>
  );
};

export default KanbanBoardPreview;
