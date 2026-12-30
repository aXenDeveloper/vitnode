import {
  ChangeSummary,
  type MetricChange,
} from "@vitnode/core/components/ui/change-summary";

const changes = [
  { label: "Active members", change: "Up 6.1% to 18,240", tone: "good" },
  {
    label: "First reply time",
    change: "Down from 42 to 28 min",
    tone: "good",
    direction: "down",
  },
  { label: "Solved topics", change: "Steady at 84%", tone: "neutral" },
  {
    label: "Open reports",
    change: "Up from 9 to 14",
    tone: "bad",
    direction: "up",
  },
] satisfies MetricChange[];

const ChangeSummaryExample = () => (
  <ChangeSummary
    changes={changes}
    className="not-prose w-full max-w-120"
    period="This week"
  />
);

export default ChangeSummaryExample;
