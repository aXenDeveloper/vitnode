/** The node type of a YouTube embed in a rich-text document. */
export const RICH_TEXT_YOUTUBE_NODE = "youtube";

const VIDEO_ID = /^[\w-]{11}$/;

const YOUTUBE_HOSTS: ReadonlySet<string> = new Set([
  "m.youtube.com",
  "music.youtube.com",
  "www.youtube-nocookie.com",
  "www.youtube.com",
  "youtube-nocookie.com",
  "youtube.com",
]);

/**
 * The video id of a YouTube link: `watch?v=`, `youtu.be/`, `/embed/`,
 * `/shorts/` and `/live/` links on youtube.com, youtube-nocookie.com and
 * youtu.be. `null` for anything else, so a stored `src` is never trusted as
 * a URL: callers rebuild the embed from the id. Browser-safe.
 *
 * @example
 * youtubeVideoIdOf("https://youtu.be/AI4ynXzkSQo?t=30"); // "AI4ynXzkSQo"
 */
export const youtubeVideoIdOf = (value: unknown): null | string => {
  if (typeof value !== "string" || value.length > 2048) return null;

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);
  let id: null | string | undefined = null;
  if (host === "youtu.be") {
    id = segments[0];
  } else if (YOUTUBE_HOSTS.has(host)) {
    const [first, second] = segments;
    if (first === "watch") id = url.searchParams.get("v");
    else if (first === "embed" || first === "shorts" || first === "live") {
      id = second;
    }
  }

  return typeof id === "string" && VIDEO_ID.test(id) ? id : null;
};

/** The start offset of a YouTube link (`t`/`start`), in whole seconds. */
export const youtubeStartOf = (value: unknown): null | number => {
  if (typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  const raw = url.searchParams.get("t") ?? url.searchParams.get("start");
  if (!raw) return null;
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(raw);
  if (!match || raw === "") return null;
  const seconds =
    Number(match[1] ?? 0) * 3600 +
    Number(match[2] ?? 0) * 60 +
    Number(match[3] ?? 0);

  return seconds > 0 ? seconds : null;
};

/**
 * The privacy-enhanced embed URL for a video: youtube-nocookie.com sets no
 * cookies until the visitor plays it.
 */
export const youtubeEmbedUrl = (
  videoId: string,
  {
    autoplay = false,
    start,
  }: { autoplay?: boolean; start?: null | number } = {},
): string => {
  const params = new URLSearchParams({ rel: "0" });
  if (start) params.set("start", String(start));
  if (autoplay) params.set("autoplay", "1");

  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
};

/** YouTube's 480×360 still for a video, for previews before it plays. */
export const youtubeThumbnailUrl = (videoId: string): string =>
  `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
