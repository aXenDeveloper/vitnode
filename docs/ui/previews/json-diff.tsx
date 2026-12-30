import { JsonDiff } from "@vitnode/core/components/ui/json-diff";

const OLD_RESPONSE = {
  id: "evt_2041",
  title: "Harbour walk",
  venue: "Pier 4",
  capacity: 40,
  host: { avatar: null, name: "Mara Lindqvist" },
  tags: ["outdoor", "free"],
  notes: "Bring a jacket",
  published: false,
};

const NEW_RESPONSE = {
  id: "evt_2041",
  slug: "harbour-walk",
  title: "Harbour walk",
  capacity: { booked: 12, max: 40 },
  host: { avatar: null, displayName: "Mara Lindqvist" },
  place: { city: "Gdynia", name: "Pier 4" },
  tags: ["outdoor", "free"],
  notes: "",
  published: true,
};

const NAMES = {
  array: "a list",
  boolean: "a yes or no",
  null: "empty",
  number: "a number",
  object: "an object",
  string: "text",
};

const JsonDiffPreview = () => (
  <JsonDiff
    after={NEW_RESPONSE}
    before={OLD_RESPONSE}
    breaking={{
      description: "Apps that read the old response may stop working.",
      emptied: "is empty now.",
      moved: "The same value is now at",
      others: count =>
        `${count} other ${count === 1 ? "difference" : "differences"}`,
      renamed: "looks renamed to",
      title: count => `${count} breaking ${count === 1 ? "change" : "changes"}`,
    }}
    className="not-prose w-full"
    labels={{
      added: "is new.",
      after: "After",
      before: "Before",
      changed: (before, after) => `was ${before} and is ${after} now.`,
      copy: count => `Copy ${count} changes`,
      edited: "has a new value.",
      empty: "Both responses match",
      missing: "Not here",
      more: count => `… ${count} more`,
      removed: "is gone.",
      retyped: (before, after) =>
        `was ${NAMES[before]} and is ${NAMES[after]} now.`,
      title: count => `${count} changes`,
    }}
  />
);

export default JsonDiffPreview;
