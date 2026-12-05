/**
 * What the demo forum holds: a coffee community with announcements, welcomes,
 * help threads that get solved, a debate, recipes, a weekly thread and one
 * spam post the members report. Posts use the Markdown-like syntax of
 * `lib/rich-text.ts`; `@handle` mentions a member from `people.ts`.
 */

export type DemoReaction = "haha" | "like" | "love" | "wow";
export type DemoReactions = Partial<Record<DemoReaction, number>>;

export interface DemoForum {
  children?: DemoForum[];
  description: string;
  descriptionPl: string;
  /**
   * One of the AdminCP palette presets (`color-presets.ts`), so the picker
   * shows it as the checked swatch. Tints the forum's icon tile.
   */
  color: string;
  /** `emoji:☕` or `icon:<lucide-name>`. */
  icon: string;
  key: string;
  name: string;
  namePl: string;
}

/** The author comes back to a post: a new title, new text or a note added. */
export interface DemoEdit {
  /**
   * When, in hours after the post; `"end"` is once the thread has gone quiet.
   * Unset: a few minutes after posting, like fixing a typo.
   */
  after?: "end" | number;
  /** Added below the current text. */
  append?: string;
  /** Replaces the whole text. */
  text?: string;
  /** Topics only. */
  title?: string;
}

export interface DemoReply {
  by: string;
  edits?: DemoEdit[];
  /** Index of an earlier reply in the same topic this one answers. */
  re?: number;
  /** How many members react, and how. Unset: a few likes, at random. */
  react?: DemoReactions;
  text: string;
  /** Hours after the previous post in the thread. Unset: a natural gap. */
  wait?: number;
}

export interface DemoTopic {
  by: string;
  /** When it was posted, in days before now on a 42-day timeline (`--days` scales it). */
  daysAgo: number;
  edits?: DemoEdit[];
  /** Members who follow without replying. */
  followers?: string[];
  forum: string;
  react?: DemoReactions;
  replies: DemoReply[];
  /** Members who report the topic to the moderators. */
  reportedBy?: { by: string; description: string }[];
  text: string;
  title: string;
}

