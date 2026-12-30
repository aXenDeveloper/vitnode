import { Badge } from "@vitnode/core/components/ui/badge";

export default function BadgeCounterExample() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-2">
      <Badge aria-label="8 drafts" count={8} variant="secondary" />
      <Badge
        aria-label="32 open reports"
        count={32}
        max={20}
        variant="warning"
      />
      <Badge aria-label="128 unread messages" count={128} />
    </div>
  );
}
