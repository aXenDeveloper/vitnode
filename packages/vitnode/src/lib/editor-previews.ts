export interface EditorLinkPreview {
  title: string;
  description?: string;
  frame?: string;
}

export type EditorLinkProvider = (url: URL) => EditorLinkPreview | undefined;

export const safePreviewUrl = (value: unknown) => {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port
      ? url
      : null;
  } catch {
    return null;
  }
};

const services: Record<string, string> = {
  "github.com": "GitHub",
  "steamcommunity.com": "Steam",
  "store.steampowered.com": "Steam",
  "discord.gg": "Discord",
  "discord.com": "Discord",
  "reddit.com": "Reddit",
  "x.com": "X",
  "twitter.com": "X",
  "twitch.tv": "Twitch",
  "instagram.com": "Instagram",
  "vitnode.com": "VitNode",
  "open.spotify.com": "Spotify",
  "soundcloud.com": "SoundCloud",
  "vimeo.com": "Vimeo",
  "tiktok.com": "TikTok",
  "codepen.io": "CodePen",
};

const player = (host: string, url: URL) => {
  const path = url.pathname;
  if (host === "open.spotify.com") {
    const id =
      /^\/(?:intl-[a-z]+\/)?((?:track|album|playlist|episode|show)\/[a-zA-Z0-9]{22})\/?$/.exec(
        path,
      );
    if (id) return "https://open.spotify.com/embed/" + id[1];
  }
  if (host === "vimeo.com" && /^\/\d+\/?$/.test(path)) {
    return "https://player.vimeo.com/video/" + path.split("/")[1] + "?dnt=1";
  }
  if (host === "soundcloud.com" && /^\/[\w-]+\/[\w-]+\/?$/.test(path)) {
    return (
      "https://w.soundcloud.com/player/?auto_play=false&url=" +
      encodeURIComponent("https://soundcloud.com" + path)
    );
  }
  if (host === "codepen.io" && /^\/[\w-]+\/pen\/\w+$/.test(path)) {
    return (
      "https://codepen.io" +
      path.replace("/pen/", "/embed/") +
      "?default-tab=result"
    );
  }
  if (host === "tiktok.com") {
    const video = /^\/@[\w.-]+\/video\/(\d+)\/?$/.exec(path);
    if (video)
      return "https://www.tiktok.com/player/v1/" + video[1] + "?autoplay=0";
  }
  if (host === "instagram.com" && /^\/(p|reel)\/[\w-]+\/?$/.test(path)) {
    return "https://www.instagram.com" + path.replace(/\/$/, "") + "/embed/";
  }
  return undefined;
};

export const resolveEditorPreview = (
  value: unknown,
  providers: readonly EditorLinkProvider[] = [],
) => {
  const url = safePreviewUrl(value);
  if (!url) return null;
  for (const resolve of providers) {
    const custom = resolve(new URL(url.href));
    if (custom)
      return {
        ...custom,
        href: url.href,
        frame: safePreviewUrl(custom.frame)?.href,
      };
  }
  const host = url.hostname.replace(/^www\./, "");
  const title = Object.hasOwn(services, host) ? services[host] : host;

  return {
    description: url.pathname.split("/").filter(Boolean).join(" / ") || host,
    frame: player(host, url),
    href: url.href,
    title,
  };
};
