import { CalendarDotsIcon } from "@phosphor-icons/react/ssr";
import {
  Card,
  CardFooter,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { InlineEdit } from "@vitnode/core/components/ui/inline-edit";
import React from "react";

const SAVE_MS = 900;

const FIELDS = [
  { id: "host", label: "Host", edit: "Edit host" },
  { id: "email", label: "Contact email", edit: "Edit contact email" },
  { id: "places", label: "Places", edit: "Edit places" },
  { id: "date", label: "Date", edit: "Edit date" },
] as const;

const InlineEditPreview = () => {
  const [event, setEvent] = React.useState({
    date: "Mar 21, 2027",
    email: "maya@example.com",
    host: "Maya Chen",
    places: "48",
    title: "Spring hike, lake loop",
  });

  const save = async (id: keyof typeof event, next: string) => {
    await new Promise(resolve => window.setTimeout(resolve, SAVE_MS));
    setEvent(current => ({ ...current, [id]: next }));

    return true;
  };

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardIcon>
          <CalendarDotsIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle>Weekend Hikers event</CardTitle>
      </CardHeader>
      <CardPanel>
        <div className="p-4">
          <InlineEdit
            className="text-xl leading-snug font-semibold"
            label="Edit event title"
            minLength={3}
            onSave={async next => await save("title", next)}
            value={event.title}
          >
            {title => <h3>{title}</h3>}
          </InlineEdit>
        </div>
        <dl className="flex flex-col gap-5 p-4 sm:gap-4">
          {FIELDS.map(({ edit, id, label }) => (
            <div
              className="grid gap-2 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-3"
              key={id}
            >
              <dt className="text-muted-foreground">{label}</dt>
              <dd>
                <InlineEdit
                  inputMode={id === "places" ? "numeric" : undefined}
                  label={edit}
                  onSave={next =>
                    id === "places" && !/^\d+$/u.test(next)
                      ? "Enter a whole number, like 48."
                      : save(id, next)
                  }
                  type={id === "email" ? "email" : "text"}
                  value={event[id]}
                />
              </dd>
            </div>
          ))}
        </dl>
      </CardPanel>
      <CardFooter>Click a value to change it</CardFooter>
    </Card>
  );
};

export default InlineEditPreview;
