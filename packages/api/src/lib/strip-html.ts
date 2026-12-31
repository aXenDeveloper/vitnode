export const stripHtml = (input: string): string =>
  input
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    // Last, so an escaped entity such as `&amp;lt;` stays the text `&lt;`.
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