export const DEMO_FORUMS: DemoForum[] = [
  {
    key: "community",
    name: "Community",
    namePl: "Społeczność",
    description: "News from the team, and the place to say hello.",
    descriptionPl: "Wieści od zespołu i miejsce, żeby się przywitać.",
    icon: "emoji:🏠",
    color: "hsl(215, 81%, 52%)",
    children: [
      {
        key: "announcements",
        name: "Announcements",
        namePl: "Ogłoszenia",
        description: "Updates, rules and events from the team.",
        descriptionPl: "Aktualności, zasady i wydarzenia od zespołu.",
        icon: "emoji:📣",
        color: "hsl(0, 67%, 55%)",
      },
      {
        key: "introductions",
        name: "Introductions",
        namePl: "Przedstaw się",
        description: "New here? Tell us what you brew and how you got into it.",
        descriptionPl: "Nowy? Napisz, co parzysz i jak to się zaczęło.",
        icon: "emoji:👋",
        color: "hsl(137, 66%, 33%)",
      },
    ],
  },
  {
    key: "brewing",
    name: "Brewing",
    namePl: "Parzenie",
    description: "Recipes, technique and troubleshooting for every method.",
    descriptionPl: "Przepisy, technika i rozwiązywanie problemów.",
    icon: "emoji:☕",
    color: "hsl(30, 90%, 38%)",
    children: [
      {
        key: "espresso",
        name: "Espresso",
        namePl: "Espresso",
        description: "Dialing in, puck prep, milk drinks and latte art.",
        descriptionPl: "Ustawianie mielenia, przygotowanie, napoje mleczne.",
        icon: "emoji:🎯",
        color: "hsl(30, 99%, 31%)",
      },
      {
        key: "filter",
        name: "Pour-over & filter",
        namePl: "Przelew i filtr",
        description: "V60, Chemex, AeroPress, batch brewers and friends.",
        descriptionPl: "V60, Chemex, AeroPress, ekspresy przelewowe i reszta.",
        icon: "emoji:💧",
        color: "hsl(185, 97%, 29%)",
      },
      {
        key: "coldbrew",
        name: "Cold brew",
        namePl: "Cold brew",
        description: "Slow, cold and great in summer.",
        descriptionPl: "Powoli, na zimno, idealne na lato.",
        icon: "emoji:🧊",
        color: "hsl(216, 100%, 63%)",
      },
    ],
  },
  {
    key: "gear",
    name: "Gear",
    namePl: "Sprzęt",
    description: "Advice before you buy, and help after you did.",
    descriptionPl: "Porady przed zakupem i pomoc po nim.",
    icon: "emoji:⚙️",
    color: "hsl(218, 4%, 48%)",
    children: [
      {
        key: "grinders",
        name: "Grinders",
        namePl: "Młynki",
        description: "Burrs, retention, upgrades and maintenance.",
        descriptionPl: "Żarna, retencja, ulepszenia i konserwacja.",
        icon: "emoji:🌀",
        color: "hsl(271, 67%, 60%)",
      },
      {
        key: "machines",
        name: "Machines",
        namePl: "Ekspresy",
        description: "Espresso machines, kettles and their care.",
        descriptionPl: "Ekspresy, czajniki i ich pielęgnacja.",
        icon: "emoji:🔧",
        color: "hsl(218, 5%, 40%)",
      },
    ],
  },
  {
    key: "beans",
    name: "Beans & roasting",
    namePl: "Ziarna i palenie",
    description:
      "What you are drinking, where it is from, and roasting at home.",
    descriptionPl: "Co pijesz, skąd pochodzi i palenie w domu.",
    icon: "emoji:🫘",
    color: "hsl(48, 92%, 30%)",
    children: [
      {
        key: "roasting",
        name: "Home roasting",
        namePl: "Palenie w domu",
        description: "Popcorn poppers to drum roasters: logs, profiles, smoke.",
        descriptionPl: "Od prażarek do popcornu po bębny: notatki i profile.",
        icon: "emoji:🔥",
        color: "hsl(1, 91%, 66%)",
      },
    ],
  },
  {
    key: "offtopic",
    name: "Off-topic",
    namePl: "Luźne rozmowy",
    description: "Anything else. Be kind.",
    descriptionPl: "Wszystko inne. Bądźmy mili.",
    icon: "emoji:💬",
    color: "hsl(272, 53%, 51%)",
  },
];

