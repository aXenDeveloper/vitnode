import {
  ArticleIcon,
  ArrowCounterClockwiseIcon,
  BroomIcon,
  ChatsCircleIcon,
  ClockIcon,
  EnvelopeSimpleIcon,
  FileTextIcon,
  RobotIcon,
  TagIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import {
  AgentPermissions,
  AgentPermissionsDecision,
} from "@vitnode/core/components/ui/agent-permissions";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vitnode/core/components/ui/select";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { ValueSwap } from "@vitnode/core/components/ui/value-swap";
import { cn } from "cn";
import React from "react";

const GROUPS = [
  {
    id: "read",
    label: "Read",
    permissions: [
      {
        icon: <ArticleIcon weight="duotone" />,
        id: "articles",
        label: "Read published articles",
      },
      {
        icon: <ChatsCircleIcon weight="duotone" />,
        id: "topics",
        label: "Read forum topics",
      },
    ],
  },
  {
    id: "write",
    label: "Write",
    permissions: [
      {
        icon: <FileTextIcon weight="duotone" />,
        id: "drafts",
        label: "Create article drafts",
      },
      {
        icon: <TagIcon weight="duotone" />,
        id: "tags",
        label: "Change topic tags",
      },
    ],
  },
  {
    id: "act",
    label: "Act for you",
    permissions: [
      {
        icon: <EnvelopeSimpleIcon weight="duotone" />,
        id: "newsletter",
        label: "Send the newsletter",
        note: "Needs approval each time",
      },
      {
        icon: <BroomIcon weight="duotone" />,
        id: "hide",
        label: "Hide reported posts",
        note: "Needs approval each time",
      },
    ],
  },
];

const TOTAL = GROUPS.flatMap(group => group.permissions).length;
const START = ["articles", "topics", "drafts"];
const PERIODS = {
  day: "1 day",
  hour: "1 hour",
  revoked: "Until revoked",
};

const isPeriod = (value: unknown): value is keyof typeof PERIODS =>
  typeof value === "string" && value in PERIODS;

const AgentPermissionsPreview = () => {
  const [granted, setGranted] = React.useState(START);
  const [period, setPeriod] = React.useState<keyof typeof PERIODS>("day");
  const [status, setStatus] = React.useState<"allowed" | "denied" | "pending">(
    "pending",
  );
  const decided = status !== "pending";
  const length =
    period === "revoked" ? "until revoked" : `for ${PERIODS[period]}`;

  return (
    <div className="not-prose flex w-full flex-col items-center gap-3">
      <Card className="w-full" variant="secondary">
        <CardHeader>
          <CardTitle render={<h3 />}>Allow Newsletter agent to…</CardTitle>
          <CardDescription>Asked by Maya Lindqvist</CardDescription>
          <CardAction
            aria-hidden
            className="flex-nowrap gap-0 [&_svg]:size-4.5"
          >
            <span className="bg-primary/10 text-primary grid size-9 place-items-center rounded-lg">
              <RobotIcon weight="duotone" />
            </span>
            <span className="bg-foreground/20 relative h-0.5 w-6 overflow-hidden">
              <span
                className={cn(
                  "bg-success ease-fluid absolute inset-0 origin-left transition-transform duration-300 motion-reduce:transition-none rtl:origin-right",
                  status !== "allowed" && "scale-x-0",
                )}
              />
            </span>
            <span className="bg-card grid size-9 place-items-center rounded-lg border">
              <UsersThreeIcon weight="duotone" />
            </span>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <AgentPermissions
            disabled={decided}
            groups={GROUPS}
            labels={{
              count: (on, total) => (
                <>
                  {on} of {total}
                </>
              ),
            }}
            onValueChange={setGranted}
            value={granted}
          />
          <div className="flex items-center justify-between gap-3">
            <span
              className="text-muted-foreground flex items-center gap-2"
              id="agent-access-period"
            >
              <ClockIcon aria-hidden className="size-4" weight="duotone" />
              Access lasts
            </span>
            <Select
              disabled={decided}
              items={PERIODS}
              onValueChange={(next: unknown) => {
                if (isPeriod(next)) setPeriod(next);
              }}
              value={period}
            >
              <SelectTrigger
                aria-labelledby="agent-access-period"
                className="w-fit"
                size="sm"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PERIODS).map(([id, label]) => (
                  <SelectItem key={id} value={id}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
        <CardFooter>
          <AgentPermissionsDecision
            allowDisabled={granted.length === 0}
            labels={{ allow: "Allow", deny: "Deny" }}
            onAllow={() => setStatus("allowed")}
            onDeny={() => setStatus("denied")}
            result={
              status === "denied"
                ? "Denied. The agent can’t open this site."
                : `Allowed ${granted.length} of ${TOTAL}, ${length}`
            }
            status={status}
            summary={
              <span className="flex flex-wrap items-center gap-x-1">
                <span className="inline-flex items-center gap-1">
                  <SlidingNumber value={granted.length} /> of {TOTAL} allowed,
                </span>
                <ValueSwap swapKey={period}>{length}</ValueSwap>
              </span>
            }
          />
        </CardFooter>
      </Card>
      <Button
        disabled={!decided}
        onClick={() => setStatus("pending")}
        size="sm"
        variant="ghost"
      >
        <ArrowCounterClockwiseIcon aria-hidden />
        Ask again
      </Button>
    </div>
  );
};

export default AgentPermissionsPreview;
