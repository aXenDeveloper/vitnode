import { JsonDiff } from "@vitnode/core/components/ui/json-diff";

const JsonDiffListsPreview = () => (
  <JsonDiff
    after={{
      "allowed-hosts": ["example.com", "cdn.example.com"],
      roles: [
        { canPublish: true, name: "Editors" },
        { canPublish: false, name: "Writers" },
        { canPublish: false, name: "Guests" },
      ],
    }}
    before={{
      "allowed-hosts": ["example.com"],
      roles: [
        { canPublish: true, name: "Editors" },
        { canPublish: true, name: "Writers" },
      ],
    }}
    className="not-prose w-full"
    labels={{
      added: "is new.",
      after: "Version 8",
      before: "Version 7",
      changed: (before, after) => `was ${before} and is ${after} now.`,
      edited: "has a new value.",
      empty: "Both versions match",
      missing: "Not here",
      more: count => `… ${count} more`,
      removed: "is gone.",
      retyped: (before, after) => `was ${before} and is ${after} now.`,
      title: count => `${count} changes`,
    }}
  />
);

export default JsonDiffListsPreview;
