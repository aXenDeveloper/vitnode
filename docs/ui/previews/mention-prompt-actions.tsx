import {
  ScissorsIcon,
  ChatCircleTextIcon,
  CheckCircleIcon,
  MagicWandIcon,
  SparkleIcon,
} from "@phosphor-icons/react/ssr";
import { MentionPrompt } from "@vitnode/core/components/ui/mention-prompt";
import { usePointerGlide } from "@vitnode/core/components/ui/use-pointer-glide";
import React from "react";

const ACTIONS = [
  { icon: MagicWandIcon, label: "Improve writing" },
  { icon: CheckCircleIcon, label: "Fix spelling and grammar" },
  { icon: ScissorsIcon, label: "Make shorter" },
];

const MentionPromptActionsPreview = () => {
  const id = React.useId();
  const list = React.useRef<HTMLDivElement>(null);
  const glide = usePointerGlide(list);
  const [active, setActive] = React.useState(0);
  const [chosen, setChosen] = React.useState("");
  const [prompt, setPrompt] = React.useState("");
  const query = prompt.trim();
  const matches = ACTIONS.filter(action =>
    action.label.toLowerCase().includes(query.toLowerCase()),
  );
  const items = matches.length
    ? matches
    : [{ icon: ChatCircleTextIcon, label: `Ask “${query}”` }];
  const index = Math.min(active, items.length - 1);

  const run = (label: string) => {
    setChosen(label);
    setPrompt("");
    setActive(0);
  };

  return (
    <div className="not-prose flex min-h-60 w-full flex-col gap-3">
      <div className="bg-popover text-popover-foreground overflow-hidden rounded-xl border shadow-md">
        <MentionPrompt
          emptyLabel="No matching people"
          fallbackActiveId={`${id}-${index}`}
          fallbackListId={id}
          icon={
            <SparkleIcon
              aria-hidden
              className="text-primary size-4 shrink-0"
              weight="duotone"
            />
          }
          label="Edit the selected text"
          onKeyDown={event => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((index + step + items.length) % items.length);
          }}
          onSubmit={() => run(items[index].label)}
          onValueChange={value => {
            setPrompt(value);
            setActive(0);
          }}
          placeholder="Choose an action or ask"
          suggestions={[
            { label: "Ada", trigger: "@" },
            { label: "Maya Chen", trigger: "@" },
          ]}
          value={prompt}
        >
          <div
            aria-label="Actions"
            className="isolate border-t p-1.5"
            id={id}
            ref={list}
            role="listbox"
          >
            {items.map((item, position) => (
              <div
                aria-selected={position === index}
                className="aria-selected:text-accent-foreground relative flex h-10 cursor-default items-center gap-2.5 rounded-md px-2.5 text-sm select-none pointer-coarse:h-11"
                id={`${id}-${position}`}
                key={item.label}
                onClick={() => run(item.label)}
                onMouseDown={event => event.preventDefault()}
                onMouseMove={() => {
                  if (position === index) return;
                  glide.leave();
                  setActive(position);
                }}
                role="option"
              >
                {position === index && (
                  <span
                    aria-hidden
                    className="bg-accent absolute inset-0 -z-10 origin-top rounded-md"
                    data-glide
                  />
                )}
                <item.icon
                  aria-hidden
                  className="text-muted-foreground size-4 shrink-0"
                  weight="duotone"
                />
                <span className="truncate">{item.label}</span>
              </div>
            ))}
          </div>
        </MentionPrompt>
      </div>
      <output className="text-muted-foreground px-1 text-sm wrap-anywhere">
        {chosen ? `Last choice: ${chosen}` : "No action chosen yet"}
      </output>
    </div>
  );
};

export default MentionPromptActionsPreview;
