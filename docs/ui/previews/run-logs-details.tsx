import { FileMagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vitnode/core/components/ui/dialog";
import { RunLogs } from "@vitnode/core/components/ui/run-logs";
import { StackTrace } from "@vitnode/core/components/ui/stack-trace";

const TRACE = [
  "TypeError: Cannot read properties of undefined (reading 'slug')",
  "    at buildEntry (/app/src/sitemap/entry.ts:18:24)",
  "    at buildSitemap (/app/src/sitemap/build.ts:42:11)",
  "    at runJob (/app/src/queue/worker.ts:77:5)",
].join("\n");

const DetailsButton = () => (
  <Dialog>
    <DialogTrigger
      render={
        <Button
          aria-label="Open the stack trace"
          size="icon-sm"
          variant="ghost"
        >
          <FileMagnifyingGlassIcon aria-hidden weight="duotone" />
        </Button>
      }
    />
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Sitemap build failed</DialogTitle>
        <DialogDescription>Logged by sitemap at 12:30:05.</DialogDescription>
      </DialogHeader>
      <StackTrace
        labels={{
          copy: "Copy trace",
          fullLog: "Full log",
          library: (count, names) => `${count} in ${names}`,
          line: line => `line ${line}`,
          steps: "Steps",
          summary: (steps, own) => `${steps} steps, ${own} in your files`,
          title: "Error",
        }}
        value={TRACE}
      />
    </DialogContent>
  </Dialog>
);

const RunLogsDetailsPreview = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Sitemap build</CardTitle>
    </CardHeader>
    <CardPanel>
      <RunLogs
        entries={[
          {
            id: 1,
            level: "info",
            message: "Collected 312 public pages",
            source: "sitemap",
            timestamp: "12:30:04",
          },
          {
            actions: <DetailsButton />,
            id: 2,
            level: "error",
            message: "A page has no category. The sitemap wasn’t updated.",
            source: "sitemap",
            timestamp: "12:30:05",
          },
        ]}
        labels={{
          clear: "Clear search",
          empty: "No lines yet",
          levels: { info: "Info", error: "Error" },
          levelsTitle: "Levels",
          noMatches: "No matching lines",
          search: "Search logs",
          shown: lines => `${lines} shown`,
          title: "Sitemap build run",
        }}
      />
    </CardPanel>
  </Card>
);

export default RunLogsDetailsPreview;
