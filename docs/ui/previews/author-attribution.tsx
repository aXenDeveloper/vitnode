import { AuthorAttribution } from "@vitnode/core/components/author-attribution";

const attributions = [
  { name: "Kasia", type: "guest" },
  { type: "deleted" },
  { type: "anonymous" },
  { type: "unknown" },
] as const;

export default function AuthorAttributionExample() {
  return (
    <div className="not-prose flex flex-col items-start gap-3 text-sm">
      {attributions.map(attribution => (
        <AuthorAttribution attribution={attribution} key={attribution.type} />
      ))}
    </div>
  );
}
