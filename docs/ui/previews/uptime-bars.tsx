import {
  CheckCircleIcon,
  HeartbeatIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Badge } from "@vitnode/core/components/ui/badge";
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
import {
  UptimeBars,
  type UptimeSample,
} from "@vitnode/core/components/ui/uptime-bars";
import { ValueSwap } from "@vitnode/core/components/ui/value-swap";
import { useState } from "react";

const DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;
const TODAY = Date.UTC(2026, 2, 10);

type Trouble = Record<number, Pick<UptimeSample, "label" | "status">>;

/** `trouble` maps days before today to what went wrong. */
const daysOf = (trouble: Trouble): UptimeSample[] =>
  Array.from({ length: DAYS }, (_, index) => {
    const ago = DAYS - 1 - index;

    return {
      checkedAt: TODAY - ago * DAY,
      ...(trouble[ago] ?? { label: "No incidents", status: "up" }),
    };
  });

const API = daysOf({
  17: { label: "Down for 26 minutes", status: "down" },
  18: { label: "Slow for 2 hours", status: "degraded" },
  61: { label: "Slow for 40 minutes", status: "degraded" },
});

const EMAIL = daysOf({
  9: { label: "Late by 15 minutes", status: "degraded" },
  44: { label: "Late by 1 hour", status: "degraded" },
  45: { label: "Down for 52 minutes", status: "down" },
  46: { label: "Down for 1 hour", status: "down" },
  78: { label: "Late by 20 minutes", status: "degraded" },
});

const SEARCH = {
  33: { label: "Slow for 3 hours", status: "degraded" },
} as const;

const SEARCH_CALM = daysOf(SEARCH);
const SEARCH_SLOW = daysOf({
  ...SEARCH,
  0: { label: "Slow for 12 minutes so far", status: "degraded" },
});

const UptimeBarsPreview = () => {
  const [isSlow, setIsSlow] = useState(true);
  const state = isSlow ? "slow" : "calm";

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardIcon>
          <HeartbeatIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />}>Service status</CardTitle>
        <CardDescription>example.com</CardDescription>
        <CardAction>
          <Badge role="status" variant={isSlow ? "warning" : "success"}>
            <ValueSwap swapKey={state}>
              {isSlow ? "Search is slow" : "Everything works"}
            </ValueSwap>
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        <UptimeBars
          label="Daily status by service"
          precision="day"
          range={["90 days ago", "Today"]}
          services={[
            { id: "api", label: "API", samples: API, uptime: 0.9998 },
            { id: "email", label: "Email", samples: EMAIL, uptime: 0.9991 },
            {
              id: "search",
              label: "Search",
              samples: isSlow ? SEARCH_SLOW : SEARCH_CALM,
              uptime: isSlow ? 0.9985 : 0.9986,
            },
          ]}
          statusLabels={{ up: "Up", degraded: "Slow", down: "Down" }}
        />
      </CardContent>
      <CardFooter className="justify-end">
        <Button onClick={() => setIsSlow(!isSlow)} size="sm" variant="outline">
          <ActionSwapIcon value={state}>
            {isSlow ? (
              <CheckCircleIcon aria-hidden weight="duotone" />
            ) : (
              <WarningIcon aria-hidden weight="duotone" />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={state}>
            {isSlow ? "Resolve incident" : "Report slow search"}
          </ActionSwapText>
        </Button>
      </CardFooter>
    </Card>
  );
};

export default UptimeBarsPreview;
