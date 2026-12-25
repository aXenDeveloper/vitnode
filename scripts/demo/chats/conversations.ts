/**
 * What the chats fixture members say. Fictional people around the same coffee
 * community the forum demo fills, writing in the languages they would use, so
 * translations, summaries and mixed-language groups have something to work on.
 */

export interface FixturePerson {
  avatar?: string;
  handle: string;
  headline: string;
  language: string;
  name: string;
  timeZone: string;
}

export const PEOPLE: readonly FixturePerson[] = [
  {
    avatar: "latteWithPlant",
    handle: "ava",
    headline: "Home roaster in Malmö",
    language: "en",
    name: "Ava Lindqvist",
    timeZone: "Europe/Stockholm",
  },
  {
    avatar: "cupTopDown",
    handle: "ben",
    headline: "Pour-over person",
    language: "en",
    name: "Ben Okafor",
    timeZone: "Europe/London",
  },
  {
    avatar: "darkCup",
    handle: "chen",
    headline: "Grinder nerd",
    language: "en",
    name: "Chen Wei",
    timeZone: "Europe/Berlin",
  },
  {
    handle: "dana",
    headline: "Latte art, badly",
    language: "pl",
    name: "Dana Kowalska",
    timeZone: "Europe/Warsaw",
  },
  {
    handle: "elif",
    headline: "Takes no direct messages",
    language: "en",
    name: "Elif Demir",
    timeZone: "Europe/Istanbul",
  },
  {
    avatar: "latteGlass",
    handle: "rowan",
    headline: "Community moderator",
    language: "en",
    name: "Rowan Reyes",
    timeZone: "Europe/Madrid",
  },
];

export interface Line {
  /** Who wrote it. */
  by: string;
  /** Minutes before now. */
  ago: number;
  /** Files sent with it, from `files.ts`. */
  files?: readonly string[];
  react?: Readonly<Record<string, readonly string[]>>;
  /** 1-based number of the line it answers, in the same conversation. */
  replyTo?: number;
  text: string;
}

/** Ava and Ben: formatting, a long code block, files, an edit and a reply. */
export const DIRECT: readonly Line[] = [
  {
    ago: 2950,
    by: "ben",
    text: "Hi Ava! Your write-up about light roasts convinced me to try again. Which kettle temperature did you settle on?",
  },
  {
    ago: 2938,
    by: "ava",
    text: "**96 °C** for the first pour, then I let it drift. The short version:\n\n- 15 g coffee, 250 g water\n- bloom for 45 seconds\n- three pours, done by 2:50",
  },
  { ago: 2931, by: "ben", text: "That is a lot hotter than I expected 😅" },
  {
    ago: 2925,
    by: "ava",
    react: { "👍": ["ben"] },
    text: "Light roasts are dense, they can take it. If it tastes ++sharp++, grind finer before you touch the temperature.",
  },
  {
    ago: 1490,
    by: "ben",
    text: 'I wrote a tiny script for my brew log. Could you look at the ratio part?\n\n```ts brew-log.ts\ninterface Pour {\n  at: number;\n  grams: number;\n}\n\ninterface Brew {\n  dose: number;\n  pours: Pour[];\n}\n\nconst total = (brew: Brew): number =>\n  brew.pours.reduce((sum, pour) => sum + pour.grams, 0);\n\nexport const ratioOf = (brew: Brew): string =>\n  `1:${(total(brew) / brew.dose).toFixed(1)}`;\n\nexport const flowOf = (brew: Brew): number[] =>\n  brew.pours.map((pour, index) => {\n    const next = brew.pours[index + 1];\n    const seconds = next ? next.at - pour.at : 30;\n    return pour.grams / seconds;\n  });\n\nexport const describe = (brew: Brew): string =>\n  [\n    `dose ${brew.dose} g`,\n    `water ${total(brew)} g`,\n    `ratio ${ratioOf(brew)}`,\n  ].join(" · ");\n```',
  },
  {
    ago: 1482,
    by: "ava",
    replyTo: 5,
    text: "`ratioOf` looks right. In `flowOf` the last pour has no real end time, so I would leave it out instead of guessing 30 seconds.",
  },
  { ago: 1478, by: "ben", text: "Good catch, fixed. Thank you!" },
  {
    ago: 64,
    by: "ben",
    files: ["station", "recipe"],
    text: "New corner for the brew gear, and the recipe card I printed for the meetup.",
  },
  {
    ago: 58,
    by: "ava",
    react: { "❤️": ["ben"] },
    text: "Oh, that shelf is lovely. Is the grinder staying there?",
  },
  { ago: 12, by: "ben", text: "Until I find a better spot for it, yes." },
  {
    ago: 9,
    by: "ben",
    text: "Are you joining the cupping on Saturday? Chen brings the washed Ethiopian.",
  },
  { ago: 6, by: "ava", text: "I am! Save me a seat near the window." },
];

