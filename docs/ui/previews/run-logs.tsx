import { PlayIcon, UploadSimpleIcon } from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  type RunLogEntry,
  RunLogs,
} from "@vitnode/core/components/ui/run-logs";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { ValueSwap } from "@vitnode/core/components/ui/value-swap";
import { useEffect, useState } from "react";

const LINES: [
  timestamp: string,
  level: RunLogEntry["level"],
  source: string,
  message: string,
][] = [
  ["0:00.000", "info", "import", "Started by Maya Chen"],
  ["0:00.084", "debug", "import", "batch=50 dry_run=false"],
  ["0:00.310", "info", "parser", "Opened members.csv, 1.2 MB"],
  ["0:00.742", "info", "parser", "Read 248 rows"],
  ["0:00.751", "debug", "parser", "Columns: name, email, role, joined"],
  ["0:01.120", "warn", "parser", "Row 57 has no name. Used the email instead."],
  ["0:01.486", "info", "writer", "Created 50 accounts"],
  ["0:01.902", "info", "writer", "Created 100 accounts"],
  [
    "0:02.077",
    "error",
    "writer",
    "Row 131 was skipped. leo@example.com already has an account.",
  ],
  ["0:02.341", "info", "writer", "Created 150 accounts"],
  [
    "0:02.698",
    "warn",
    "roles",
    "The role “Editors” doesn’t exist. Used Members.",
  ],
  ["0:03.014", "info", "writer", "Created 200 accounts"],
  ["0:03.260", "debug", "writer", "Pool: 4 busy, 2 idle"],
  ["0:03.533", "info", "writer", "Created 247 accounts"],
  ["0:03.871", "info", "mail", "Queued 247 welcome emails"],
  ["0:04.006", "info", "import", "Finished, 1 row skipped"],
];

const ENTRIES = LINES.map(
  ([timestamp, level, source, message], id): RunLogEntry => ({
    id,
    level,
    message,
    source,
    timestamp,
  }),
);

const RunLogsPreview = () => {
  const [count, setCount] = useState(ENTRIES.length);
  const isRunning = count < ENTRIES.length;
  const state = isRunning ? "running" : "finished";

  useEffect(() => {
    if (count >= ENTRIES.length) return;
    const timer = setTimeout(() => setCount(count + 1), 450);

    return () => clearTimeout(timer);
  }, [count]);

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardIcon>
          <UploadSimpleIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />}>Member import</CardTitle>
        <CardDescription>
          <SlidingNumber value={count} /> of {ENTRIES.length} steps
        </CardDescription>
        <CardAction>
          <Badge role="status" variant={isRunning ? "info" : "success"}>
            <ValueSwap swapKey={state}>
              {isRunning ? "Running" : "Finished"}
            </ValueSwap>
          </Badge>
        </CardAction>
      </CardHeader>
      <CardPanel>
        <RunLogs
          entries={ENTRIES.slice(0, count)}
          follow={{
            label: "Follow new lines",
            newEntries: lines =>
              `${lines} new ${lines === 1 ? "line" : "lines"}`,
          }}
          labels={{
            clear: "Clear search",
            empty: "No lines yet",
            levels: {
              debug: "Debug",
              info: "Info",
              warn: "Warning",
              error: "Error",
            },
            levelsTitle: "Levels",
            noMatches: "No matching lines",
            search: "Search logs",
            shown: lines => (
              <>
                <SlidingNumber value={lines} /> shown
              </>
            ),
            title: "Member import run",
          }}
        />
      </CardPanel>
      <CardFooter className="justify-end">
        <Button
          disabled={isRunning}
          onClick={() => setCount(1)}
          size="sm"
          variant="outline"
        >
          <PlayIcon aria-hidden weight="duotone" />
          Run again
        </Button>
      </CardFooter>
    </Card>
  );
};

export default RunLogsPreview;
