import {
  PencilLineIcon,
  PlusIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { Input } from "@vitnode/core/components/ui/input";
import {
  SaveStatus,
  type SaveStatusEntry,
} from "@vitnode/core/components/ui/save-status";
import { Switch } from "@vitnode/core/components/ui/switch";
import React from "react";

const LABELS = {
  conflict: "Changed by Noah",
  draft: "Not saved yet",
  failed: "Not saved",
  local: "Saved on this device",
  saved: "Saved",
  saving: "Saving…",
};

const HINTS: Partial<Record<keyof typeof LABELS, string>> = {
  conflict: "Noah saved a newer list. Load it before you add more.",
  failed: "The server didn’t answer. Your list is still here.",
  local: "Your changes are sent once you’re back online.",
};

const SAVE_MS = 1100;

const SaveStatusPreview = () => {
  const [items, setItems] = React.useState([
    "Trail map",
    "First aid kit",
    "Water filter",
  ]);
  const [item, setItem] = React.useState("");
  const [online, setOnline] = React.useState(true);
  const [state, setState] = React.useState<keyof typeof LABELS>("saved");
  const [saves, setSaves] = React.useState<SaveStatusEntry[]>([
    { id: 3, label: "Added Water filter", time: "9:42 AM" },
    { id: 2, label: "Added First aid kit", time: "9:41 AM" },
    { id: 1, label: "Added Trail map", time: "9:38 AM" },
  ]);
  const timer = React.useRef<number>(undefined);

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  const save = (label: string, fails = false) => {
    window.clearTimeout(timer.current);
    setState("saving");
    timer.current = window.setTimeout(() => {
      setState(fails ? "failed" : "saved");
      if (fails) return;
      const time = new Date().toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      });
      setSaves(current => [{ id: Date.now(), label, time }, ...current]);
    }, SAVE_MS);
  };

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Packing list</CardTitle>
        <SaveStatus
          className="col-span-2 justify-self-start"
          hint={HINTS[state]}
          labels={LABELS}
          onRetry={() => save("Sent your changes")}
          saves={saves}
          state={state}
        />
        <CardAction>
          <label className="text-muted-foreground flex items-center gap-2">
            Online
            <Switch
              checked={online}
              onCheckedChange={next => {
                setOnline(next);
                if (next && state === "local") save("Sent your changes");
              }}
            />
          </label>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col gap-1.5">
          {items.map(name => (
            <li key={name}>{name}</li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={event => {
            event.preventDefault();
            const name = item.trim();
            if (!name || items.includes(name)) return;
            setItems([...items, name]);
            setItem("");
            if (online) save(`Added ${name}`);
            else setState("local");
          }}
        >
          <Input
            aria-label="Item to pack"
            onChange={event => {
              setItem(event.target.value);
              if (state === "saved" && event.target.value) setState("draft");
              if (state === "draft" && !event.target.value) setState("saved");
            }}
            placeholder="Add an item"
            value={item}
          />
          <Button
            className="h-9"
            disabled={!item.trim()}
            type="submit"
            variant="outline"
          >
            <PlusIcon aria-hidden />
            Add
          </Button>
        </form>
      </CardContent>
      <CardFooter>
        <Button
          disabled={!online || state === "saving"}
          onClick={() => save("", true)}
          size="sm"
          variant="ghost"
        >
          <WarningIcon aria-hidden weight="duotone" />
          Fail a save
        </Button>
        <Button
          disabled={!online || state === "saving"}
          onClick={() => setState("conflict")}
          size="sm"
          variant="ghost"
        >
          <PencilLineIcon aria-hidden weight="duotone" />
          Edit as Noah
        </Button>
      </CardFooter>
    </Card>
  );
};

export default SaveStatusPreview;