export const DEMO_TOPICS: DemoTopic[] = [
  // Announcements ---------------------------------------------------------------
  {
    forum: "announcements",
    by: "staff",
    title: "Welcome to the community - start here",
    daysAgo: 42,
    text: `Hi everyone, and welcome! This is a place to talk about coffee at home: brewing it, buying gear for it, and occasionally ruining a bag of good beans on the way to a great cup.

## Where to post

- **Introductions** - say hello and tell us what you brew.
- **Brewing** - recipes and troubleshooting, split by method.
- **Gear** - before you buy, and after.
- **Beans & roasting** - what you are drinking, and roasting at home.

## Getting good answers

When you ask for help, include your **grinder, machine or brewer, dose, yield and time**. "It tastes bad" is hard to fix; "18 g in, 40 g out in 19 seconds, sour" is easy.

!info Follow a topic to get notified about new replies. You follow topics you start or reply to automatically.

Enjoy, and thanks for being here.`,
    react: { love: 7, like: 3 },
    replies: [
      {
        by: "nadia",
        text: "Thanks for setting this up! The tip about posting dose, yield and time should be pinned everywhere.",
        react: { like: 4 },
      },
      {
        by: "tomasz",
        text: "Happy to be here. Coffee forums are my favourite corner of the internet.",
      },
      {
        by: "ines",
        text: "Just joined. I have no idea what yield means yet, but I will find out!",
        react: { haha: 2, love: 3 },
      },
      {
        by: "maya",
        re: 2,
        text: "@ines yield is just how much liquid espresso ends up in the cup, by weight. Put a scale under the cup and you are already ahead of most people.",
        react: { like: 5 },
      },
      {
        by: "ines",
        re: 3,
        text: "Oh, that is simple. Ordering a scale now, thank you!",
      },
    ],
  },
  {
    forum: "announcements",
    by: "staff",
    title: "Community guidelines",
    daysAgo: 41.8,
    text: `A few short rules, so this stays a friendly place.

1. Be kind. Everyone started with sour shots.
2. No selling or advertising outside the marketplace threads.
3. Stay on topic in help threads; start a new topic for a new question.
4. Use **Report** on anything that breaks these rules. Moderators see every report.

!warning Repeated spam gets the account suspended without warning.

Questions about the rules? Reply here.`,
    react: { like: 6 },
    edits: [
      {
        after: 340,
        append:
          "**Update:** once your question is answered, edit your topic title to start with **[Solved]**, so the next person with the same problem finds the answer.",
      },
    ],
    replies: [
      {
        by: "oliver",
        text: "Is linking to a roaster I like counted as advertising?",
      },
      {
        by: "nadia",
        re: 0,
        text: "@oliver sharing a roaster you buy from is fine. Posting the same shop link in ten threads is not. Use your judgement and you will be fine.",
        react: { like: 4 },
      },
      { by: "oliver", re: 1, text: "Fair enough, thanks." },
    ],
  },

  // Introductions ---------------------------------------------------------------
  {
    forum: "introductions",
    by: "ines",
    title: "Hello from Lisbon - complete beginner",
    daysAgo: 38,
    text: `Hi all! I'm Inês. I've been drinking café from the pastelaria downstairs for years, and this month I finally bought a small espresso machine for home.

![The café downstairs, where my coffee habit started](cafe)

So far every shot is either a gusher or sour, sometimes both. Looking forward to learning from you!`,
    react: { love: 6, like: 2 },
    replies: [
      {
        by: "maya",
        text: "Welcome Inês! Gushers and sour shots are a rite of passage. When you are ready, post a help topic in Espresso with your grinder and numbers and we will sort it out.",
        react: { like: 3 },
      },
      {
        by: "sofia",
        text: "Welcome! Lisbon has amazing coffee, you are in for a fun ride.",
      },
      { by: "hana", text: "Welcome 👋" },
      {
        by: "ines",
        re: 0,
        text: "Thanks @maya, I will. I think my grinder might be the problem, it came free with the machine.",
      },
      {
        by: "dev",
        re: 3,
        text: "Free grinders are usually the problem 😅 But try fresh beans first, that is the cheapest fix.",
        react: { haha: 3, like: 2 },
      },
    ],
  },
  {
    forum: "introductions",
    by: "hana",
    title: "Long-time lurker, finally saying hello",
    daysAgo: 33.5,
    text: `I have been reading this forum since it opened, without an account. Mostly pour-over, a Kalita and a hand grinder. I learned more here than from any video.

Figured it was time to stop lurking and say thanks.`,
    react: { love: 4 },
    replies: [
      {
        by: "tomasz",
        text: "Welcome out of the shadows! A fellow Kalita person, nice.",
      },
      {
        by: "nadia",
        text: "Lurkers are the best kind of members. Glad you said hi!",
        react: { like: 2 },
      },
    ],
  },

  // Espresso --------------------------------------------------------------------
  {
    forum: "espresso",
    by: "priya",
    title: "Shots running way too fast, even at the finest setting",
    daysAgo: 30,
    text: `I need help. My shots run in about **12 seconds** no matter what I do.

- Machine: entry-level single boiler
- Grinder: entry-level burr grinder, already at the finest setting
- Basket: the double basket that came with it
- Recipe: 18 g in, 36 g out

They taste thin and sour. Is my grinder just not good enough for espresso?`,
    react: { like: 2 },
    followers: ["ines", "leo"],
    edits: [
      {
        after: "end",
        title:
          "[Solved] Shots running way too fast, even at the finest setting",
        append:
          "**Edit:** solved! It was a pressurised basket. Swapped to a standard one and now I'm at 27 seconds. Thanks @maya and @dev!",
      },
    ],
    replies: [
      {
        by: "maya",
        text: `Before blaming the grinder, check the basket. Does the bottom of it have **one single small hole**, or lots of holes?

If it is one hole, that is a pressurised basket. It is made for pre-ground coffee and fights everything you do with the grinder.`,
        react: { like: 6, wow: 1 },
        edits: [
          {
            after: 0.3,
            append:
              "Edit: some pressurised baskets look normal from above and hide a plastic insert underneath. Check both sides.",
          },
        ],
      },
      {
        by: "dev",
        text: "Also how old are the beans? Supermarket beans with no roast date can run fast and sour no matter what.",
      },
      {
        by: "priya",
        re: 0,
        text: "One hole. I had no idea there were different kinds. The box had a second basket that I never used...",
      },
      {
        by: "maya",
        re: 2,
        text: "That is the one you want. Put it in, keep 18 g, and grind a few steps coarser than your finest. Report back!",
        react: { like: 3 },
      },
      {
        by: "priya",
        re: 1,
        text: "@dev roasted three weeks ago, from a local roaster. So I think beans are fine.",
      },
      {
        by: "priya",
        wait: 16,
        text: `Update: standard basket, 18 g in, 38 g out in **27 seconds**. It actually tastes sweet. I could cry.

![My first proper espresso](espressoGlass)`,
        react: { love: 8, wow: 2 },
      },
      {
        by: "ines",
        text: "Wait, I need to check my basket now. Following this.",
      },
      {
        by: "sofia",
        text: "Classic! Congrats on the first proper shot ☕",
        react: { like: 2 },
      },
    ],
  },
  {
    forum: "espresso",
    by: "oliver",
    title: "Is a bottomless portafilter worth it, or just a toy?",
    daysAgo: 26,
    text: `Everyone online seems to own a bottomless portafilter. As far as I can tell it makes a nice video and sprays coffee on your counter.

Change my mind: does it make the coffee taste any better?`,
    react: { haha: 2, like: 3 },
    replies: [
      {
        by: "maya",
        text: `It does not make the coffee better by itself. What it does is **show you** what is going on: channeling shows up as spurts and blonde spots right away.

For learning puck prep it is the best tool I bought.

![My puck prep station: portafilter, freshly ground coffee and beans](portafilter)

Here is the whole routine on a bottomless one: grind, distribute, tamp, then the shot. Watch how evenly it flows at the end, with no spurts.

!video[Espresso routine with a bottomless portafilter](espressoRoutine)

*Video: Scott Schiller, CC BY 2.0.*`,
        react: { like: 7 },
      },
      {
        by: "oliver",
        re: 0,
        text: "So a diagnostic tool, not a taste upgrade. That I can accept.",
      },
      {
        by: "sofia",
        text: "Also: no spouts means more room for a bigger cup under it. Small thing, but I love it for flat whites.",
      },
      {
        by: "jonas",
        text: "Counter-argument: I cleaned espresso off my ceiling once. Once.",
        react: { haha: 9 },
      },
      {
        by: "dev",
        re: 3,
        text: "@jonas the ceiling shot is how you know you have arrived 😂",
        react: { haha: 4 },
      },
      {
        by: "leo",
        text: "If you are on a budget like me: buy a scale first, then a better grinder, then this. In that order.",
        react: { like: 5 },
      },
      {
        by: "oliver",
        re: 5,
        text: "Agreed, that ordering makes sense. Consider my mind changed, slightly.",
        react: { haha: 2, like: 2 },
      },
    ],
  },
  {
    forum: "espresso",
    by: "sofia",
    title: "Latte art progress - six weeks of hearts",
    daysAgo: 18,
    text: `Sharing my progress for anyone just starting with milk.

- **Week 1:** white blob in brown foam.
- **Week 3:** something that could be a heart if you squint.
- **Week 6:** consistent hearts, first tulip that held together!

What finally helped: less foam than I thought, and pouring **closer** to the surface once the cup is half full.

![Pouring a heart into a flat white](latteArtPour)`,
    react: { love: 9, wow: 2 },
    edits: [
      {
        after: 30,
        append: `**Edit:** this morning I finally poured a proper rosetta!

![A rosetta in a cappuccino cup](latteRosetta)`,
      },
    ],
    replies: [
      {
        by: "ines",
        text: "This gives me hope. My hearts are still blobs.",
        react: { haha: 2 },
      },
      {
        by: "sofia",
        re: 0,
        text: "@ines practise with water and a drop of dish soap in the jug. You can pour 20 times without wasting milk.",
        react: { like: 4, wow: 2 },
      },
      {
        by: "maya",
        text: "Closer to the surface is the whole secret. Lovely progress!",
      },
      { by: "hana", text: "The soap trick is genius." },
    ],
  },

  // Pour-over -------------------------------------------------------------------
  {
    forum: "filter",
    by: "tomasz",
    title: "My everyday V60 recipe after a year of tweaking",
    daysAgo: 24,
    text: `This is where I ended up after a year of daily brews. Works for most light to medium roasts.

1. **15 g** coffee, medium-fine, **250 g** water just off the boil.
2. Bloom with 45 g, swirl, wait 45 seconds.
3. Pour to 150 g in slow circles.
4. Pour to 250 g, gentle swirl at the end.
5. Total time around **3:00**.

If it tastes bitter, grind coarser. If it is sour or thin, grind finer. Change one thing at a time.

![My morning pour-over setup](pourOverStation)

My starting point was this video. I changed the ratio and the pours over time, but the bloom and the swirl come straight from it.

!youtube(AI4ynXzkSQo)`,
    react: { like: 8, love: 3 },
    edits: [
      {
        after: 50,
        append:
          "**Edit:** a few people asked about water. I use filtered tap water, quite soft. Low-mineral bottled water works well too; very hard water makes everything taste flat.",
      },
    ],
    followers: ["hana", "priya"],
    replies: [
      {
        by: "hana",
        text: "Tried it this morning on a washed Ethiopian. Best cup I've had at home. Thank you!",
        react: { love: 3 },
      },
      {
        by: "oliver",
        text: "Why water just off the boil? I was told 92 °C is the rule.",
      },
      {
        by: "tomasz",
        re: 1,
        text: '@oliver for light roasts hotter water extracts more sweetness. For darker roasts I drop to about 90. The "rule" is more of a starting point.',
        react: { like: 4 },
      },
      {
        by: "jonas",
        text: "Saving this. I always forget the bloom swirl.",
      },
      {
        by: "leo",
        text: "Does this work with the plastic V60? That's the one I can afford.",
      },
      {
        by: "tomasz",
        re: 4,
        text: "@leo the plastic one is honestly great. It holds heat better than ceramic. Same recipe.",
        react: { like: 5 },
      },
    ],
  },
  {
    forum: "filter",
    by: "leo",
    title: "Why does my pour-over taste sour and empty?",
    daysAgo: 21,
    edits: [
      {
        after: "end",
        title: "[Solved] Why does my pour-over taste sour and empty?",
        append:
          "**Edit:** solved by brewing slower: finer grind and pouring in pulses. Thanks everyone!",
      },
    ],
    text: `My V60 cups taste sour and kind of watery, like tea that was not steeped long enough.

15 g coffee, 250 g water, finishes in about **1:50**. I grind at home with a blade grinder, and the beans are a medium roast from two weeks ago.`,
    replies: [
      {
        by: "tomasz",
        text: `1:50 is fast for 250 g. That alone explains sour and empty. Grind finer until it lands near 3:00.

This one-cup technique video shows the pace you are aiming for:

!youtube(1oB1oDrDkHM)`,
        react: { like: 4 },
      },
      {
        by: "hana",
        text: "Also check your kettle. If you pour from a regular kettle, the water comes out too fast and pushes through the bed.",
      },
      {
        by: "leo",
        re: 1,
        text: "...it is a regular kettle. Is a gooseneck really necessary?",
      },
      {
        by: "nadia",
        re: 2,
        text: "Not necessary, but it helps a lot. Until then, pour slowly in small pulses and you will get most of the benefit.",
        react: { like: 3 },
      },
      {
        by: "leo",
        wait: 20,
        text: "Ground longer and poured in pulses: 2:50, and it tastes like actual fruit. Wow. Now I want a real grinder...",
        react: { love: 4, wow: 1 },
      },
    ],
  },

  // Cold brew -------------------------------------------------------------------
  {
    forum: "coldbrew",
    by: "jonas",
    title: "Cold brew concentrate ratio for summer?",
    daysAgo: 9,
    text: `Summer is coming and I want a big jar of concentrate in the fridge.

What ratio do you use, and for how long? Last year I did 1:8 for 24 hours and it was muddy and a bit bitter.`,
    replies: [
      {
        by: "dev",
        text: `I do **1:5 for concentrate**, coarse grind, 16-18 hours in the fridge, then dilute 1:1 with water or milk. Past 20 hours it gets woody.

Filter twice: once through a sieve, then a paper filter. That fixes the mud.`,
        react: { like: 5 },
        edits: [
          {
            after: 2,
            append:
              "Edit: forgot the beans. Medium to dark roasts work best; light roasts taste flat cold.",
          },
        ],
      },
      {
        by: "sofia",
        text: "Try adding a pinch of salt when you dilute. Sounds weird, takes the edge off.",
        react: { wow: 2 },
      },
      {
        by: "jonas",
        re: 0,
        text: "Double filtering, of course. Doing 1:5 for 18 hours this weekend.",
      },
      {
        by: "jonas",
        wait: 44,
        text: `Report: 1:5, 18 hours, double filtered. Smooth and chocolatey, no mud.

![First glass of the batch, with milk](icedCoffee)

[x] Concentrate in the fridge
[x] Ice cube tray of coffee so it doesn't water down
[ ] Try @sofia's salt trick`,
        react: { like: 4, love: 2 },
        edits: [
          {
            after: 26,
            text: `Report: 1:5, 18 hours, double filtered. Smooth and chocolatey, no mud.

![First glass of the batch, with milk](icedCoffee)

[x] Concentrate in the fridge
[x] Ice cube tray of coffee so it doesn't water down
[x] Try @sofia's salt trick

**Edit:** tried the salt. A tiny pinch per glass really does take the edge off. Converted.`,
          },
        ],
      },
    ],
  },

  // Grinders --------------------------------------------------------------------
  {
    forum: "grinders",
    by: "leo",
    title: "Upgrading from a blade grinder on a student budget",
    daysAgo: 16,
    text: `I have a blade grinder and my coffee is inconsistent no matter what. What is the cheapest real improvement?

I mostly make pour-over and AeroPress. Espresso is not in my budget right now.`,
    replies: [
      {
        by: "tomasz",
        text: "For filter only: a **hand grinder** with steel burrs. Same cup quality as electric grinders that cost three times as much, you just do the cranking.",
        react: { like: 6 },
      },
      {
        by: "dev",
        text: "Buy second-hand if you can. Grinders last forever, and people upgrade all the time. Check the burrs for chips and you are fine.",
      },
      {
        by: "oliver",
        text: "Devil's advocate: a blade grinder plus a cheap sieve to remove fines gets you surprisingly close.",
      },
      {
        by: "tomasz",
        re: 2,
        text: "@oliver close-ish, but you throw away a third of your coffee. A hand grinder pays for itself in beans.",
        react: { like: 3 },
      },
      {
        by: "leo",
        wait: 70,
        text: "Found a used hand grinder from a member of a local group, burrs look perfect. Thanks all!",
        react: { love: 5 },
      },
    ],
  },

  // Machines --------------------------------------------------------------------
  {
    forum: "machines",
    by: "ines",
    title: "How often should I descale, and with what?",
    daysAgo: 14,
    text: `The manual says "descale regularly", which is not very helpful. How often, and what should I use? Vinegar?`,
    replies: [
      {
        by: "nadia",
        text: `**Not vinegar.** It is hard to rinse out and can damage seals in espresso machines.

How often depends on your water. Use a citric-acid based descaler, and ideally get a cheap water hardness strip to know where you stand.`,
        react: { like: 5 },
      },
      {
        by: "dev",
        text: "Even better: use softer water from the start and you will rarely need to descale. Prevention beats cure.",
      },
      {
        by: "ines",
        re: 0,
        text: "Good thing I asked, vinegar was going in tonight 😬",
        react: { haha: 4 },
      },
      {
        by: "maya",
        text: "For a rough schedule: hard water every 1-2 months, soft water every 4-6. Write the date on a sticker on the machine so you remember.",
        react: { like: 3 },
      },
    ],
  },

  // Roasting --------------------------------------------------------------------
  {
    forum: "roasting",
    by: "dev",
    title: "First roast with a popcorn popper - notes",
    daysAgo: 11,
    text: `Did my first roast this weekend with a hot-air popcorn popper on the balcony.

- 80 g green beans per batch
- First crack around 4:30
- Pulled at about 5:45, just after first crack ended
- Cooled in a metal colander, shaking

![The first batch, two days after roasting](beansPile)

Rested two days and brewed as pour-over. Bright and a little grassy, but *very* drinkable for a first try. Smoke was manageable outdoors; do not try this in a small kitchen.`,
    react: { wow: 4, like: 5 },
    followers: ["oliver", "jonas"],
    replies: [
      {
        by: "maya",
        text: "Grassy usually means a bit underdeveloped. Try another 30-45 seconds after first crack next time.",
        react: { like: 3 },
      },
      {
        by: "jonas",
        text: "This is how it starts. In a year you will own a drum roaster.",
      },
      {
        by: "dev",
        re: 1,
        text: "@jonas don't, my partner is reading this forum.",
        react: { haha: 8 },
      },
      {
        by: "dev",
        re: 0,
        wait: 72,
        text: `@maya batch two, +40 seconds: grassiness gone, way more sweetness. Logging everything in a spreadsheet now.

![Batch two, a little darker and much more even](beansBowl)`,
        react: { like: 4 },
      },
    ],
  },

  // Beans -------------------------------------------------------------------------
  {
    forum: "beans",
    by: "nadia",
    title: "What are you drinking this week?",
    daysAgo: 3,
    text: "The weekly thread. Bean, roaster or origin, how you brew it, and one line on how it tastes.",
    react: { like: 4 },
    replies: [
      {
        by: "tomasz",
        text: "Washed Ethiopian, V60. Jasmine and lemon tea. Very happy.",
      },
      {
        by: "maya",
        text: `A Brazilian natural for espresso. Milk chocolate and hazelnut, foolproof.

![This morning's cappuccino](cappuccino)`,
      },
      {
        by: "sofia",
        text: "Same as @maya but in flat whites. Tastes like a chocolate bar.",
        react: { haha: 1 },
      },
      {
        by: "jonas",
        text: "Colombian as cold brew concentrate. Caramel, almost no acidity.",
      },
      {
        by: "hana",
        text: "A Kenyan on my Kalita. Blackcurrant, really juicy.",
        react: { wow: 2 },
        edits: [
          {
            after: 5,
            append:
              "Edit: from a small roaster two streets away. They roast on Mondays, so I go on Wednesdays.",
          },
        ],
      },
      {
        by: "oliver",
        text: "Supermarket dark roast, French press. Tastes like coffee. Fight me.",
        react: { haha: 7 },
      },
      {
        by: "nadia",
        re: 5,
        text: "@oliver no fighting allowed, it's in the guidelines 😄",
        react: { haha: 5 },
      },
    ],
  },

  // Off-topic -----------------------------------------------------------------------
  {
    forum: "offtopic",
    by: "sofia",
    title: "Show us your favourite mug",
    daysAgo: 6,
    text: `Not the most expensive one, the one you always reach for. Mine is a plain white cup on a blue saucer from my grandmother's kitchen. The saucer is chipped, the cup is too small for latte art, and it's perfect for Sunday mornings.

![My grandmother's cup and saucer](mugOnSaucer)`,
    react: { love: 6 },
    replies: [
      {
        by: "hana",
        text: "A handmade one from a ceramics class. It is lopsided and I love it.",
        react: { love: 3 },
      },
      {
        by: "leo",
        text: "Free mug from a careers fair. Holds a lot of coffee, which is what matters.",
        react: { haha: 4 },
      },
      {
        by: "tomasz",
        text: "A small glass cup, so I can see the colour of the brew. Very nerdy, I know.",
      },
      {
        by: "ines",
        text: "A tiny espresso cup I stole from... I mean, bought at a café in Porto.",
        react: { haha: 6 },
      },
    ],
  },
  {
    forum: "offtopic",
    by: "deals",
    title: "ESPRESSO MACHINES 80% OFF!!! LIMITED STOCK",
    daysAgo: 1.2,
    text: `Best prices on all espresso machines and grinders, **80% OFF** today only!!!

Visit our shop and order now, free delivery, best deals every day. Contact us for wholesale.`,
    reportedBy: [
      {
        by: "nadia",
        description:
          "Spam - new account advertising a shop, posted in several places.",
      },
      { by: "hana", description: "Looks like a scam shop." },
    ],
    replies: [
      {
        by: "oliver",
        text: "80% off a new machine is not a deal, it is a warning sign. Reported.",
        react: { like: 6 },
      },
    ],
  },
];
