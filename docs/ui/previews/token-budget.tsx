import { CoinsIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@vitnode/core/components/ui/tabs";
import { TokenBudget } from "@vitnode/core/components/ui/token-budget";
import React from "react";

const DAY = 19;
const DAYS_IN_MONTH = 31;
const BUDGET = 40_000_000;

const AGENTS = [
  { limit: 14, name: "Forum helper", team: "Support", value: 12.4 },
  { limit: 6, name: "Spam filter", team: "Moderation", value: 6.7 },
  { limit: 8, name: "Topic summaries", team: "Community", value: 5.1 },
  { limit: 6, name: "Translations", team: "Content", value: 3.8 },
  { limit: 4, name: "Newsletter drafts", team: "Content", value: 1.6 },
];

const TokenBudgetPreview = () => {
  const [view, setView] = React.useState<"agents" | "teams">("agents");
  const [alertAt, setAlertAt] = React.useState(0.8);
  const [added, setAdded] = React.useState(0);

  const agents = AGENTS.map(agent => ({
    detail: agent.team,
    id: agent.name,
    limit: agent.limit * 1_000_000,
    name: agent.name,
    value:
      Math.round(agent.value * 1_000_000) +
      (agent.name === "Translations" ? added * 1_200_000 : 0),
  }));
  const teams = [...new Set(AGENTS.map(agent => agent.team))].map(team => {
    const members = agents.filter(agent => agent.detail === team);

    return {
      detail: members.length > 1 ? `${members.length} agents` : members[0].name,
      id: team,
      limit: members.reduce((sum, agent) => sum + agent.limit, 0),
      name: team,
      value: members.reduce((sum, agent) => sum + agent.value, 0),
    };
  });
  const used = agents.reduce((sum, agent) => sum + agent.value, 0);

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardIcon>
          <CoinsIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />}>Token budget</CardTitle>
        <CardDescription>
          March, day {DAY} of {DAYS_IN_MONTH}
        </CardDescription>
        {/* Too narrow for both: the tabs move under the title. */}
        <CardAction className="@max-3xs/card-header:col-span-full! @max-3xs/card-header:col-start-1! @max-3xs/card-header:row-start-3! @max-3xs/card-header:row-end-4! @max-3xs/card-header:justify-self-start! @max-3xs/card-header:pt-2">
          <Tabs
            onValueChange={(next: unknown) => {
              if (next === "agents" || next === "teams") setView(next);
            }}
            value={view}
          >
            <TabsList aria-label="Group tokens by">
              <TabsTrigger value="agents">Agents</TabsTrigger>
              <TabsTrigger value="teams">Teams</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>
      <CardContent>
        <TokenBudget
          alertAt={alertAt}
          budget={BUDGET}
          items={view === "agents" ? agents : teams}
          labels={{
            alert: "Alert at",
            budget: budget => `of ${budget} tokens`,
            over: "Over",
            pace: (projected, over) =>
              over
                ? `On pace for ${projected} by month end, ${over} over`
                : `On pace for ${projected} by month end`,
            status: ({ over, past }) => `${past} past it, ${over} over`,
            total: "Tokens used this month",
            used: percent => <>{percent} used</>,
          }}
          onAlertAtChange={setAlertAt}
          projected={Math.round((used / DAY) * DAYS_IN_MONTH)}
        />
      </CardContent>
      <CardFooter className="justify-between">
        <span>Sample usage</span>
        <Button
          className="ms-auto"
          disabled={added === 3}
          onClick={() => setAdded(added + 1)}
          size="sm"
          variant="ghost"
        >
          <PlusIcon aria-hidden />
          Translate 100 topics
        </Button>
      </CardFooter>
    </Card>
  );
};

export default TokenBudgetPreview;
