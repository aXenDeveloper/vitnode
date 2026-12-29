/**
 * GIFs the demo posts can show, by key. They load from GIPHY's own servers,
 * like the ones the editor's GIF picker inserts, so nothing is downloaded or
 * uploaded and the seed needs no GIPHY key.
 */
const DEMO_GIFS = {
  catAtCafe: {
    alt: "A ginger cat sitting at a café table by the window",
    height: 302,
    id: "3nbxypT20Ulmo",
    width: 408,
  },
  catBusiness: {
    alt: "A cat in a suit holding an iced coffee",
    height: 476,
    id: "3lurIRCIRl8Hyl56TQ",
    width: 480,
  },
  catMug: {
    alt: "A grey cat drinking from a coffee mug",
    height: 480,
    id: "qXBsRpqWGsA8",
    width: 390,
  },
  catNotYet: {
    alt: "A sleepy cat behind a mug with the words “Don’t talk to me yet”",
    height: 480,
    id: "dX7HGhH8KGvXDipujt",
    width: 480,
  },
  espressoPour: {
    alt: "Espresso pouring into a glass",
    height: 450,
    id: "ZsbqQrUrzRtN6",
    width: 450,
  },
  goodJob: {
    alt: "Two hands high-fiving under the words “Good job”",
    height: 480,
    id: "lMBcCPM0VYfhh2zCAy",
    width: 480,
  },
  goodMorning: {
    alt: "A cartoon bird in a bathrobe with a mug and the words “Good morning”",
    height: 480,
    id: "BS889TAoynmuhj3bvT",
    width: 480,
  },
  mindBlown: {
    alt: "An emoji with its head exploding",
    height: 480,
    id: "tvNFhaRzp2aIyFORN3",
    width: 480,
  },
  minions: {
    alt: "Minions clapping and cheering",
    height: 216,
    id: "MOWPkhRAUbR7i",
    width: 480,
  },
  noCoffee: {
    alt: "A cartoon woman panicking over the words “No coffee?!”",
    height: 480,
    id: "YNyc4UE1XF2Pnjjam2",
    width: 480,
  },
  sheepThumbsUp: {
    alt: "Shaun the Sheep giving a thumbs up",
    height: 315,
    id: "tIeCLkB8geYtW",
    width: 400,
  },
  winkThumbsUp: {
    alt: "A smiley winking with a thumbs up",
    height: 480,
    id: "PbgMIxLxvGnoeXAJBZ",
    width: 480,
  },
} as const;

/** Attrs of an editor `giphy` node; `undefined` for an unknown key. */
export const demoGif = (key: string): Record<string, unknown> | undefined => {
  if (!Object.hasOwn(DEMO_GIFS, key)) return undefined;

  const { alt, height, id, width } = DEMO_GIFS[key as keyof typeof DEMO_GIFS];
  const base = `https://media.giphy.com/media/${id}`;

  return {
    alt,
    height,
    src: `${base}/giphy.webp`,
    still: `${base}/giphy_s.gif`,
    width,
  };
};
