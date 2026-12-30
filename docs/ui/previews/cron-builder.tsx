import { FloppyDiskIcon, NewspaperIcon } from "@phosphor-icons/react/ssr";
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
import { CopyButton } from "@vitnode/core/components/ui/copy-button";
import { CronBuilder } from "@vitnode/core/components/ui/cron-builder";
import { ValueSwap } from "@vitnode/core/components/ui/value-swap";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import { useState } from "react";

const PRESETS = [
  { label: "Weekdays", value: "*/20 8-15 * * 1-5" },
  { label: "Nightly", value: "30 2 * * *" },
  { label: "Weekly", value: "0 7 * * 1" },
  { label: "Monthly", value: "0 6 1 * *" },
];

const CronBuilderPreview = () => {
  const [saved, setSaved] = useState(PRESETS[0].value);
  const [draft, setDraft] = useState<null | string>(saved);

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardIcon>
          <NewspaperIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />}>Member digest</CardTitle>
        <CardDescription>Choose when it goes out</CardDescription>
        <CardAction>
          <CopyButton content={draft ?? ""} disabled={!draft} size="sm" />
        </CardAction>
      </CardHeader>
      <CardContent>
        <RouteMessages inherit namespaces={["admin.advanced.cron"]}>
          <CronBuilder
            defaultValue={PRESETS[0].value}
            onValueChange={setDraft}
            presets={PRESETS}
            timeZone="UTC"
          />
        </RouteMessages>
      </CardContent>
      <CardFooter className="justify-between">
        <span className="flex items-center gap-1" role="status">
          Saved:
          <ValueSwap className="text-foreground font-mono" swapKey={saved}>
            {saved}
          </ValueSwap>
        </span>
        <Button
          disabled={!draft || draft === saved}
          onClick={() => setSaved(draft ?? saved)}
          size="sm"
        >
          <FloppyDiskIcon aria-hidden weight="duotone" />
          Save schedule
        </Button>
      </CardFooter>
    </Card>
  );
};

export default CronBuilderPreview;
