/**
 * The lightweight members of the showcase, and on which days a member of the
 * demo community comes back. Pure: the same stream gives the same people.
 */
import type { DemoStream } from "../lib/random";
import type { DemoCalendar } from "./calendar";

import { allocate, DAY_MS, daysBetween, startOfDay } from "./calendar";

export type DemoPersona =
  | "casual"
  | "churned"
  | "contributor"
  | "regular"
  | "visitor";

export interface PlannedMember {
  email: string;
  headline: null | string;
  name: string;
  nameCode: string;
  persona: DemoPersona;
  signedUpAt: Date;
}

/** Share of new members, and how likely they are to be back after `age` days. */
const PERSONAS: Record<
  DemoPersona,
  { back: (age: number) => number; lapses: number; share: number }
> = {
  // Post most of what the community writes.
  contributor: {
    back: age => 0.5 + 0.34 * Math.exp(-age / 30),
    lapses: 0.2,
    share: 0.08,
  },
  // Read almost daily, write now and then.
  regular: {
    back: age => 0.38 + 0.36 * Math.exp(-age / 24),
    lapses: 0.35,
    share: 0.14,
  },
  // Drop by when something interests them.
  casual: {
    back: age => 0.06 + 0.3 * Math.exp(-age / 9),
    lapses: 0.3,
    share: 0.28,
  },
  // Keen for a few days, then gone.
  churned: {
    back: age => 0.42 * Math.exp(-age / 3.5),
    lapses: 1,
    share: 0.3,
  },
  // Signed up for one answer.
  visitor: { back: age => 0.08 * Math.exp(-age), lapses: 1, share: 0.2 },
};

/**
 * The days a member opens the site, first to last. Never before `joinedOn`;
 * nearly everyone is seen on that day itself.
 */
export const planVisits = ({
  calendar,
  joinedOn,
  persona,
  settled = false,
  stream,
}: {
  calendar: DemoCalendar;
  joinedOn: string;
  persona: DemoPersona;
  /** One of the founding regulars, who never leaves. */
  settled?: boolean;
  stream: DemoStream;
}): string[] => {
  const { back, lapses } = PERSONAS[persona];
  const short = persona === "churned" || persona === "visitor";
  const leaves = stream.chance(settled ? 0 : lapses)
    ? short
      ? stream.between(2, 16)
      : stream.between(14, 90)
    : Number.POSITIVE_INFINITY;
  // The community gets better at keeping people as it grows.
  const welcome = 0.9 + 0.24 * calendar.progress(joinedOn);

  return calendar.days.filter(day => {
    const age = daysBetween(joinedOn, day);
    if (age < 0) return false;
    // Drawn for every day, so one member's end never moves their other days.
    const drawn = stream.next();
    if (age === 0) return drawn < 0.97;
    if (age > leaves) return false;

    return (
      drawn <
      Math.min(0.97, back(age) * welcome * calendar.busy(day)) *
        calendar.elapsed(day)
    );
  });
};

const FIRST_NAMES =
  "Ada Alba Amos Anouk Arlo Astrid Basil Bea Bruno Cato Celia Clem Cleo Cyrus Dario Della Edda Elio Elsa Enzo Esme Ezra Faye Felix Flora Freya Gael Gemma Gus Hedy Hugo Ida Igor Ilse Iris Ivo Jada Jory Juno Kai Kaya Kit Lars Lena Lior Lotte Luca Mabel Magnus Malik Mara Milo Mina Nell Nico Nora Odin Olga Orla Otis Otto Petra Pia Quinn Rafa Remy Rosa Rufus Runa Sami Saskia Selma Silas Stella Tariq Tess Theo Tilda Uma Vera Vito Wanda Wren Yara Yusuf Zane Zelda Zoe".split(
    " ",
  );
/** Nobody's real surname: the accounts read as made up at a glance. */
const LAST_NAMES =
  "Affogato Arabica Bloom Boiler Bourbon Burr Carafe Chemex Cortado Crema Cupping Decaf Doppio Drip Filter Geisha Gooseneck Grinder Kettle Latte Lungo Macchiato Moka Mocha Parchment Peaberry Percolator Pourover Puck Ristretto Roast Robusta Saucer Steam Syphon Tamper Typica Washed".split(
    " ",
  );
const HEADLINES = [
  "Two flat whites a day, no more",
  "Here for the brew recipes",
  "Moka pot loyalist",
  "Filter in the week, espresso on Sundays",
  "Slowly upgrading everything",
  "Reads every grinder review twice",
  "Decaf after noon",
  "Weekend roaster, weekday drinker",
  "Still chasing that one Kenyan",
  "AeroPress in every suitcase",
] as const;

/** How many members join: about 17 a week, never more than 600. */
export const demoMemberCount = (days: number): number =>
  Math.min(600, Math.max(6, Math.round((days / 7) * 17)));

/**
 * `count` people signing up over the whole calendar: more as the community
 * grows, more on weekdays and after a widely read article, few on quiet days.
 */
export const planMembers = ({
  calendar,
  count,
  now,
  stream,
  taken,
}: {
  calendar: DemoCalendar;
  count: number;
  now: Date;
  stream: DemoStream;
  /** Lowercase name codes and addresses that already belong to somebody. */
  taken: ReadonlySet<string>;
}): PlannedMember[] => {
  const names = stream
    .fork("names")
    .shuffle(
      FIRST_NAMES.flatMap(first => LAST_NAMES.map(last => `${first} ${last}`)),
    )
    .filter(name => {
      const code = name.replace(" ", "-").toLowerCase();

      return !taken.has(code) && !taken.has(emailOf(name));
    });
  const perDay = allocate(
    count,
    calendar.days.map(
      day =>
        (1 + 1.25 * calendar.progress(day)) *
        calendar.busy(day) *
        stream.between(0.55, 1.45) *
        calendar.elapsed(day),
    ),
  );

  const signUps = calendar.days
    .flatMap((day, index) =>
      Array.from({ length: perDay[index] ?? 0 }, () => {
        // Awake hours, and never later than now.
        const share = calendar.elapsed(day);
        const from = share < 1 ? 0 : 6.5 / 24;
        const at =
          startOfDay(day) +
          stream.between(from, share < 1 ? share : 22.5 / 24) * DAY_MS;

        return new Date(Math.min(at, now.getTime() - 1000));
      }),
    )
    .sort((a, b) => a.getTime() - b.getTime());

  return signUps.map((signedUpAt, index) => {
    const name = names[index];
    if (!name) throw new Error("Ran out of names for the demo members.");
    const personas = Object.keys(PERSONAS) as DemoPersona[];

    return {
      email: emailOf(name),
      headline: stream.chance(0.3) ? stream.pick(HEADLINES) : null,
      name,
      nameCode: name.replace(" ", "-"),
      persona:
        stream.pickWeighted(personas, key => PERSONAS[key].share) ?? "casual",
      signedUpAt,
    };
  });
};

const emailOf = (name: string) =>
  `${name.replace(" ", ".").toLowerCase()}@demo.example.com`;
