import { PaperPlaneTiltIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { Label } from "@vitnode/core/components/ui/label";
import { useId, useRef, useState } from "react";

import type { Scenario } from "./comparison";

import { Comparison } from "./comparison";

const Composer = ({ improved }: Scenario) => {
  const id = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("Welcome");
  const [body, setBody] = useState("Share your first project with the group.");
  const [failed, setFailed] = useState(false);
  const [published, setPublished] = useState("");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={event => {
        event.preventDefault();
        if (title.trim().toLowerCase() === "welcome") {
          setFailed(true);
          if (improved) titleRef.current?.focus();
          else setBody("");
          return;
        }
        setPublished(title.trim());
      }}
    >
      {published ? (
        <div role="status">Published “{published}” in this example.</div>
      ) : (
        <>
          <Label htmlFor={id}>Topic title</Label>
          <Input
            required
            pattern=".*\S.*"
            ref={titleRef}
            id={id}
            value={title}
            aria-invalid={failed}
            aria-describedby={failed ? id + "error" : undefined}
            onChange={event => {
              setTitle(event.target.value);
              setFailed(false);
            }}
          />
          {failed && improved && (
            <span id={id + "error"} role="alert">
              A topic already uses this title. Choose a different title.
            </span>
          )}
          <Label htmlFor={id + "body"}>Message</Label>
          <Input
            required
            pattern=".*\S.*"
            id={id + "body"}
            value={body}
            onChange={event => setBody(event.target.value)}
          />
          {failed && !improved && (
            <span id={id + "error"} role="alert">
              Could not publish.
            </span>
          )}
          <Button type="submit" className="self-start">
            <PaperPlaneTiltIcon aria-hidden weight="duotone" />
            Publish topic
          </Button>
        </>
      )}
    </form>
  );
};

export default function PatternPreview() {
  return (
    <Comparison
      example={Composer}
      task="Publish the draft. The title “Welcome” is already taken."
      before="The message disappears after a rejected title. Use sample text only."
      after="The message survives. Focus returns to the title so you can rename the topic and retry."
    />
  );
}
