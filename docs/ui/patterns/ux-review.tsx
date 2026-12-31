import { ArrowCounterClockwiseIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { Label } from "@vitnode/core/components/ui/label";
import { useId, useState } from "react";

import type { Scenario } from "./comparison";

import { Comparison } from "./comparison";

const records = ["Getting started", "Planning the spring community meetup and collecting accessibility requests from participants", "Release notes"];
const Search = ({improved}: Scenario) => {
  const id = useId();
  const [query, setQuery] = useState("archive");
  const [failed, setFailed] = useState(false);
  const matches = records.filter(name => name.toLowerCase().includes(query.toLowerCase().trim()));
  return <>
    <Label htmlFor={id}>Search articles</Label>
    <Input type="search" id={id} value={query} onChange={event => setQuery(event.target.value)} />
    {failed && improved && <div role="alert" className="flex flex-wrap items-center gap-3">
      Refresh failed. Showing saved results.
      <Button type="button" variant="outline" onClick={() => setFailed(false)}>
        <ArrowCounterClockwiseIcon aria-hidden />Retry
      </Button>
    </div>}
    <div role="status" className="grid gap-3">
      {failed && !improved ? "No articles." : matches.length ? matches.map(name => <div key={name}>{name}</div>) : improved ? <>
        <span>No articles match “{query}”.</span>
        <Button type="button" variant="outline" className="justify-self-start" onClick={() => setQuery("")}><MagnifyingGlassIcon aria-hidden weight="duotone" />Clear search</Button>
      </> : "No articles."}
    </div>
    <Button type="button" className="self-start" variant="outline" disabled={failed} onClick={() => setFailed(true)}>
      <ArrowCounterClockwiseIcon aria-hidden />Simulate failed refresh
    </Button>
  </>;
};

export default function PatternPreview() {
  return <Comparison example={Search} task="Clear the search, then simulate a failed refresh." before="An empty search and a failed refresh give the same answer. Reset to start over." after="Clear the query to recover results. A failed refresh keeps them readable while you retry." />;
}
