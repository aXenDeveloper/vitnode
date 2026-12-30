import { defineWidgetSchema } from "@vitnode/api/blocks";
import { field } from "@vitnode/api/content/fields";

/** The "Global chat" widget, without React: the API validates pages with it. */
export const globalChatSchema = defineWidgetSchema({
  description:
    "The site-wide chat, on the page itself or behind a button that opens its panel.",
  fields: {
    display: field.enum({
      defaultValue: "inline",
      values: ["inline", "button"],
    }),
    title: field.text({ maxLength: 120 }),
  },
  id: "global-chat",
  name: "Global chat",
});
