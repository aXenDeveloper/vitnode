/** Extra fields are private until the author updates the generated allowlist. */
export const contentPresets = {
  article: { fields: "title:text,body:richText", social: true },
  discussion: { fields: "title:text,body:richText", social: true },
  question: {
    fields: "title:text,details:richText,solved?:boolean",
    social: true,
  },
  listing: {
    fields: "title:text,description:text,priceInCents:int,location?:text",
    social: false,
  },
  review: { fields: "title:text,body:richText,rating:int", social: true },
  resource: {
    fields: "title:text,releaseVersion:text,description:text",
    social: false,
  },
  event: {
    fields: "title:text,startsAt:dateTime,location:text",
    social: false,
  },
  ticket: {
    fields: "title:text,details:richText,resolved?:boolean",
    social: false,
  },
  "knowledge-base": {
    fields: "title:text,body:richText,section:text",
    social: false,
  },
} as const;
export type ContentPresetName = keyof typeof contentPresets;

export const isContentPreset = (value: string): value is ContentPresetName =>
  Object.hasOwn(contentPresets, value);
