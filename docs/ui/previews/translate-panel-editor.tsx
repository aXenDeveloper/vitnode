import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { TranslatePanel } from "@vitnode/core/components/ui/translate-panel";
import { ValueSwap } from "@vitnode/core/components/ui/value-swap";
import React from "react";

const SOURCE =
  "Replies are now sorted by votes. To read a topic in the order it was written, open the sort menu and choose Oldest first. Your choice is remembered on this device.";
const TRANSLATION =
  "Odpowiedzi są teraz sortowane według głosów. Aby czytać temat w kolejności pisania, otwórz menu sortowania i wybierz Od najstarszych.";

const TranslatePanelEditor = () => {
  const [text, setText] = React.useState(TRANSLATION);
  const [reviewed, setReviewed] = React.useState(false);
  const action = reviewed ? "reopen" : "review";

  return (
    <TranslatePanel
      card
      className="not-prose w-full"
      hideSourceLabel="Hide English source"
      showSourceLabel="Show English source"
      source={{
        content: <p>{SOURCE}</p>,
        label: "English",
        locale: "en",
        preview: SOURCE,
      }}
      status={
        <ValueSwap swapKey={action}>
          {reviewed ? (
            <Badge variant="success">Up to date</Badge>
          ) : (
            <Badge variant="warning">Source changed</Badge>
          )}
        </ValueSwap>
      }
      target={{ label: "Polish", locale: "pl" }}
      targetFooter={
        <Button
          onClick={() => setReviewed(!reviewed)}
          size="sm"
          variant="outline"
        >
          <ActionSwapIcon value={action}>
            {reviewed ? (
              <ArrowCounterClockwiseIcon aria-hidden />
            ) : (
              <CheckCircleIcon aria-hidden weight="duotone" />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={action}>
            {reviewed ? "Reopen review" : "Mark as reviewed"}
          </ActionSwapText>
        </Button>
      }
    >
      <Textarea
        aria-label="Polish translation"
        maxRows={12}
        minRows={5}
        onChange={event => setText(event.currentTarget.value)}
        value={text}
      />
    </TranslatePanel>
  );
};

export default TranslatePanelEditor;
