import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { KanbanBoard } from "@vitnode/core/components/ui/kanban-board";
import React from "react";

type Status = "closed" | "open" | "reviewing";

const COLUMNS: { id: Status; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "reviewing", label: "In review" },
  { id: "closed", label: "Closed" },
];

const MOVES: Record<Status, Partial<Record<Status, string>>> = {
  closed: {},
  open: { reviewing: "Start review" },
  reviewing: { closed: "Close report", open: "Return to open" },
};

const REPORTS: {
  id: number;
  reason: string;
  status: Status;
  title: string;
}[] = [
  {
    id: 88,
    reason: "Spam · 4 reports",
    status: "open",
    title: "Cheap watches, best price",
  },
  {
    id: 87,
    reason: "Harassment · 1 report",
    status: "reviewing",
    title: "Reply in Off-topic",
  },
];

const KanbanBoardWorkflowPreview = () => {
  const [reports, setReports] = React.useState(REPORTS);

  return (
    <div className="not-prose @container flex w-full min-w-0 flex-col gap-3">
      <KanbanBoard
        className="@xl:auto-cols-fr"
        columns={COLUMNS}
        empty="No reports here"
        getColumn={report => report.status}
        getKey={report => report.id}
        items={reports}
        label="Report board"
        moveLabel={(report, destination) => MOVES[report.status][destination]}
        onMove={(report, status) =>
          setReports(current =>
            current.map(item =>
              item.id === report.id ? { ...item, status } : item,
            ),
          )
        }
        renderCard={report => (
          <div className="flex flex-col gap-1 p-3 text-sm leading-relaxed">
            <span className="font-medium text-pretty">{report.title}</span>
            <span className="text-muted-foreground">{report.reason}</span>
          </div>
        )}
      />
      <Button
        className="self-end"
        disabled={reports === REPORTS}
        onClick={() => setReports(REPORTS)}
        size="sm"
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden />
        Reset board
      </Button>
    </div>
  );
};

export default KanbanBoardWorkflowPreview;
