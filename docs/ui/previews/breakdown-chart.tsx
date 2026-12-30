import {
  ChatCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  EnvelopeIcon,
  GlobeIcon,
  TrayIcon,
  UserCircleIcon,
} from "@phosphor-icons/react/ssr";
import { BreakdownChart } from "@vitnode/core/components/ui/breakdown-chart";

const dimensions = [
  {
    key: "status",
    label: "Status",
    values: [
      { value: "new", label: "New", icon: TrayIcon },
      {
        value: "assigned",
        label: "Assigned",
        icon: UserCircleIcon,
        color: "var(--chart-3)",
      },
      {
        value: "waiting",
        label: "Waiting",
        icon: ClockIcon,
        color: "var(--chart-2)",
      },
      { value: "resolved", label: "Resolved", icon: CheckCircleIcon },
    ],
  },
  {
    key: "priority",
    label: "Priority",
    values: [
      { value: "urgent", label: "Urgent", color: "var(--chart-5)" },
      { value: "high", label: "High", color: "var(--chart-2)" },
      { value: "normal", label: "Normal", color: "var(--chart-1)" },
      { value: "low", label: "Low", color: "var(--chart-3)" },
    ],
  },
  {
    key: "channel",
    label: "Channel",
    values: [
      { value: "email", label: "Email", icon: EnvelopeIcon },
      { value: "chat", label: "Chat", icon: ChatCircleIcon },
      { value: "web", label: "Web", icon: GlobeIcon },
    ],
  },
];

const records = [
  {
    status: "new",
    priority: "urgent",
    channel: "chat",
    tickets: 3,
    replies: 0,
  },
  { status: "new", priority: "high", channel: "email", tickets: 9, replies: 0 },
  {
    status: "new",
    priority: "normal",
    channel: "web",
    tickets: 19,
    replies: 0,
  },
  { status: "new", priority: "low", channel: "email", tickets: 7, replies: 0 },
  {
    status: "assigned",
    priority: "urgent",
    channel: "email",
    tickets: 6,
    replies: 24,
  },
  {
    status: "assigned",
    priority: "high",
    channel: "web",
    tickets: 13,
    replies: 32,
  },
  {
    status: "assigned",
    priority: "normal",
    channel: "chat",
    tickets: 22,
    replies: 61,
  },
  {
    status: "assigned",
    priority: "low",
    channel: "web",
    tickets: 11,
    replies: 13,
  },
  {
    status: "waiting",
    priority: "high",
    channel: "chat",
    tickets: 4,
    replies: 18,
  },
  {
    status: "waiting",
    priority: "normal",
    channel: "email",
    tickets: 14,
    replies: 45,
  },
  {
    status: "waiting",
    priority: "low",
    channel: "web",
    tickets: 5,
    replies: 9,
  },
  {
    status: "resolved",
    priority: "urgent",
    channel: "chat",
    tickets: 9,
    replies: 51,
  },
  {
    status: "resolved",
    priority: "high",
    channel: "email",
    tickets: 17,
    replies: 52,
  },
  {
    status: "resolved",
    priority: "normal",
    channel: "web",
    tickets: 43,
    replies: 86,
  },
  {
    status: "resolved",
    priority: "low",
    channel: "email",
    tickets: 25,
    replies: 29,
  },
];

const BreakdownChartExample = () => (
  <BreakdownChart
    className="not-prose max-w-xl"
    dimensions={dimensions}
    labels={{
      measure: "Measure",
      slice: "Slice",
      segment: "Segment",
      none: "None",
    }}
    measures={[
      { key: "tickets", label: "Tickets", field: "tickets", unit: "tickets" },
      { key: "replies", label: "Replies", field: "replies", unit: "replies" },
    ]}
    records={records}
    title="Support this week"
  />
);

export default BreakdownChartExample;
