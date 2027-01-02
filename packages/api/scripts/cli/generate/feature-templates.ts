import { humanize } from "./names";

/**
 * The example `vitnode g feature` writes: ideas members vote on. It runs as it
 * is, and its comments name each option once.
 */
export const featureServerSource = (
  name: string,
): string => `import { choice, defineFeature, ref, text } from "@vitnode/api/feature";

// Served at /${name}. Everything here is checked on the server.
export default defineFeature({
  title: ${JSON.stringify(humanize(name))},
  description: "Suggest an idea and vote for the ones you like.",
  icon: "lightbulb", // a navigation icon; nav: false leaves the page out of the header
  tables: {
    ideas: {
      // text({ max, min, multiline, unique, hint }), choice([…]), int({ min, max }), number({ currency: "EUR" }),
      // flag(), date({ from: "today", maxDays }), datetime({ from: "now" }), ref("table"). All take { optional, label }.
      // A choice or flag with a \`default\` is a state: members are not asked for it, unless \`ask: true\`.
      columns: {
        title: text({ max: 120 }),
        details: text({ max: 2000, multiline: true, optional: true }),
        status: choice(["open", "planned", "done"], { default: "open" }),
      },
      // everyone | member | parentOwner (of the row it refers to) | owner | staff. Staff always may: administrators,
      // and moderators given "Manage ${humanize(name)}" in AdminCP → Staff.
      read: "everyone", // or { by, where: { status: "open" } } to hide the rest
      create: "member", // create, update and remove are for staff when left out
      update: { by: "staff", fields: ["status"] },
      // \`if\` returns true, or the reason why not. It also gets \`today\`, \`user\` and \`staff\`.
      remove: {
        by: "owner",
        if: ({ row }) => row.status === "open" || "This idea is already planned.",
      },
      // Buttons for one change, e.g. close: { by: "owner", set: { status: "done" }, confirm: "Close this idea?" }
      actions: {},
      order: "-votes", // a column, or a table to count
      labels: { create: "Suggest an idea", empty: "No ideas yet" },
      seed: [{ title: "A dark theme" }], // rows the migration adds
    },
    votes: {
      // max: 3 allows three per idea, max: "places" as many as the idea's own \`places\` column says.
      columns: { idea: ref("ideas", { oncePerUser: true }) },
      read: "everyone",
      create: "member",
      remove: "owner",
      labels: { create: "Vote", remove: "Take back vote" },
    },
  },
});
`;

export const featurePageSource = (
  name: string,
): string => `import { FeaturePage, RowCard, Rows, useFeature } from "@vitnode/core/feature";

// Optional: without this file, VitNode lists every table with its forms and buttons.
// Without a child, Rows draws each row itself; RowCard takes \`title\`, children and \`footer\` to change a part.
// For your own layout: useRows(ideas), Create, Toggle, Action, Editable, People, Replies, Values, useViewer().
export default function Page() {
  const { ideas } = useFeature(${JSON.stringify(name)});

  return (
    <FeaturePage>
      <Rows filters={["status"]} of={ideas} search>
        {idea => (
          <RowCard of={ideas} row={idea}>
            {idea.status === "open" ? idea.details : "We’re on it."}
          </RowCard>
        )}
      </Rows>
    </FeaturePage>
  );
}
`;
