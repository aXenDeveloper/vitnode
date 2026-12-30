import { BellIcon, ChatCircleIcon, HeartIcon } from "@phosphor-icons/react/ssr";

const COLORS = ["text-foreground", "text-primary", "text-destructive"] as const;

export default function IconsDuotone() {
  return (
    <div className="not-prose grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
      {COLORS.map(color => (
        <figure
          className="bg-card flex flex-col gap-3 rounded-lg border p-4"
          key={color}
        >
          <figcaption className="text-muted-foreground font-mono text-xs">
            {color}
          </figcaption>
          <div className={`flex items-center gap-3 ${color}`}>
            <HeartIcon aria-hidden className="size-6" weight="duotone" />
            <ChatCircleIcon aria-hidden className="size-6" weight="duotone" />
            <BellIcon aria-hidden className="size-6" weight="duotone" />
          </div>
        </figure>
      ))}
    </div>
  );
}
