import type { BoardPerson } from "./board/board-moves";
import type { ModcpBoardFilter } from "./modcp-query";

import { ReportsWorkspace } from "./board/reports-workspace";

export const ModcpReportsContent = ({
  description,
  filter,
  me,
  title,
}: {
  description: string;
  filter: ModcpBoardFilter;
  me: BoardPerson;
  title: string;
}) => (
  <div className="flex min-w-0 flex-col gap-4">
    <header>
      <h1 className="text-foreground text-2xl font-semibold tracking-tight text-balance">
        {title}
      </h1>
      <p className="sr-only">{description}</p>
    </header>
    <ReportsWorkspace filter={filter} me={me} />
  </div>
);
