import {
  ArrowCounterClockwiseIcon,
  ArrowsClockwiseIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  type RunLogEntry,
  RunLogs,
} from "@vitnode/core/components/ui/run-logs";
import { useState } from "react";

const ENTRIES: RunLogEntry[] = [
  {
    id: 1,
    level: "info",
    message: "Backup started",
    source: "backup",
    timestamp: "03:00:00",
  },
  {
    id: 2,
    level: "info",
    message: "Copied 1,204 uploads",
    source: "storage",
    timestamp: "03:00:41",
  },
  {
    id: 3,
    level: "error",
    message: "The disk is full. Free some space and run the backup again.",
    source: "database",
    timestamp: "03:00:58",
  },
];

const RunLogsEmptyPreview = () => {
  const [count, setCount] = useState(0);
  const isDone = count === ENTRIES.length;
  const action = isDone ? "reset" : "refresh";

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Nightly backup</CardTitle>
        <CardAction>
          <Button
            onClick={() => setCount(isDone ? 0 : count + 1)}
            size="sm"
            variant="outline"
          >
            <ActionSwapIcon value={action}>
              {isDone ? (
                <ArrowCounterClockwiseIcon aria-hidden />
              ) : (
                <ArrowsClockwiseIcon aria-hidden />
              )}
            </ActionSwapIcon>
            <ActionSwapText value={action}>
              {isDone ? "Reset preview" : "Refresh logs"}
            </ActionSwapText>
          </Button>
        </CardAction>
      </CardHeader>
      <CardPanel>
        <RunLogs
          entries={ENTRIES.slice(0, count)}
          labels={{
            clear: "Clear search",
            empty: "No lines yet. The backup hasn’t started.",
            levels: { info: "Info", error: "Error" },
            levelsTitle: "Levels",
            noMatches: "No matching lines",
            search: "Search logs",
            shown: lines => `${lines} shown`,
            title: "Nightly backup run",
          }}
        />
      </CardPanel>
    </Card>
  );
};

export default RunLogsEmptyPreview;
