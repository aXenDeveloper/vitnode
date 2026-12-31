import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { Label } from "@vitnode/core/components/ui/label";
import { useId, useState } from "react";

import type { Scenario } from "./comparison";

import { Comparison } from "./comparison";

const tickets = [
  "Change email",
  "Refund for a course",
  "Reset password",
  "Refund for a renewal",
];
const Inbox = ({ improved }: Scenario) => {
  const id = useId();
  const [query, setQuery] = useState("");
  const [lastOpened, setLastOpened] = useState("");
  const [ticket, setTicket] = useState("");
  const matches = tickets.filter(name =>
    name.toLowerCase().includes(query.toLowerCase().trim()),
  );
  if (ticket)
    return (
      <>
        <Button
          type="button"
          className="self-start"
          variant="outline"
          autoFocus
          onClick={() => {
            if (improved) setLastOpened(ticket);
            else setQuery("");
            setTicket("");
          }}
        >
          <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
          Back to tickets
        </Button>
        <strong>{ticket}</strong>
        <span>Awaiting a reply from support</span>
      </>
    );

  return (
    <>
      <Label htmlFor={id}>Find tickets</Label>
      <Input
        type="search"
        id={id}
        value={query}
        onChange={event => {
          setLastOpened("");
          setQuery(event.target.value);
        }}
      />
      {matches.map(name => (
        <Button
          autoFocus={name === lastOpened}
          key={name}
          type="button"
          variant="outline"
          className="h-auto min-h-11 justify-start whitespace-normal"
          onClick={() => setTicket(name)}
        >
          <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
          {name}
        </Button>
      ))}
      {!matches.length && (
        <div role="status">No tickets match. Try “refund”.</div>
      )}
    </>
  );
};

export default function PatternPreview() {
  return (
    <Comparison
      example={Inbox}
      task="Search for “refund”, open a ticket and go back."
      before="Going back clears the search. Find the same two tickets again."
      after="Both matching tickets remain available. Open the next one without retyping the query."
    />
  );
}
