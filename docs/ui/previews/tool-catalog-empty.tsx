import { PlugsConnectedIcon, PlugsIcon } from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardHeader,
  CardContent,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { ToolCatalog } from "@vitnode/core/components/ui/tool-catalog";
import React from "react";

const CALENDAR_TOOLS = [
  {
    description: "List community events between two dates.",
    inputs: [
      { name: "from", required: true },
      { name: "to", required: true },
    ],
    name: "list_events",
  },
  {
    description: "Read one event with its place and host.",
    inputs: [{ name: "eventId", required: true }],
    name: "read_event",
  },
];

const ToolCatalogEmpty = () => {
  const [added, setAdded] = React.useState(false);
  const action = added ? "remove" : "add";

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Events agent</CardTitle>
        <CardAction>
          <Button onClick={() => setAdded(!added)} size="sm" variant="outline">
            <ActionSwapIcon value={action}>
              {added ? (
                <PlugsIcon aria-hidden weight="duotone" />
              ) : (
                <PlugsConnectedIcon aria-hidden weight="duotone" />
              )}
            </ActionSwapIcon>
            <ActionSwapText value={action}>
              {added ? "Remove sample tools" : "Add sample tools"}
            </ActionSwapText>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ToolCatalog
          labels={{
            empty: "This agent has no tools yet",
            noInputs: "This tool takes no inputs.",
            noMatches: "No tools match your search",
            required: "Required",
            search: "Search tools",
          }}
          tools={added ? CALENDAR_TOOLS : []}
        />
      </CardContent>
    </Card>
  );
};

export default ToolCatalogEmpty;