export const GROUP = {
  description: "Planning the Saturday cupping at the roastery.",
  members: ["ben", "chen", "dana", "rowan"],
  name: "Saturday cupping",
  owner: "ava",
} as const;

export const GROUP_LINES: readonly Line[] = [
  {
    ago: 4300,
    by: "ava",
    text: "Welcome! Let us plan the cupping here. We have the roastery from **10:00 to 13:00**.",
  },
  {
    ago: 4290,
    by: "chen",
    react: { "🎉": ["ava", "ben", "dana"] },
    text: "I can bring three coffees: a washed Ethiopian, a honey Costa Rican and something surprising.",
  },
  {
    ago: 4281,
    by: "dana",
    text: "Super! Mogę przynieść ciasto i dodatkowe łyżki do cuppingu.",
  },
  { ago: 4275, by: "ben", text: "I will take care of the kettles and scales." },
  {
    ago: 2800,
    by: "chen",
    text: "@ben can you bring the second grinder too? Mine is too slow for eight bowls.",
  },
  { ago: 2795, by: "ben", replyTo: 5, text: "Sure, it is already in the car." },
  {
    ago: 1300,
    by: "dana",
    text: "Czy ktoś potrzebuje podwózki z dworca? Mam dwa wolne miejsca, wyjeżdżam o 9:20.",
  },
  { ago: 1294, by: "rowan", text: "One seat for me, please. Thank you, Dana!" },
  {
    ago: 420,
    by: "ava",
    react: { "👍": ["ben", "chen", "dana", "rowan"] },
    text: "Decision: we start with the washed coffees at 10:15 and keep the surprise for the end.",
  },
  {
    ago: 41,
    by: "chen",
    text: "Should we ask everyone to skip perfume that morning? It really does change what people smell.",
  },
  {
    ago: 35,
    by: "dana",
    text: "Tak, napiszę to w zaproszeniu. Kto wydrukuje karty ocen?",
  },
];

/** The global chat, oldest first. */
export const GLOBAL_LINES: readonly Line[] = [
  {
    ago: 900,
    by: "rowan",
    text: "Good morning everyone! Questions about the meetup are welcome here all day.",
  },
  {
    ago: 610,
    by: "chen",
    text: "Has anyone compared flat and conical burrs for filter at the same setting?",
  },
  {
    ago: 598,
    by: "ben",
    replyTo: 2,
    text: "I did last month. Flat gave me a cleaner cup, conical a heavier one.",
  },
  {
    ago: 480,
    by: "dana",
    react: { "❤️": ["ava", "ben"] },
    text: "Dzień dobry! Wreszcie wyszła mi rozeta 🎉 Tylko trochę przypomina kapustę.",
  },
  {
    ago: 471,
    by: "ava",
    text: "Cabbages are an honest stage of latte art. Keep going!",
  },
  {
    ago: 190,
    by: "chen",
    text: "Tip of the day: weigh the water you pour, not the coffee you get.",
  },
  {
    ago: 48,
    by: "ben",
    text: "The roastery posted new opening hours, they are open on Sundays now.",
  },
  { ago: 22, by: "dana", text: "Super wiadomość, dziękuję!" },
];

/** Repeated through the long group, in several languages; `{n}` is the message number. */
export const LONG_LINES: readonly { by: string; text: string }[] = [
  {
    by: "ben",
    text: "Shot {n}: 18 g in, 38 g out, 29 seconds. Sweeter than yesterday.",
  },
  {
    by: "dana",
    text: "Próba {n}: mielę o jeden ząbek drobniej, ale nadal jest kwaśna.",
  },
  {
    by: "chen",
    text: "Bei mir läuft Bezug {n} zu schnell. Ich nehme eine größere Dosis.",
  },
  {
    by: "rowan",
    text: "Prueba {n}: con agua a 93 grados sale mucho más equilibrado.",
  },
  {
    by: "ben",
    text: "Can we agree on one basket for the comparison? I vote for the 18 g one.",
  },
  {
    by: "dana",
    text: "Zgoda, wszyscy używamy koszyka 18 g. Zapiszę to w tabeli.",
  },
  {
    by: "chen",
    text: "Wer trägt die Ergebnisse bis Freitag ein? Ich kann den Anfang machen.",
  },
  {
    by: "rowan",
    text: "Yo reviso la tabla el viernes por la tarde y aviso si falta algo.",
  },
];

export const LONG_GROUP = {
  description: "Every shot we pull with the shared beans.",
  members: ["ben", "chen", "dana", "rowan"],
  name: "Espresso dial-in diary",
  owner: "ava",
} as const;
