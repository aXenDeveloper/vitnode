import { ArrowUpRightIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vitnode/core/components/ui/dialog";
import { ToolActivity } from "@vitnode/core/components/ui/tool-activity";

const days = Array.from({ length: 14 }, (_, index) => String(index + 14));
const tools = [
  {
    name: "Web search",
    calls: [24, 87, 30, 52, 18, 3, 0, 46, 52, 30, 14, 65, 12, 48],
  },
  {
    name: "Read page",
    calls: [55, 37, 22, 46, 28, 12, 0, 19, 53, 14, 37, 21, 43, 12],
  },
  {
    name: "Search files",
    calls: [14, 18, 0, 28, 47, 0, 0, 16, 29, 11, 0, 18, 3, 26],
  },
  { name: "Run query", calls: [4, 0, 8, 24, 0, 5, 0, 8, 2, 1, 21, 15, 2, 4] },
  { name: "Save source", calls: [0, 2, 8, 3, 15, 2, 0, 0, 7, 0, 3, 9, 0, 11] },
];

const ToolActivityDemo = () => (
  <ToolActivity
    action={
      <Dialog>
        <DialogTrigger
          render={
            <Button size="sm" variant="outline">
              <ArrowUpRightIcon aria-hidden />
              View calls
            </Button>
          }
        />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Research agent calls</DialogTitle>
            <DialogDescription>
              Calls by tool from May 14 to May 27.
            </DialogDescription>
          </DialogHeader>
          <dl className="divide-y">
            {tools.map(tool => (
              <div className="flex justify-between py-2" key={tool.name}>
                <dt>{tool.name}</dt>
                <dd className="font-medium tabular-nums">
                  {tool.calls.reduce((sum, count) => sum + count, 0)}
                </dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    }
    className="not-prose mx-auto max-w-lg"
    days={days}
    summary="14 days · 5 tools"
    title="Research agent activity"
    today="Today"
    tools={tools}
    unit="calls"
  />
);

export default ToolActivityDemo;
