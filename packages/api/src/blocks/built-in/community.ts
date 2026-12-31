import { field } from "../../content/fields";
import { defineBlockSchema } from "../define";

const title = field.text({ maxLength: 80, nullable: true });
const list = {
  title,
  limit: field.number({ integer: true, min: 1, max: 20, defaultValue: 6 }),
};
const roles = field.text({
  maxLength: 200,
  nullable: true,
  description:
    "Comma-separated primary role IDs. Only roles displayed on public profiles are available.",
});

export const onlineSchema = defineBlockSchema({
  id: "online",
  name: "Who's online",
  description: "Members with a visible active session.",
  fields: list,
});
export const recentMembersSchema = defineBlockSchema({
  id: "recent-members",
  name: "Who was online",
  description: "Recently active members who share their presence.",
  fields: {
    ...list,
    hours: field.enum({ values: ["24", "48", "72"], defaultValue: "48" }),
  },
});
export const staffOnlineSchema = defineBlockSchema({
  id: "staff-online",
  name: "Staff online",
  description: "Choose which public primary roles represent your team.",
  fields: { ...list, roles },
});
export const legendSchema = defineBlockSchema({
  id: "role-legend",
  name: "Role legend",
  description:
    "Names and colors of public primary roles. Leave roles blank for all.",
  fields: { title, roles },
});
export const statsSchema = defineBlockSchema({
  id: "community-stats",
  name: "Community statistics",
  description: "Members and searchable contributions.",
  fields: { title },
});
export const recentActivitySchema = defineBlockSchema({
  id: "recent-activity",
  name: "Recent activity",
  description: "Latest searchable posts and replies the reader can open.",
  fields: {
    ...list,
    types: field.text({
      maxLength: 300,
      nullable: true,
      description: "Comma-separated content type IDs. Leave blank for all.",
    }),
  },
});
export const recentlyViewedSchema = defineBlockSchema({
  id: "recently-viewed",
  name: "Recently viewed",
  description: "Items this reader opened in this tab.",
  fields: list,
});
