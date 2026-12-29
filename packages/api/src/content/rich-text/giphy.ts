/** The node type of a GIPHY GIF in a rich-text document. */
export const RICH_TEXT_GIPHY_NODE = "giphy";

const GIPHY_MEDIA_HOST = /^(?:i|media\d{0,2})\.giphy\.com$/;

/**
 * The address of a GIF or WebP on GIPHY's media servers, exactly as GIPHY
 * returned it (its terms forbid changing or re-hosting it). `null` for
 * anything else, so a document can't load another site's file through a GIF.
 * Browser-safe.
 */
export const giphyMediaUrlOf = (value: unknown): null | string => {
  if (typeof value !== "string" || value.length > 2048) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  return url.protocol === "https:" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    GIPHY_MEDIA_HOST.test(url.hostname) &&
    /\.(?:gif|webp)$/.test(url.pathname)
    ? value
    : null;
};
