/**
 * What the demo forum holds: a coffee community with announcements, welcomes,
 * help threads whose best answers get marked, a debate that gets heated and
 * then closed, recipes, a weekly thread and one spam post the members report.
 * Staff warn the spammer and the member who crossed the line in the debate,
 * and hide the spam. Topics that show off a kind of poll are in
 * `poll-topics.ts`, and the ones staff merge, split and rename in
 * `moderation-topics.ts`. Two topics are written in Polish. Every post with
 * text carries a translation into the other language. Some posts run into the word
 * filters (`filters.ts`): words masked, posts held for approval, spam refused. Posts use the Markdown-like
 * syntax of `lib/rich-text.ts`; `@handle` mentions a member from `people.ts`.
 */
import type { QuestionForm } from "../../../packages/api/src/content/containers/questions";
import type { DemoTranslation } from "../lib/translations";
import type { DemoWarning } from "../warnings";
import type { DemoPoll } from "./polls";
import type { DemoTopicForm } from "./topic-forms";

import { DEMO_MODERATION_TOPICS } from "./moderation-topics";
import { DEMO_POLL_TOPICS } from "./poll-topics";
import { GRINDERS_FORM, INTRODUCTIONS_FORM } from "./topic-forms";

export type DemoReaction =
  | "disagree"
  | "haha"
  | "like"
  | "love"
  | "sad"
  | "thanks"
  | "wow";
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
  /** `emoji:☕` or `icon:<phosphor-name>`. */
  icon: string;
  key: string;
  name: string;
  namePl: string;
  /** Names from `prefixes.ts` a topic here may have, in order. */
  prefixes?: string[];
  /** A new topic here needs one of them. */
  prefixRequired?: boolean;
  /**
   * Makes the forum a link: a site path or an `https://` address. It refuses
   * topics, so none of `DEMO_TOPICS` may name it.
   */
  redirectUrl?: string;
  /** Lets polls here show their results to readers who have not voted. */
  resultsBeforeVote?: boolean;
  /**
   * Lets topic starters mark a best answer here. Unset forums inherit from
   * their parent, and the top level defaults to off.
   */
  solutions?: "disabled" | "enabled";
  /**
   * Questions its topics answer. With templates every topic posted here needs
   * a `form`, and staff cannot split a topic here.
   */
  topicForm?: QuestionForm;
}

/**
 * What the word filters (`filters.ts`) do to a post, for the seeder. Masking
 * needs nothing here; it just happens.
 */
export interface DemoFiltered {
  /**
   * Held for approval and left in ModCP → Approvals. Unset: staff
   * approve a held post at once, like any post the link rules hold.
   */
  keepInQueue?: boolean;
  /**
   * Refused (`422`): the author tries again with this. Refused again, they
   * give up and the post is never saved.
   */
  retry?: { text: string; title?: string };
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
  filtered?: DemoFiltered;
  /** Index of an earlier reply in the same topic this one answers. */
  re?: number;
  /** How many members react, and how. Unset: a few likes, at random. */
  react?: DemoReactions;
  text: string;
  /** Its saved translation; see `lib/translations.ts`. */
  translation?: DemoTranslation;
  /** Hours after the previous post in the thread. Unset: a natural gap. */
  wait?: number;
  /** Staff warn the author for it, a few hours later. */
  warning?: DemoWarning;
}

/**
 * A reply marked as the topic's best answer. Only in forums with
 * `solutions: "enabled"`; the reply and every reply above it must be public.
 */
export interface DemoAnswer {
  /** Hours after the thread goes quiet. Unset: within a few hours. */
  after?: number;
  /**
   * A moderator chooses it, for a starter who never came back; it lands in
   * the moderator log. Unset: the topic's starter.
   */
  byStaff?: boolean;
  /** Index of the reply. */
  reply: number;
}

/**
 * Something staff do to a topic after it is posted, `after` hours later
 * (`"end"`: once the thread has gone quiet). Each one shows in the timeline
 * between the replies, such as "staff pinned this".
 */
interface DemoModerationStep {
  after: "end" | number;
}

export type DemoModeration =
  | (DemoModerationStep & { action: "pin" | "unpin" })
  | (DemoModerationStep & {
      action: "move";
      /** Key of the forum it moves to. */
      to: string;
    })
  | (DemoModerationStep & {
      action: "retag";
      /** Keys of `DEMO_TAGS`: the whole new list. */
      tags: string[];
    })
  | (DemoModerationStep & { action: "prefix"; prefix: null | string })
  | (DemoModerationStep & { action: "retitle"; title: string })
  | (DemoModerationStep & {
      action: "merge";
      /**
       * Title in the data of an older, open topic in the same forum. It gets
       * all the replies, and this topic closes. Not for a topic with a poll,
       * an answer or replies waiting for approval.
       */
      into: string;
    })
  | (DemoModerationStep & {
      action: "split";
      /** Plain text of the new topic, which staff write. */
      introduction: string;
      /** Indexes of top-level replies; the answers under them move along. */
      replies: number[];
      title: string;
      translation: DemoTranslation;
    });

export interface DemoTopic {
  /** Marked as the best answer, before any close or hide. */
  answer?: DemoAnswer;
  by: string;
  /**
   * Staff close it to new replies once the thread goes quiet, this many
   * hours later, and with `reopenAfter` open it again that many hours after
   * closing it.
   */
  closed?: { after: number; reopenAfter?: number };
  /** When it was posted, in days before now on a 42-day timeline (`--days` scales it). */
  daysAgo: number;
  edits?: DemoEdit[];
  filtered?: DemoFiltered;
  /** Members who follow without replying. */
  followers?: string[];
  /** Answers to the forum's `topicForm`. */
  form?: DemoTopicForm;
  forum: string;
  /**
   * Staff hide it from the site with this reason, this many hours after the
   * reports and warning are dealt with. Its author and moderators still see it.
   */
  hidden?: { after: number; reason: string };
  /** What staff do to it later, in order; see {@link DemoModeration}. */
  moderation?: DemoModeration[];
  poll?: DemoPoll;
  /** One of the forum's `prefixes`. */
  prefix?: string;
  react?: DemoReactions;
  replies: DemoReply[];
  /** Members who report the topic to the moderators. */
  reportedBy?: { by: string; description: string }[];
  /**
   * Labels the author suggests while writing, because the vocabulary lacks
   * them. They go on the topic waiting for staff; see `tags.ts` for which are
   * approved, merged or left waiting.
   */
  suggestTags?: string[];
  /** Keys of `DEMO_TAGS` the author picks, in order. */
  tags?: string[];
  text: string;
  title: string;
  /** Its saved translation; see `lib/translations.ts`. */
  translation?: DemoTranslation;
  /** Staff warn the author for it, after the reports come in; the warning resolves the first. */
  warning?: DemoWarning;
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
        prefixes: ["Official", "Event", "Survey"],
        name: "Announcements",
        namePl: "Ogłoszenia",
        description: "Updates, rules and events from the team.",
        descriptionPl: "Aktualności, zasady i wydarzenia od zespołu.",
        icon: "emoji:📣",
        color: "hsl(0, 67%, 55%)",
      },
      {
        key: "introductions",
        topicForm: INTRODUCTIONS_FORM,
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
    // Troubleshooting questions: starters mark the reply that fixed it.
    solutions: "enabled",
    children: [
      {
        key: "espresso",
        prefixes: ["Question", "Guide", "Recipe"],
        name: "Espresso",
        namePl: "Espresso",
        description: "Dialing in, puck prep, milk drinks and latte art.",
        descriptionPl: "Ustawianie mielenia, przygotowanie, napoje mleczne.",
        icon: "emoji:🎯",
        color: "hsl(30, 99%, 31%)",
      },
      {
        key: "filter",
        prefixes: ["Question", "Guide", "Recipe"],
        name: "Pour-over & filter",
        namePl: "Przelew i filtr",
        description: "V60, Chemex, AeroPress, batch brewers and friends.",
        descriptionPl: "V60, Chemex, AeroPress, ekspresy przelewowe i reszta.",
        icon: "emoji:💧",
        color: "hsl(185, 97%, 29%)",
      },
      {
        key: "coldbrew",
        prefixes: ["Question", "Guide", "Recipe"],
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
    solutions: "enabled",
    children: [
      {
        key: "grinders",
        prefixes: ["Question", "Problem", "Guide"],
        prefixRequired: true,
        topicForm: GRINDERS_FORM,
        name: "Grinders",
        namePl: "Młynki",
        description: "Burrs, retention, upgrades and maintenance.",
        descriptionPl: "Żarna, retencja, ulepszenia i konserwacja.",
        icon: "emoji:🌀",
        color: "hsl(271, 67%, 60%)",
      },
      {
        key: "machines",
        prefixes: ["Question", "Problem", "Guide"],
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
    prefixes: ["Discussion", "Tasting notes"],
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
        prefixes: ["Roast log", "Deal"],
        name: "Home roasting",
        namePl: "Palenie w domu",
        description: "Popcorn poppers to drum roasters: logs, profiles, smoke.",
        descriptionPl: "Od prażarek do popcornu po bębny: notatki i profile.",
        icon: "emoji:🔥",
        color: "hsl(1, 91%, 66%)",
      },
      {
        key: "varieties",
        name: "Coffee variety catalog",
        namePl: "Katalog odmian kawy",
        description: "Look up a variety on the World Coffee Research site.",
        descriptionPl: "Sprawdź odmianę na stronie World Coffee Research.",
        icon: "emoji:🌱",
        color: "hsl(137, 66%, 33%)",
        redirectUrl: "https://varieties.worldcoffeeresearch.org/",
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
    // For the milk poll in `poll-topics.ts`.
    resultsBeforeVote: true,
  },
  {
    key: "blog",
    name: "Brew Notes blog",
    namePl: "Blog Brew Notes",
    description: "Guides and stories from the community blog.",
    descriptionPl: "Poradniki i historie z bloga społeczności.",
    icon: "emoji:📰",
    color: "hsl(215, 81%, 52%)",
    redirectUrl: "/blog",
  },
];

export const DEMO_TOPICS: DemoTopic[] = [
  {
    forum: "announcements",
    by: "staff",
    title: "Welcome to the community - start here",
    tags: ["announcement", "beginner"],
    moderation: [{ action: "pin", after: 0.2 }],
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
    translation: {
      locale: "pl",
      title: "Witajcie w społeczności - zacznijcie tutaj",
      text: `Cześć wszystkim, witajcie! To miejsce do rozmów o kawie w domu: o parzeniu, kupowaniu sprzętu i o tym, jak czasem zmarnować paczkę dobrych ziaren w drodze do świetnej filiżanki.

## Gdzie pisać

- **Przedstaw się** - przywitaj się i napisz, co parzysz.
- **Parzenie** - przepisy i rozwiązywanie problemów, osobno dla każdej metody.
- **Sprzęt** - przed zakupem i po nim.
- **Ziarna i palenie** - co pijesz i jak palisz w domu.

## Jak dostać dobrą odpowiedź

Gdy prosisz o pomoc, podaj **młynek, ekspres lub zaparzacz, ilość kawy, ilość naparu i czas**. „Nie smakuje mi” trudno naprawić, a „18 g kawy, 40 g naparu w 19 sekund, kwaśne” już łatwo.

!info Obserwuj temat, żeby dostawać powiadomienia o nowych odpowiedziach. Tematy, które zakładasz lub w których odpowiadasz, obserwujesz automatycznie.

Miłej lektury i dzięki, że tu jesteście.`,
    },
    react: { love: 7, like: 3 },
    replies: [
      {
        by: "nadia",
        text: "Thanks for setting this up! The tip about posting dose, yield and time should be pinned everywhere.",
        translation: {
          locale: "pl",
          text: `Dzięki za to miejsce! Rada o podawaniu ilości kawy, naparu i czasu powinna wisieć przypięta wszędzie.`,
        },
        react: { like: 4 },
      },
      {
        by: "tomasz",
        text: "Happy to be here. Coffee forums are my favourite corner of the internet.",
        translation: {
          locale: "pl",
          text: `Fajnie tu być. Fora o kawie to mój ulubiony zakątek internetu.`,
        },
      },
      {
        by: "ines",
        text: "Just joined. I have no idea what yield means yet, but I will find out!",
        translation: {
          locale: "pl",
          text: `Właśnie dołączyłam. Nie mam jeszcze pojęcia, co to jest uzysk, ale się dowiem!`,
        },
        react: { haha: 2, love: 3 },
      },
      {
        by: "maya",
        re: 2,
        text: "@ines yield is just how much liquid espresso ends up in the cup, by weight. Put a scale under the cup and you are already ahead of most people.",
        translation: {
          locale: "pl",
          text: `@ines uzysk to po prostu waga espresso, które trafia do filiżanki. Postaw pod nią wagę i już wyprzedzasz większość ludzi.`,
        },
        react: { like: 5 },
      },
      {
        by: "ines",
        re: 3,
        text: "Oh, that is simple. Ordering a scale now, thank you!",
        translation: {
          locale: "pl",
          text: `O, to proste. Już zamawiam wagę, dziękuję!`,
        },
      },
    ],
  },
  {
    forum: "announcements",
    by: "staff",
    title: "Community guidelines",
    prefix: "Official",
    tags: ["announcement"],
    moderation: [{ action: "pin", after: 0.5 }],
    daysAgo: 41.8,
    text: `A few short rules, so this stays a friendly place.

1. Be kind. Everyone started with sour shots.
2. No selling or advertising outside the marketplace threads.
3. Stay on topic in help threads; start a new topic for a new question.
4. Use **Report** on anything that breaks these rules. Moderators see every report.

!warning Repeated spam gets the account suspended without warning.

Questions about the rules? Reply here.`,
    translation: {
      locale: "pl",
      title: "Zasady społeczności",
      text: `Kilka krótkich zasad, żeby było tu miło.

1. Bądź życzliwy. Każdy zaczynał od kwaśnych espresso.
2. Nie sprzedawaj i nie reklamuj niczego poza wątkami giełdowymi.
3. W wątkach z pytaniami trzymaj się tematu, a z nowym pytaniem załóż nowy temat.
4. Gdy coś łamie te zasady, użyj opcji **Zgłoś**. Moderatorzy widzą każde zgłoszenie.

!warning Za powtarzający się spam zawieszamy konto bez ostrzeżenia.

Masz pytania o zasady? Odpowiedz tutaj.

**Aktualizacja:** gdy dostaniesz odpowiedź na swoje pytanie, oznacz ją jako rozwiązanie. Następna osoba z tym samym problemem od razu ją znajdzie.`,
    },
    react: { like: 6 },
    edits: [
      {
        after: 340,
        append:
          "**Update:** once your question is answered, use **Mark as answer** on the reply that solved it, so the next person with the same problem finds it right away.",
      },
    ],
    replies: [
      {
        by: "oliver",
        text: "Is linking to a roaster I like counted as advertising?",
        translation: {
          locale: "pl",
          text: `Czy link do palarni, którą lubię, to już reklama?`,
        },
      },
      {
        by: "nadia",
        re: 0,
        text: "@oliver sharing a roaster you buy from is fine. Posting the same shop link in ten threads is not. Use your judgement and you will be fine.",
        translation: {
          locale: "pl",
          text: `@oliver polecenie palarni, w której kupujesz, jest w porządku. Wklejanie linku do tego samego sklepu w dziesięciu wątkach już nie. Kieruj się rozsądkiem i będzie dobrze.`,
        },
        react: { like: 4 },
      },
      {
        by: "oliver",
        re: 1,
        text: "Fair enough, thanks.",
        translation: {
          locale: "pl",
          text: `Jasne, dzięki.`,
        },
      },
    ],
  },

  {
    forum: "announcements",
    by: "staff",
    title: "Meetup recap: our first community coffee morning",
    prefix: "Event",
    tags: ["announcement", "meetups"],
    daysAgo: 7,
    text: `Thank you to everyone who came on Saturday! Fourteen of us took over the back room of the café downstairs, and it turned into a three-hour tasting session.

![The back room on Saturday morning](cafeCrowd)

## What we did

- A blind tasting of four espressos, voted by everyone.
- @sofia ran a latte art corner with a spare jug and a lot of patience.
- @dev brought his popcorn popper roasts and talked us through his logs.

![Cheers from the latte art corner](latteCheers)

We will do this again next month. Reply with a Saturday that works for you, and say if you want to bring something to taste.`,
    translation: {
      locale: "pl",
      title: "Relacja z naszego pierwszego kawowego poranka",
      text: `Dziękujemy wszystkim, którzy przyszli w sobotę! Czternaście osób zajęło zaplecze kawiarni na dole i zrobiła się z tego trzygodzinna degustacja.

![Zaplecze kawiarni w sobotę rano](cafeCrowd)

## Co robiliśmy

- Degustacja czterech espresso w ciemno, z głosowaniem.
- @sofia prowadziła kącik latte art z zapasowym dzbankiem i ogromem cierpliwości.
- @dev przyniósł kawy wypalone w maszynce do popcornu i opowiedział o swoich notatkach.

![Pozdrowienia z kącika latte art](latteCheers)

Za miesiąc powtarzamy. Napisz w odpowiedzi, która sobota ci pasuje i czy chcesz przynieść coś do spróbowania.

**Aktualizacja:** następne spotkanie w pierwszą sobotę przyszłego miesiąca, w tym samym miejscu, od 10:00.`,
    },
    react: { love: 5, like: 3, thanks: 2 },
    followers: ["hana", "priya"],
    edits: [
      {
        after: 20,
        append:
          "**Update:** the next meetup is on the first Saturday of next month, same place, from 10:00.",
      },
    ],
    replies: [
      {
        by: "maya",
        text: "That blind tasting was humbling. I picked the supermarket blend as my favourite and I will never live it down.",
        translation: {
          locale: "pl",
          text: `Ta degustacja w ciemno uczy pokory. Za najlepszą uznałam mieszankę z supermarketu i nigdy mi tego nie zapomną.`,
        },
        react: { haha: 6 },
      },
      {
        by: "oliver",
        re: 0,
        text: "@maya for the record, I said nothing. Loudly.",
        translation: {
          locale: "pl",
          text: `@maya dla porządku: nic nie powiedziałem. Głośno.`,
        },
        react: { haha: 4 },
      },
      {
        by: "ines",
        text: "My first meetup and everyone was so welcoming. @sofia, I poured a heart that looked like a heart!",
        translation: {
          locale: "pl",
          text: `Moje pierwsze spotkanie i wszyscy byli tacy mili. @sofia, wyszło mi serce, które wyglądało jak serce!`,
        },
        react: { love: 3 },
      },
      {
        by: "sofia",
        re: 2,
        text: "@ines it was a great heart! Bring your own jug next time and we'll work on tulips.",
        translation: {
          locale: "pl",
          text: `@ines to było świetne serce! Następnym razem weź swój dzbanek i popracujemy nad tulipanami.`,
        },
      },
      {
        by: "leo",
        text: "Any Saturday works for me, as long as it's before exam season. Can I bring a cheap grinder to compare against the fancy ones?",
        translation: {
          locale: "pl",
          text: `Pasuje mi każda sobota, byle przed sesją. Mogę przynieść tani młynek i porównać go z tymi wypasionymi?`,
        },
      },
      {
        by: "dev",
        re: 4,
        text: "@leo yes please, a blind grinder test would be fun. I'll bring the same beans for everyone.",
        translation: {
          locale: "pl",
          text: `@leo tak, koniecznie, test młynków w ciemno to świetny pomysł. Przyniosę te same ziarna dla wszystkich.`,
        },
        react: { like: 3 },
      },
      {
        by: "nadia",
        text: "Going straight into my calendar so I don't miss the next one. Thanks for organising, everyone.",
        translation: {
          locale: "pl",
          text: `Od razu wpisuję do kalendarza, żeby nie przegapić następnego. Dzięki wszystkim za organizację.`,
        },
        react: { like: 3 },
      },
      {
        by: "hana",
        text: "!gif(goodJob)",
        react: { love: 4, like: 2 },
      },
    ],
  },

  {
    forum: "announcements",
    by: "staff",
    title: "Next meetup: what should we taste?",
    prefix: "Event",
    tags: ["announcement", "meetups"],
    // On top while members vote, taken down once the thread goes quiet.
    moderation: [
      { action: "pin", after: 1 },
      { action: "unpin", after: "end" },
    ],
    daysAgo: 4,
    text: `Same place, first weekend of next month, from 10:00. This time you pick the tasting and tell us whether Saturday or Sunday works better.

Vote for up to **two**. You can change your vote until the poll closes, and we will plan around the winners.`,
    translation: {
      locale: "pl",
      title: "Następne spotkanie: co degustujemy?",
      text: `To samo miejsce, pierwszy weekend przyszłego miesiąca, od 10:00. Wybierzcie, co degustujemy, i dajcie znać, czy bardziej pasuje wam sobota, czy niedziela.

Możesz zagłosować na najwyżej **dwie** opcje. Głos da się zmienić do końca ankiety, a plan ułożymy pod zwycięzców.`,
    },
    poll: {
      title: "Plan our next tasting",
      description: "Pick the coffees and tell us when you can make it.",
      question: "What should we taste at the next meetup?",
      options: [
        "Blind espresso round two",
        "Light roast pour-over flight",
        "Cold brew and iced filter side by side",
        "Grinder showdown, same beans",
      ],
      maxChoices: 2,
      additionalQuestions: [
        {
          question: "Which day works best for you?",
          options: ["Saturday", "Sunday", "Either day"],
          optional: true,
        },
      ],
      allowVoteChange: true,
      closesInDays: 6,
      votes: {
        maya: [[0, 3], [0]],
        tomasz: [[1, 3], [1]],
        ines: [[0], [2]],
        dev: [[3], [0]],
        sofia: [[0, 1], [1]],
        jonas: [[2, 3], [2]],
        priya: [[0, 3], [0]],
        leo: [[3], [1]],
        // Skips the optional question.
        hana: [[1, 2], []],
        oliver: [[0, 1], [0]],
        nadia: [[3], [1]],
      },
    },
    react: { like: 4, love: 2 },
    followers: ["hana", "priya"],
    replies: [
      {
        by: "leo",
        text: "Grinder showdown please. I am bringing my second-hand hand grinder to defend its honour.",
        translation: {
          locale: "pl",
          text: `Poproszę pojedynek młynków. Przyniosę swój używany ręczny i będę bronić jego honoru.`,
        },
        react: { haha: 3, like: 2 },
      },
      {
        by: "oliver",
        re: 0,
        text: "@leo voted light roast flight. Yes, me. Don't make it weird.",
        translation: {
          locale: "pl",
          text: `@leo ja na zestaw jasno palonych. Tak, ja. Bez komentarzy.`,
        },
        react: { haha: 6 },
      },
      {
        by: "maya",
        text: "Round two of the blind espresso, because I need my revenge on the supermarket blend.",
        translation: {
          locale: "pl",
          text: `Druga runda espresso w ciemno, bo muszę się odegrać na mieszance z supermarketu.`,
        },
        react: { haha: 2 },
      },
    ],
  },
  {
    forum: "announcements",
    by: "staff",
    title: "How to format your posts - a quick cheat sheet",
    tags: ["announcement", "beginner"],
    // A reference page: questions go in their own topics.
    closed: { after: 2 },
    daysAgo: 40,
    text: `The editor can do a lot more than plain text. Here is everything in one place, so your recipes and gear reviews are easy to read.

## Text

**Bold** for the important bits, *italic* for asides, ~~strikethrough~~ for things you've changed your mind about, ++underline++ sparingly, and \`inline code\` for grinder settings like \`2.4.1\`.

Links work too: [Wikipedia on espresso](https://en.wikipedia.org/wiki/Espresso).

## Lists

- Bullet lists for ingredients
- or for gear

1. Numbered lists
2. for recipe steps

[x] Task lists
[ ] for your dial-in checklist

## Quotes and mentions

Type @ and a name to mention someone, like @nadia, and they get a notification. To answer part of a post, quote it:

> Change one thing at a time.
>
> The best advice on this forum, from @tomasz.

## Tables

| Method | Ratio | Time |
|---|---|---|
| Espresso | 1:2 | 25-30 s |
| V60 | 1:16 | 3:00 |
| Cold brew | 1:5 | 18 h |

## Panels

!info An info panel for tips.

!warning A warning panel for things that can go wrong, like descaling with vinegar.

!success A success panel once something is solved.

---

## Code blocks

Handy for roast logs:

\`\`\`
00:00  charge at 200 °C
08:40  first crack
10:30  drop
\`\`\`

Pick a language at the top of the block and the code gets colors. You can also name the file and number the lines. Readers can copy it with one click:

\`\`\`json recipe.json
{
  "method": "V60",
  "dose": 15,
  "water": 250,
  "grind": "medium-fine"
}
\`\`\``,
    translation: {
      locale: "pl",
      title: "Jak formatować posty - szybka ściągawka",
      text: `Edytor potrafi dużo więcej niż zwykły tekst. Oto wszystko w jednym miejscu, żeby twoje przepisy i recenzje sprzętu dobrze się czytało.

## Tekst

**Pogrubienie** na rzeczy ważne, *kursywa* na dygresje, ~~przekreślenie~~ na to, co do czego zmieniłeś zdanie, ++podkreślenie++ z umiarem, a \`kod w tekście\` na ustawienia młynka, np. \`2.4.1\`.

Linki też działają: [Wikipedia o espresso](https://en.wikipedia.org/wiki/Espresso).

## Listy

- Listy punktowane na składniki
- albo na sprzęt

1. Listy numerowane
2. na kolejne kroki przepisu

[x] Listy zadań
[ ] do ustawiania nowej kawy

## Cytaty i wzmianki

Wpisz @ i imię, żeby kogoś oznaczyć, np. @nadia, a ta osoba dostanie powiadomienie. Żeby odpowiedzieć na fragment posta, zacytuj go:

> Zmieniaj jedną rzecz naraz.
>
> Najlepsza rada na tym forum, autor: @tomasz.

## Tabele

| Metoda | Proporcja | Czas |
|---|---|---|
| Espresso | 1:2 | 25-30 s |
| V60 | 1:16 | 3:00 |
| Cold brew | 1:5 | 18 h |

## Panele

!info Panel informacyjny na wskazówki.

!warning Panel ostrzegawczy na to, co może pójść źle, np. odkamienianie octem.

!success Panel sukcesu, gdy coś już się udało rozwiązać.

---

## Bloki kodu

Przydają się do notatek z palenia:

\`\`\`
00:00  charge at 200 °C
08:40  first crack
10:30  drop
\`\`\`

Wybierz język u góry bloku, a kod dostanie kolory. Możesz też nazwać plik i ponumerować linie. Czytelnicy skopiują całość jednym kliknięciem:

\`\`\`json recipe.json
{
  "method": "V60",
  "dose": 15,
  "water": 250,
  "grind": "medium-fine"
}
\`\`\``,
    },
    react: { like: 5, love: 2, thanks: 3 },
    followers: ["maya", "sofia", "dev", "jonas"],
    replies: [
      {
        by: "tomasz",
        text: "The table is going straight into my recipe posts. Thanks!",
        translation: {
          locale: "pl",
          text: `Tabela od razu trafia do moich postów z przepisami. Dzięki!`,
        },
        react: { like: 2 },
      },
      {
        by: "oliver",
        text: `> ~~strikethrough~~ for things you've changed your mind about

I'll be using this one a lot.`,
        translation: {
          locale: "pl",
          text: `> ~~przekreślenie~~ na to, co do czego zmieniłeś zdanie

Tego będę używać bardzo często.`,
        },
        react: { haha: 5 },
      },
      {
        by: "nadia",
        text: "If something doesn't look the way you expect, start a topic and we'll take a look.",
        translation: {
          locale: "pl",
          text: `Jeśli coś wygląda inaczej, niż się spodziewasz, załóż temat, a zerkniemy.`,
        },
        react: { like: 2 },
      },
    ],
  },

  {
    forum: "introductions",
    by: "ines",
    title: "Hello from Lisbon - complete beginner",
    form: { template: "hello", answers: { beginner: "yes" } },
    tags: ["beginner"],
    daysAgo: 38,
    text: `Hi all! I'm Inês. I've been drinking café from the pastelaria downstairs for years, and this month I finally bought a small espresso machine for home.

![The café downstairs, where my coffee habit started](cafe)

So far every shot is either a gusher or sour, sometimes both. Looking forward to learning from you!`,
    translation: {
      locale: "pl",
      title: "Pozdrowienia z Lizbony - zupełnie początkująca",
      text: `Cześć! Jestem Inês. Od lat piję café z pastelarii na dole, a w tym miesiącu w końcu kupiłam mały ekspres do domu.

![Kawiarnia na dole, od której zaczął się mój nałóg](cafe)

Na razie każde espresso albo leje się strumieniem, albo jest kwaśne, a czasem jedno i drugie. Chętnie się od was pouczę!`,
    },
    react: { love: 6, like: 2 },
    replies: [
      {
        by: "maya",
        text: "Welcome Inês! Gushers and sour shots are a rite of passage. When you are ready, post a help topic in Espresso with your grinder and numbers and we will sort it out.",
        translation: {
          locale: "pl",
          text: `Witaj, Inês! Strumienie i kwaśne espresso to chrzest bojowy. Gdy będziesz gotowa, załóż temat w dziale Espresso, podaj młynek i liczby, a coś poradzimy.`,
        },
        react: { like: 3 },
      },
      {
        by: "sofia",
        text: "Welcome! Lisbon has amazing coffee, you are in for a fun ride.",
        translation: {
          locale: "pl",
          text: `Witaj! Lizbona ma niesamowitą kawę, czeka cię świetna przygoda.`,
        },
      },
      {
        by: "hana",
        text: "Welcome 👋",
        translation: { locale: "pl", text: `Witaj 👋` },
      },
      {
        by: "ines",
        re: 0,
        text: "Thanks @maya, I will. I think my grinder might be the problem, it came free with the machine.",
        translation: {
          locale: "pl",
          text: `Dzięki, @maya, tak zrobię. Chyba winny jest młynek, był gratis do ekspresu.`,
        },
      },
      {
        by: "dev",
        re: 3,
        text: "Free grinders are usually the problem 😅 But try fresh beans first, that is the cheapest fix.",
        translation: {
          locale: "pl",
          text: `Darmowe młynki to zwykle właśnie problem 😅 Ale najpierw spróbuj świeżych ziaren, to najtańsza naprawa.`,
        },
        react: { haha: 3, like: 2 },
      },
    ],
  },
  {
    forum: "introductions",
    by: "hana",
    title: "Long-time lurker, finally saying hello",
    form: {
      template: "hello",
      answers: { beginner: "no", method: "Pour-over" },
    },
    daysAgo: 33.5,
    text: `I have been reading this forum since it opened, without an account. Mostly pour-over, a Kalita and a hand grinder. I learned more here than from any video.

Figured it was time to stop lurking and say thanks.`,
    translation: {
      locale: "pl",
      title: "Długo tylko czytałam, w końcu się witam",
      text: `Czytam to forum od samego początku, bez konta. Głównie przelewy, Kalita i ręczny młynek. Nauczyłam się tu więcej niż z jakiegokolwiek filmu.

Pora wyjść z ukrycia i podziękować.`,
    },
    react: { love: 4 },
    replies: [
      {
        by: "tomasz",
        text: "Welcome out of the shadows! A fellow Kalita person, nice.",
        translation: {
          locale: "pl",
          text: `Witaj po jasnej stronie! Kolejna osoba z Kalitą, super.`,
        },
      },
      {
        by: "nadia",
        text: "Lurkers are the best kind of members. Glad you said hi!",
        translation: {
          locale: "pl",
          text: `Ci, którzy długo czytają po cichu, są najlepsi. Fajnie, że się odzywasz!`,
        },
        react: { like: 2 },
      },
      {
        by: "leo",
        text: "!gif(goodMorning)",
        react: { haha: 2, love: 1 },
      },
    ],
  },

  // The other Introductions template: "Show your setup".
  {
    forum: "introductions",
    by: "dev",
    title: "My coffee corner, held together with tape",
    form: {
      template: "tour",
      answers: {
        method: "Pour-over",
        setup: "Popcorn popper, hand grinder, V60 and a kitchen scale",
      },
    },
    tags: ["home-setup"],
    daysAgo: 25,
    text: "Everything here is second-hand or fixed at least once. The popper roasts, the scale beeps when it feels like it, and the coffee is still better than at my office.",
    translation: {
      locale: "pl",
      title: "Mój kącik kawowy trzyma się na taśmie",
      text: `Wszystko tu jest z drugiej ręki albo choć raz naprawiane. Maszynka do popcornu pali kawę, waga pika, kiedy ma ochotę, a kawa i tak jest lepsza niż w biurze.`,
    },
    react: { love: 3, haha: 3 },
    replies: [
      {
        by: "maya",
        text: "The best setups always have tape somewhere.",
        translation: {
          locale: "pl",
          text: `W najlepszych zestawach zawsze jest gdzieś taśma.`,
        },
        react: { like: 3 },
      },
    ],
  },
  {
    forum: "introductions",
    by: "priya",
    title: "Hi from Bangalore - moka pot person, espresso-curious",
    form: { template: "hello", answers: { beginner: "yes", method: "Other" } },
    tags: ["beginner", "espresso"],
    daysAgo: 31,
    text: `Hi all! Priya here. I grew up with filter coffee made in a steel South Indian filter, and for the last few years my daily brew has been a moka pot.

I just bought my first espresso machine (a small single boiler), so expect a lot of questions. The moka pot is not going anywhere though.`,
    translation: {
      locale: "pl",
      title: "Cześć z Bengaluru - kawiarka na co dzień, espresso z ciekawości",
      text: `Cześć! Tu Priya. Wychowałam się na kawie ze stalowego południowoindyjskiego filtra, a od kilku lat na co dzień parzę w kawiarce.

Właśnie kupiłam pierwszy ekspres (mały, z jednym bojlerem), więc szykujcie się na mnóstwo pytań. Kawiarka i tak zostaje.`,
    },
    react: { like: 5, love: 1 },
    replies: [
      {
        by: "nadia",
        text: "Welcome, Priya! South Indian filter coffee is one of my favourite things. The Espresso forum is the place for questions, and nobody minds beginners.",
        translation: {
          locale: "pl",
          text: `Witaj, Priya! Południowoindyjska kawa z filtra to jedna z moich ulubionych rzeczy. Na pytania jest forum Espresso i nikomu nie przeszkadzają początkujący.`,
        },
        react: { like: 2 },
      },
      {
        by: "maya",
        text: "Welcome! A single boiler is a great way to learn. Tip for week one: weigh everything, both the coffee in and the espresso out.",
        translation: {
          locale: "pl",
          text: `Witaj! Ekspres z jednym bojlerem świetnie uczy. Rada na pierwszy tydzień: waż wszystko, i kawę przed parzeniem, i espresso w filiżance.`,
        },
      },
      {
        by: "tomasz",
        text: "A moka pot person! Do you take it off the heat early to avoid the sputter?",
        translation: {
          locale: "pl",
          text: `Ktoś od kawiarki! Zdejmujesz ją wcześniej z ognia, zanim zacznie pluć?`,
        },
      },
      {
        by: "priya",
        re: 2,
        text: `@tomasz yes, and I cool the base under cold water as soon as it starts gurgling. This video changed my moka pot completely:

!youtube(BfDLoIvb0w4)`,
        translation: {
          locale: "pl",
          text: `@tomasz tak, i chłodzę podstawę pod zimną wodą, gdy tylko zaczyna bulgotać. Ten film całkiem odmienił moją kawę z kawiarki:

!youtube(BfDLoIvb0w4)`,
        },
        react: { like: 4, wow: 1 },
      },
    ],
  },

  {
    forum: "espresso",
    by: "priya",
    title: "Shots running way too fast, even at the finest setting",
    prefix: "Question",
    tags: ["espresso", "grinders", "beginner"],
    answer: { reply: 0 },
    daysAgo: 30,
    text: `I need help. My shots run in about **12 seconds** no matter what I do.

- Machine: entry-level single boiler
- Grinder: entry-level burr grinder, already at the finest setting
- Basket: the double basket that came with it
- Recipe: 18 g in, 36 g out

They taste thin and sour. Is my grinder just not good enough for espresso?`,
    translation: {
      locale: "pl",
      title:
        "Espresso leci o wiele za szybko, nawet na najdrobniejszym mieleniu",
      text: `Potrzebuję pomocy. Espresso wylatuje w jakieś **12 sekund**, cokolwiek zrobię.

- Ekspres: podstawowy, z jednym bojlerem
- Młynek: podstawowy żarnowy, już na najdrobniejszym ustawieniu
- Sitko: podwójne, z zestawu
- Przepis: 18 g kawy, 36 g naparu

Smakuje cienko i kwaśno. Czy mój młynek po prostu nie nadaje się do espresso?

**Edycja:** rozwiązane! To było sitko ciśnieniowe. Zmieniłam na zwykłe i mam 27 sekund. Dzięki, @maya i @dev!`,
    },
    react: { like: 2, sad: 3 },
    followers: ["ines", "leo"],
    edits: [
      {
        after: "end",
        append:
          "**Edit:** solved! It was a pressurised basket. Swapped to a standard one and now I'm at 27 seconds. Thanks @maya and @dev!",
      },
    ],
    replies: [
      {
        by: "maya",
        text: `Before blaming the grinder, check the basket. Does the bottom of it have **one single small hole**, or lots of holes?

If it is one hole, that is a pressurised basket. It is made for pre-ground coffee and fights everything you do with the grinder.`,
        translation: {
          locale: "pl",
          text: `Zanim obwinisz młynek, sprawdź sitko. Czy na spodzie ma **jedną małą dziurkę**, czy dużo dziurek?

Jeśli jedną, to sitko ciśnieniowe. Jest do kawy mielonej ze sklepu i walczy ze wszystkim, co robisz młynkiem.

Edycja: niektóre sitka ciśnieniowe wyglądają z góry normalnie, a pod spodem mają plastikową wkładkę. Sprawdź obie strony.`,
        },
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
        translation: {
          locale: "pl",
          text: `A ile mają ziarna? Kawa z supermarketu bez daty palenia potrafi lecieć szybko i kwaśno, choćbyś stanęła na głowie.`,
        },
      },
      {
        by: "priya",
        re: 0,
        text: "One hole. I had no idea there were different kinds. The box had a second basket that I never used...",
        translation: {
          locale: "pl",
          text: `Jedna dziurka. Nie miałam pojęcia, że są różne rodzaje. W pudełku było drugie sitko, którego nigdy nie użyłam...`,
        },
      },
      {
        by: "maya",
        re: 2,
        text: "That is the one you want. Put it in, keep 18 g, and grind a few steps coarser than your finest. Report back!",
        translation: {
          locale: "pl",
          text: `Właśnie tego potrzebujesz. Załóż je, zostaw 18 g i ustaw młynek kilka kroków grubiej niż najdrobniej. Daj znać, jak poszło!`,
        },
        react: { like: 3 },
      },
      {
        by: "priya",
        re: 1,
        text: "@dev roasted three weeks ago, from a local roaster. So I think beans are fine.",
        translation: {
          locale: "pl",
          text: `@dev palona trzy tygodnie temu, z lokalnej palarni. Więc ziarna chyba są w porządku.`,
        },
      },
      {
        by: "priya",
        wait: 16,
        text: `Update: standard basket, 18 g in, 38 g out in **27 seconds**. It actually tastes sweet. I could cry.

![My first proper espresso](espressoGlass)`,
        translation: {
          locale: "pl",
          text: `Aktualizacja: zwykłe sitko, 18 g kawy, 38 g naparu w **27 sekund**. Naprawdę jest słodkie. Zaraz się popłaczę.

![Moje pierwsze prawdziwe espresso](espressoGlass)`,
        },
        react: { love: 8, wow: 2 },
      },
      {
        by: "ines",
        text: "Wait, I need to check my basket now. Following this.",
        translation: {
          locale: "pl",
          text: `Chwila, muszę sprawdzić swoje sitko. Obserwuję temat.`,
        },
      },
      {
        by: "sofia",
        text: "Classic! Congrats on the first proper shot ☕",
        translation: {
          locale: "pl",
          text: `Klasyka! Gratulacje z okazji pierwszego porządnego espresso ☕`,
        },
        react: { like: 2 },
      },
    ],
  },
  {
    forum: "espresso",
    by: "oliver",
    title: "Is a bottomless portafilter worth it, or just a toy?",
    prefix: "Question",
    tags: ["espresso", "home-setup"],
    daysAgo: 26,
    text: `Everyone online seems to own a bottomless portafilter. As far as I can tell it makes a nice video and sprays coffee on your counter.

Change my mind: does it make the coffee taste any better?`,
    translation: {
      locale: "pl",
      title: "Kolba bez dna: warto czy to tylko zabawka?",
      text: `W internecie każdy ma chyba kolbę bez dna. Z tego, co widzę, robi ładne filmy i pryska kawą po blacie.

Przekonajcie mnie: czy kawa smakuje dzięki niej choć trochę lepiej?`,
    },
    react: { haha: 2, like: 3, disagree: 4 },
    replies: [
      {
        by: "maya",
        text: `It does not make the coffee better by itself. What it does is **show you** what is going on: channeling shows up as spurts and blonde spots right away.

For learning puck prep it is the best tool I bought.

![My puck prep station: portafilter, freshly ground coffee and beans](portafilter)

Here is the whole routine on a bottomless one: grind, distribute, tamp, then the shot. Watch how evenly it flows at the end, with no spurts.

!video[Espresso routine with a bottomless portafilter](espressoRoutine)

*Video: Scott Schiller, CC BY 2.0.*`,
        translation: {
          locale: "pl",
          text: `Sama z siebie nie poprawia kawy. Za to **pokazuje**, co się dzieje: kanałowanie od razu widać jako tryskanie i jasne plamy.

Do nauki przygotowania kawy w sitku to najlepsze narzędzie, jakie kupiłam.

![Moje stanowisko: kolba, świeżo zmielona kawa i ziarna](portafilter)

Oto cały rytuał na kolbie bez dna: mielenie, rozprowadzanie, ubijanie i parzenie. Zobacz, jak równo leci na końcu, bez tryskania.

!video[Przygotowanie espresso w kolbie bez dna](espressoRoutine)

*Film: Scott Schiller, CC BY 2.0.*`,
        },
        react: { like: 7 },
      },
      {
        by: "oliver",
        re: 0,
        text: "So a diagnostic tool, not a taste upgrade. That I can accept.",
        translation: {
          locale: "pl",
          text: `Czyli narzędzie do diagnozy, a nie do poprawy smaku. To mogę przyjąć.`,
        },
      },
      {
        by: "sofia",
        text: "Also: no spouts means more room for a bigger cup under it. Small thing, but I love it for flat whites.",
        translation: {
          locale: "pl",
          text: `Do tego brak wylewek to więcej miejsca na większą filiżankę. Drobiazg, ale przy flat white go uwielbiam.`,
        },
      },
      {
        by: "jonas",
        text: "Counter-argument: I cleaned espresso off my ceiling once. Once.",
        translation: {
          locale: "pl",
          text: `Kontrargument: raz ścierałem espresso z sufitu. Jeden raz.`,
        },
        react: { haha: 9 },
      },
      {
        by: "dev",
        re: 3,
        text: "@jonas the ceiling shot is how you know you have arrived 😂",
        translation: {
          locale: "pl",
          text: `@jonas espresso na suficie to znak, że jesteś już prawdziwym baristą 😂`,
        },
        react: { haha: 4 },
      },
      {
        by: "leo",
        text: "If you are on a budget like me: buy a scale first, then a better grinder, then this. In that order.",
        translation: {
          locale: "pl",
          text: `Jeśli masz skromny budżet, jak ja: najpierw waga, potem lepszy młynek, dopiero potem to. W tej kolejności.`,
        },
        react: { like: 5 },
      },
      {
        by: "oliver",
        re: 5,
        text: "Agreed, that ordering makes sense. Consider my mind changed, slightly.",
        translation: {
          locale: "pl",
          text: `Zgoda, taka kolejność ma sens. Uznajmy, że zmieniłem zdanie. Odrobinę.`,
        },
        react: { haha: 2, like: 2 },
      },
    ],
  },
  {
    forum: "espresso",
    by: "sofia",
    title: "Latte art progress - six weeks of hearts",
    tags: ["latte-art", "milk"],
    daysAgo: 18,
    text: `Sharing my progress for anyone just starting with milk.

- **Week 1:** white blob in brown foam.
- **Week 3:** something that could be a heart if you squint.
- **Week 6:** consistent hearts, first tulip that held together!

What finally helped: less foam than I thought, and pouring **closer** to the surface once the cup is half full.

![Pouring a heart into a flat white](latteArtPour)`,
    translation: {
      locale: "pl",
      title: "Postępy w latte art - sześć tygodni serc",
      text: `Dzielę się postępami z każdym, kto dopiero zaczyna z mlekiem.

- **Tydzień 1:** biała plama w brązowej piance.
- **Tydzień 3:** coś, co mogłoby być sercem, jeśli zmrużysz oczy.
- **Tydzień 6:** równe serca i pierwszy tulipan, który się nie rozpadł!

Co w końcu pomogło: mniej pianki, niż myślałam, i nalewanie **bliżej** powierzchni, gdy filiżanka jest w połowie pełna.

![Serce na flat white](latteArtPour)

**Edycja:** dziś rano w końcu wyszła mi porządna rozeta!

![Rozeta w filiżance cappuccino](latteRosetta)`,
    },
    react: { love: 7, wow: 2, thanks: 1 },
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
        translation: {
          locale: "pl",
          text: `To mi daje nadzieję. Moje serca to nadal plamy.`,
        },
        react: { haha: 2, sad: 1 },
      },
      {
        by: "sofia",
        re: 0,
        text: "@ines practise with water and a drop of dish soap in the jug. You can pour 20 times without wasting milk.",
        translation: {
          locale: "pl",
          text: `@ines ćwicz na wodzie z kroplą płynu do naczyń w dzbanku. Możesz nalewać 20 razy i nie zmarnujesz mleka.`,
        },
        react: { like: 4, wow: 2, thanks: 2 },
      },
      {
        by: "maya",
        text: "Closer to the surface is the whole secret. Lovely progress!",
        translation: {
          locale: "pl",
          text: `Bliżej powierzchni, w tym cały sekret. Piękne postępy!`,
        },
      },
      {
        by: "hana",
        text: "The soap trick is genius.",
        translation: { locale: "pl", text: `Ten trik z płynem jest genialny.` },
      },
      {
        by: "ines",
        re: 1,
        text: "!gif(mindBlown)",
        react: { haha: 4 },
      },
    ],
  },

  {
    forum: "espresso",
    by: "maya",
    title: "Dialing in a new bag - my espresso routine, step by step",
    prefix: "Guide",
    tags: ["espresso", "recipes"],
    daysAgo: 12,
    text: `Every new bag goes through the same routine, and it saves me a lot of sink shots. Sharing it since a few of you asked.

1. Start at **18 g in, 36 g out**, and time it.
2. Taste. Sour and thin? Grind finer. Bitter and dry? Grind coarser.
3. Once it tastes balanced, play with the ratio: 1:2.2 for a little more clarity, 1:1.8 for more body.
4. Write it down on the bag. Future me always forgets.

![Three shots of the same bean, one grind setting apart](espressoFlight)

The ratio episode of this series is the clearest explanation I've found of why step 3 matters:

!youtube(F4wrUP4c5P4)`,
    translation: {
      locale: "pl",
      title: "Ustawianie nowej kawy - moje espresso krok po kroku",
      text: `Każda nowa paczka przechodzi u mnie ten sam rytuał, dzięki czemu dużo mniej espresso ląduje w zlewie. Kilka osób pytało, więc się dzielę.

1. Zacznij od **18 g kawy i 36 g naparu** i zmierz czas.
2. Spróbuj. Kwaśne i cienkie? Zmiel drobniej. Gorzkie i suche? Zmiel grubiej.
3. Gdy smak jest zrównoważony, pobaw się proporcją: 1:2,2 dla większej klarowności, 1:1,8 dla większego body.
4. Zapisz to na paczce. Przyszła ja zawsze zapomina.

![Trzy espresso z tej samej kawy, każde o jeden stopień mielenia dalej](espressoFlight)

Odcinek o proporcjach z tej serii najjaśniej tłumaczy, dlaczego krok 3 jest ważny:

!youtube(F4wrUP4c5P4)`,
    },
    react: { like: 5, love: 2, thanks: 3 },
    followers: ["leo", "sofia"],
    replies: [
      {
        by: "priya",
        text: "This is exactly what I needed. Does brew time matter, or only the weight out?",
        translation: {
          locale: "pl",
          text: `Dokładnie tego potrzebowałam. Czy czas parzenia ma znaczenie, czy tylko waga naparu?`,
        },
      },
      {
        by: "maya",
        re: 0,
        text: `@priya time matters less than taste, but it's a useful clue. The next episode in the same series is all about it:

!youtube(hQaV3w_XNiw)`,
        translation: {
          locale: "pl",
          text: `@priya czas jest mniej ważny niż smak, ale to dobra wskazówka. Następny odcinek tej serii jest właśnie o tym:

!youtube(hQaV3w_XNiw)`,
        },
        react: { like: 4 },
      },
      {
        by: "oliver",
        text: `Counterpoint: people obsess over ratios and forget to taste. There's a whole rant about it, and I agree with every word.

!youtube(45Ja8pJU73s)`,
        translation: {
          locale: "pl",
          text: `Kontrapunkt: ludzie mają obsesję na punkcie proporcji i zapominają próbować. Jest o tym cała tyrada i zgadzam się z każdym słowem.

!youtube(45Ja8pJU73s)`,
        },
        react: { haha: 3, like: 2, disagree: 3 },
      },
      {
        by: "maya",
        re: 2,
        text: "@oliver step 2 literally says taste! But fair, the numbers are only a starting point.",
        translation: {
          locale: "pl",
          text: `@oliver krok 2 to dosłownie „spróbuj”! Ale fakt, liczby to tylko punkt wyjścia.`,
        },
        react: { haha: 2 },
      },
      {
        by: "dev",
        text: `I do the same, plus a board with the dose, the grounds and the drink side by side, so I can see the grind as well.

![Dose, grounds and the finished drink on one board](tastingBoard)`,
        translation: {
          locale: "pl",
          text: `Robię tak samo, a do tego ustawiam na desce obok siebie porcję ziaren, zmieloną kawę i napar, żeby widzieć też mielenie.

![Ziarna, zmielona kawa i gotowy napar na jednej desce](tastingBoard)`,
        },
        react: { wow: 2 },
      },
      {
        by: "priya",
        wait: 30,
        text: "Update: 18 in, 40 out, 29 seconds. First shot that tasted like chocolate instead of lemon juice. Thank you!",
        translation: {
          locale: "pl",
          text: `Aktualizacja: 18 g kawy, 40 g naparu, 29 sekund. Pierwsze espresso, które smakowało jak czekolada, a nie sok z cytryny. Dziękuję!`,
        },
        react: { like: 3, love: 5 },
      },
    ],
  },
  {
    forum: "espresso",
    by: "sofia",
    title: "Milk steaming: the videos that finally made it click",
    prefix: "Guide",
    tags: ["milk", "latte-art"],
    daysAgo: 8,
    followers: ["leo", "oliver"],
    text: `After my latte art thread, people keep asking how I learned to steam milk. Honestly: these two videos, watched about fifty times each.

The first one explains stretching and spinning the milk better than anyone:

!youtube(Gy5ht0Y7HAs)

And this one is great for the jug position, step by step:

!youtube(NuR76h7j6pQ)

![This morning's flat white](flatWhite)`,
    translation: {
      locale: "pl",
      title: "Spienianie mleka: filmy, dzięki którym w końcu załapałam",
      text: `Po moim temacie o latte art ciągle ktoś pyta, jak nauczyłam się spieniać mleko. Szczerze: z tych dwóch filmów, każdy obejrzany jakieś pięćdziesiąt razy.

Pierwszy najlepiej ze wszystkich tłumaczy napowietrzanie i kręcenie mlekiem:

!youtube(Gy5ht0Y7HAs)

A ten świetnie pokazuje krok po kroku, jak trzymać dzbanek:

!youtube(NuR76h7j6pQ)

![Dzisiejsze poranne flat white](flatWhite)`,
    },
    react: { love: 5, like: 2, thanks: 3 },
    replies: [
      {
        by: "ines",
        text: "Watched the first one twice already. The 'paper tearing' sound finally makes sense.",
        translation: {
          locale: "pl",
          text: `Pierwszy obejrzałam już dwa razy. Dźwięk „darcia papieru” w końcu ma sens.`,
        },
        react: { like: 2 },
      },
      {
        by: "hana",
        text: "Saving this thread. Is whole milk really that much easier than oat?",
        translation: {
          locale: "pl",
          text: `Zapisuję ten temat. Czy z pełnym mlekiem naprawdę jest o tyle łatwiej niż z owsianym?`,
        },
      },
      {
        by: "sofia",
        re: 1,
        text: "@hana for learning, yes. Barista oat milk works well once you can steam whole milk, but it's less forgiving.",
        translation: {
          locale: "pl",
          text: `@hana do nauki tak. Owsiane w wersji barista sprawdza się, gdy umiesz już spieniać pełne, ale wybacza mniej.`,
        },
      },
      {
        by: "maya",
        text: `My cortado this morning, stopping the air a little earlier like the first video says:

![A cortado in the morning sun](cortado)`,
        translation: {
          locale: "pl",
          text: `Moje poranne cortado. Skończyłam napowietrzać trochę wcześniej, jak radzi pierwszy film:

![Cortado w porannym słońcu](cortado)`,
        },
        react: { love: 3 },
      },
      {
        by: "priya",
        text: `Tried it on my new machine! Not a perfect tulip yet, but definitely not a blob.

![My best pour so far](latteTulip)`,
        translation: {
          locale: "pl",
          text: `Wypróbowałam na nowym ekspresie! To jeszcze nie idealny tulipan, ale na pewno nie plama.

![Moja najlepsza próba do tej pory](latteTulip)`,
        },
        react: { love: 6, wow: 2 },
      },
      {
        by: "sofia",
        re: 4,
        text: "@priya that IS a tulip, a wobbly one. Well done!",
        translation: {
          locale: "pl",
          text: `@priya to JEST tulipan, tylko trochę chwiejny. Brawo!`,
        },
        react: { love: 2 },
      },
    ],
  },

  {
    forum: "filter",
    by: "tomasz",
    title: "My everyday V60 recipe after a year of tweaking",
    prefix: "Recipe",
    tags: ["recipes"],
    suggestTags: ["Pourover"],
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
    translation: {
      locale: "pl",
      title: "Mój codzienny przepis na V60 po roku poprawek",
      text: `Do tego doszedłem po roku codziennego parzenia. Działa z większością jasno i średnio palonych kaw.

1. **15 g** kawy, średnio-drobno mielonej, **250 g** wody tuż po zagotowaniu.
2. Preinfuzja 45 g wody, zakręć, odczekaj 45 sekund.
3. Dolej do 150 g powolnymi kółkami.
4. Dolej do 250 g i na koniec delikatnie zakręć.
5. Całość w około **3:00**.

Jeśli wychodzi gorzko, zmiel grubiej. Jeśli kwaśno albo cienko, zmiel drobniej. Zmieniaj jedną rzecz naraz.

![Moje poranne stanowisko do przelewu](pourOverStation)

Zaczynałem od tego filmu. Z czasem zmieniłem proporcję i dolewki, ale preinfuzja i zakręcenie są prosto z niego.

!youtube(AI4ynXzkSQo)

**Edycja:** kilka osób pytało o wodę. Używam przefiltrowanej kranówki, dość miękkiej. Butelkowana o niskiej mineralizacji też się sprawdza, a w bardzo twardej wszystko smakuje płasko.`,
    },
    react: { like: 5, love: 2, thanks: 3 },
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
        translation: {
          locale: "pl",
          text: `Wypróbowałam dziś rano na mytej Etiopii. Najlepsza kawa, jaką piłam w domu. Dziękuję!`,
        },
        react: { love: 3 },
      },
      {
        by: "oliver",
        text: "Why water just off the boil? I was told 92 °C is the rule.",
        translation: {
          locale: "pl",
          text: `Czemu woda tuż po zagotowaniu? Mówili mi, że zasada to 92 °C.`,
        },
      },
      {
        by: "tomasz",
        re: 1,
        text: '@oliver for light roasts hotter water extracts more sweetness. For darker roasts I drop to about 90. The "rule" is more of a starting point.',
        translation: {
          locale: "pl",
          text: `@oliver przy jasno palonych gorętsza woda wydobywa więcej słodyczy. Przy ciemniejszych schodzę do około 90. „Zasada” to raczej punkt wyjścia.`,
        },
        react: { like: 4 },
      },
      {
        by: "jonas",
        text: "Saving this. I always forget the bloom swirl.",
        translation: {
          locale: "pl",
          text: `Zapisuję. Zawsze zapominam zakręcić przy preinfuzji.`,
        },
      },
      {
        by: "leo",
        text: "Does this work with the plastic V60? That's the one I can afford.",
        translation: {
          locale: "pl",
          text: `Czy to działa z plastikowym V60? Na taki mnie stać.`,
        },
      },
      {
        by: "tomasz",
        re: 4,
        text: "@leo the plastic one is honestly great. It holds heat better than ceramic. Same recipe.",
        translation: {
          locale: "pl",
          text: `@leo plastikowy jest naprawdę świetny. Trzyma ciepło lepiej niż ceramiczny. Przepis ten sam.`,
        },
        react: { like: 5 },
      },
    ],
  },
  {
    forum: "filter",
    by: "leo",
    title: "Why does my pour-over taste sour and empty?",
    prefix: "Question",
    tags: ["pour-over", "beginner"],
    answer: { reply: 0 },
    daysAgo: 21,
    edits: [
      {
        after: "end",
        append:
          "**Edit:** solved by brewing slower: finer grind and pouring in pulses. Thanks everyone!",
      },
    ],
    text: `My V60 cups taste sour and kind of watery, like tea that was not steeped long enough.

15 g coffee, 250 g water, finishes in about **1:50**. I grind at home with a blade grinder, and the beans are a medium roast from two weeks ago.`,
    translation: {
      locale: "pl",
      title: "Dlaczego mój przelew jest kwaśny i pusty w smaku?",
      text: `Kawa z mojego V60 jest kwaśna i jakaś wodnista, jak za krótko parzona herbata.

15 g kawy, 250 g wody, koniec po około **1:50**. Mielę w domu młynkiem ostrzowym, a ziarna to średnie palenie sprzed dwóch tygodni.

**Edycja:** pomogło wolniejsze parzenie, czyli drobniejsze mielenie i dolewanie porcjami. Dzięki wszystkim!`,
    },
    react: { like: 1, sad: 2 },
    replies: [
      {
        by: "tomasz",
        text: `1:50 is fast for 250 g. That alone explains sour and empty. Grind finer until it lands near 3:00.

This one-cup technique video shows the pace you are aiming for:

!youtube(1oB1oDrDkHM)`,
        translation: {
          locale: "pl",
          text: `1:50 to szybko jak na 250 g. Już samo to tłumaczy kwaśność i pustkę. Miel drobniej, aż zbliżysz się do 3:00.

Ten film o parzeniu jednej filiżanki pokazuje tempo, do którego dążysz:

!youtube(1oB1oDrDkHM)`,
        },
        react: { like: 4 },
      },
      {
        by: "hana",
        text: "Also check your kettle. If you pour from a regular kettle, the water comes out too fast and pushes through the bed.",
        translation: {
          locale: "pl",
          text: `Sprawdź też czajnik. Ze zwykłego woda leci za szybko i przebija się przez kawę.`,
        },
      },
      {
        by: "leo",
        re: 1,
        text: "...it is a regular kettle. Is a gooseneck really necessary?",
        translation: {
          locale: "pl",
          text: `...mam zwykły czajnik. Czy gęsia szyja naprawdę jest potrzebna?`,
        },
      },
      {
        by: "nadia",
        re: 2,
        text: "Not necessary, but it helps a lot. Until then, pour slowly in small pulses and you will get most of the benefit.",
        translation: {
          locale: "pl",
          text: `Nie jest konieczna, ale bardzo pomaga. Do tego czasu lej powoli, małymi porcjami, a zyskasz prawie to samo.`,
        },
        react: { like: 3 },
      },
      {
        by: "leo",
        wait: 20,
        text: "Ground longer and poured in pulses: 2:50, and it tastes like actual fruit. Wow. Now I want a real grinder...",
        translation: {
          locale: "pl",
          text: `Mieliłem dłużej i lałem porcjami: 2:50 i smakuje jak prawdziwe owoce. Wow. Teraz chcę porządny młynek...`,
        },
        react: { love: 4, wow: 1 },
      },
    ],
  },

  {
    forum: "filter",
    by: "tomasz",
    title: "AeroPress, French press, Chemex: a week of side-by-sides",
    tags: ["pour-over"],
    suggestTags: ["AeroPress"],
    daysAgo: 15,
    followers: ["priya", "leo", "maya"],
    text: `Same beans (a washed Colombian), same water, same grinder, three methods, one week. My notes:

- **AeroPress:** clean and sweet, very forgiving. Best for travel.
- **French press:** heavy and round, a bit of silt even with a slow pour at the end.
- **Chemex:** the cleanest cup, almost tea-like. Takes the longest.

For the AeroPress and the French press I followed these two techniques, and both beat the instructions in the box by a mile:

!youtube(j6VlT_jUVPc)

!youtube(st571DYYTR8)

![Pouring the Chemex on day five](pourOverKettle)`,
    translation: {
      locale: "pl",
      title: "AeroPress, French press, Chemex: tydzień porównań",
      text: `Te same ziarna (myta Kolumbia), ta sama woda, ten sam młynek, trzy metody, jeden tydzień. Moje notatki:

- **AeroPress:** czysty i słodki, bardzo wyrozumiały. Najlepszy w podróży.
- **French press:** ciężki i krągły, trochę osadu nawet przy powolnym nalewaniu na końcu.
- **Chemex:** najczystszy napar, prawie jak herbata. Trwa najdłużej.

AeroPress i French press robiłem według tych dwóch technik i obie biją na głowę instrukcje z pudełka:

!youtube(j6VlT_jUVPc)

!youtube(st571DYYTR8)

![Nalewanie do Chemexa piątego dnia](pourOverKettle)

**Edycja:** w dni robocze wygrywa AeroPress. Weekendy nadal należą do V60.`,
    },
    react: { like: 7, love: 2 },
    edits: [
      {
        after: "end",
        append:
          "**Edit:** the weekday winner is the AeroPress. Weekends still belong to the V60.",
      },
    ],
    replies: [
      {
        by: "oliver",
        text: "The French press method with the long wait and skimming is the only one I use now. No silt, no plunging drama.",
        translation: {
          locale: "pl",
          text: `Teraz robię French press już tylko metodą z długim czekaniem i zbieraniem piany. Bez osadu i bez dramatów z tłokiem.`,
        },
        react: { like: 3 },
      },
      {
        by: "hana",
        text: "Which Chemex method did you use? Mine always stalls.",
        translation: {
          locale: "pl",
          text: `Jakiej metody użyłeś do Chemexa? Mój zawsze się zapycha.`,
        },
      },
      {
        by: "tomasz",
        re: 1,
        text: `@hana coarser than you think, and pour in the middle. This one is close to what I do:

!youtube(-4_qMnfSa5Y)`,
        translation: {
          locale: "pl",
          text: `@hana miel grubiej, niż ci się wydaje, i lej na środek. To jest bliskie temu, co robię:

!youtube(-4_qMnfSa5Y)`,
        },
        react: { like: 3 },
      },
      {
        by: "hana",
        re: 2,
        wait: 26,
        text: "Coarser grind fixed it. 4:10 instead of 6 minutes. Thanks!",
        translation: {
          locale: "pl",
          text: `Grubsze mielenie załatwiło sprawę. 4:10 zamiast 6 minut. Dzięki!`,
        },
        react: { like: 2 },
      },
      {
        by: "jonas",
        text: "Interesting that the Chemex came out cleanest. Did you rinse the paper with hot water first?",
        translation: {
          locale: "pl",
          text: `Ciekawe, że to Chemex wyszedł najczyściej. Przelałeś najpierw filtr gorącą wodą?`,
        },
      },
      {
        by: "tomasz",
        re: 4,
        text: "@jonas always. Thick Chemex paper tastes like cardboard otherwise.",
        translation: {
          locale: "pl",
          text: `@jonas zawsze. Inaczej gruby papier z Chemexa smakuje jak karton.`,
        },
        react: { haha: 1 },
      },
    ],
  },

  {
    forum: "filter",
    by: "tomasz",
    title: "Brew ratio cheat sheet - every method, one table",
    prefix: "Guide",
    tags: ["recipes", "pour-over", "espresso", "cold-brew"],
    // Popular enough that staff keep it on top of Filter.
    moderation: [{ action: "pin", after: 30 }],
    daysAgo: 19,
    text: `People keep asking for numbers, so here is everything I use in one table. Starting points, not rules: taste and adjust.

| Method | Ratio | Grind | Water | Time |
|---|---|---|---|---|
| Espresso | 1:2 | Fine | 93 °C | 25-30 s |
| AeroPress | 1:15 | Medium-fine | 85-90 °C | 2:00 |
| V60 | 1:16 | Medium-fine | 95 °C | 3:00 |
| Chemex | 1:16 | Medium-coarse | 95 °C | 4:00 |
| French press | 1:15 | Coarse | 95 °C | 4:00 + 5:00 rest |
| Cold brew | 1:5 | Coarse | Fridge | 16-18 h |

!info Ratios are coffee to water by weight: 1:16 means 15 g of coffee to 240 g of water.

## When it tastes wrong

- **Sour, thin:** grind finer or brew longer.
- **Bitter, dry:** grind coarser or brew shorter.
- **Flat, muddy:** check your water. Very hard water mutes everything ([water hardness, explained](https://en.wikipedia.org/wiki/Water_hardness)).

---

Thanks to @maya for the espresso row and @dev for cold brew.`,
    translation: {
      locale: "pl",
      title: "Ściągawka z proporcji - każda metoda w jednej tabeli",
      text: `Ciągle ktoś pyta o liczby, więc oto wszystko, czego używam, w jednej tabeli. To punkty wyjścia, nie zasady: próbuj i poprawiaj.

| Metoda | Proporcja | Mielenie | Woda | Czas |
|---|---|---|---|---|
| Espresso | 1:2 | Drobne | 93 °C | 25-30 s |
| AeroPress | 1:15 | Średnio-drobne | 85-90 °C | 2:00 |
| V60 | 1:16 | Średnio-drobne | 95 °C | 3:00 |
| Chemex | 1:16 | Średnio-grube | 95 °C | 4:00 |
| French press | 1:15 | Grube | 95 °C | 4:00 + 5:00 odpoczynku |
| Cold brew | 1:5 | Grube | Lodówka | 16-18 h |

!info Proporcje to waga kawy do wagi wody: 1:16 oznacza 15 g kawy na 240 g wody.

## Gdy coś smakuje źle

- **Kwaśno, cienko:** miel drobniej albo parz dłużej.
- **Gorzko, sucho:** miel grubiej albo parz krócej.
- **Płasko, mętnie:** sprawdź wodę. Bardzo twarda tłumi wszystko ([o twardości wody](https://en.wikipedia.org/wiki/Water_hardness)).

---

Za wiersz o espresso dziękuję @maya, a za cold brew @dev.

**Edycja:** kawiarka, na prośbę @priya:

| Metoda | Proporcja | Mielenie | Woda | Czas |
|---|---|---|---|---|
| Kawiarka | 1:7 | Drobne do średniego | Wrzątek | 4-5 min |`,
    },
    react: { like: 5, love: 1, thanks: 4 },
    followers: ["ines", "hana", "leo", "sofia"],
    edits: [
      {
        after: 8,
        append: `**Edit:** the moka pot, as @priya asked:

| Method | Ratio | Grind | Water | Time |
|---|---|---|---|---|
| Moka pot | 1:7 | Fine-medium | Boiling | 4-5 min |`,
      },
    ],
    replies: [
      {
        by: "priya",
        wait: 2,
        text: "Bookmarked! Could you add a row for the moka pot?",
        translation: {
          locale: "pl",
          text: `Dodane do zakładek! Dopiszesz wiersz o kawiarce?`,
        },
        react: { like: 1 },
      },
      {
        by: "maya",
        text: `> Starting points, not rules: taste and adjust.

The most important line in the post. Great table.`,
        translation: {
          locale: "pl",
          text: `> To punkty wyjścia, nie zasady: próbuj i poprawiaj.

Najważniejsze zdanie w całym poście. Świetna tabela.`,
        },
        react: { like: 4 },
      },
      {
        by: "oliver",
        text: `> Very hard water mutes everything

Finally someone says it. I switched to filtered water and my ~~terrible~~ supermarket beans got noticeably better.`,
        translation: {
          locale: "pl",
          text: `> Bardzo twarda tłumi wszystko

W końcu ktoś to powiedział. Przeszedłem na filtrowaną wodę i moje ~~okropne~~ ziarna z supermarketu zrobiły się wyraźnie lepsze.`,
        },
        react: { haha: 3, like: 2 },
      },
      {
        by: "dev",
        text: "Happy to be credited for the easiest row in the table 😄",
        translation: {
          locale: "pl",
          text: `Miło być wymienionym przy najłatwiejszym wierszu tabeli 😄`,
        },
        react: { haha: 2 },
      },
      {
        by: "tomasz",
        re: 2,
        text: `@oliver told you the beans were never the problem.

> ~~terrible~~ supermarket beans

I see what you did there.`,
        translation: {
          locale: "pl",
          text: `@oliver mówiłem, że to nigdy nie była wina ziaren.

> ~~okropne~~ ziarna z supermarketu

Widzę, co tu zrobiłeś.`,
        },
        react: { haha: 4 },
      },
    ],
  },

  {
    forum: "filter",
    by: "dev",
    title: "I wrote a tiny script to log my brews",
    tags: ["recipes", "home-setup"],
    daysAgo: 6,
    followers: ["tomasz", "hana"],
    text: `My brew notes lived on sticky notes until the sticky notes fell into the sink. So now it's a script.

It takes the dose, the weight of the brew and a refractometer reading, and tells me the extraction:

\`\`\`python brew.py
# Extraction yield, in percent
def extraction(dose, beverage, tds):
    return round(beverage * tds / dose, 1)

brew = {"dose": 15, "beverage": 218, "tds": 1.38}
result = extraction(**brew)

if 18 <= result <= 22:
    print(f"{result}% - write this one down")
else:
    print(f"{result}% - change the grind")
\`\`\`

Save it as \`brew.py\` and run it after every cup:

\`\`\`bash
# Add the result to the log
python3 brew.py >> brews.txt
tail -n 5 brews.txt
\`\`\`

No refractometer? Skip this and trust your tongue. It's cheaper and has a better interface.`,
    translation: {
      locale: "pl",
      title: "Napisałem mały skrypt do notowania parzeń",
      text: `Moje notatki o kawie mieszkały na karteczkach, aż karteczki wpadły do zlewu. Teraz to skrypt.

Podajesz ilość kawy, wagę naparu i odczyt z refraktometru, a on liczy ekstrakcję:

\`\`\`python brew.py
# Extraction yield, in percent
def extraction(dose, beverage, tds):
    return round(beverage * tds / dose, 1)

brew = {"dose": 15, "beverage": 218, "tds": 1.38}
result = extraction(**brew)

if 18 <= result <= 22:
    print(f"{result}% - write this one down")
else:
    print(f"{result}% - change the grind")
\`\`\`

Zapisz go jako \`brew.py\` i uruchamiaj po każdej kawie:

\`\`\`bash
# Add the result to the log
python3 brew.py >> brews.txt
tail -n 5 brews.txt
\`\`\`

Nie masz refraktometru? Pomiń to i zaufaj językowi. Jest tańszy i ma lepszy interfejs.`,
    },
    react: { haha: 2, like: 5, love: 1 },
    replies: [
      {
        by: "oliver",
        text: "You automated writing down a number. I respect it.",
        translation: {
          locale: "pl",
          text: `Zautomatyzowałeś zapisywanie jednej liczby. Szanuję.`,
        },
        react: { haha: 5 },
      },
      {
        by: "tomasz",
        text: `Nice! I wanted the pours too, so here is mine. It prints the running total for a 4:6 brew:

\`\`\`ts pours.ts
const water = 300;
const pours = [0.2, 0.2, 0.2, 0.2, 0.2];

let total = 0;
for (const [index, share] of pours.entries()) {
  total += water * share;
  // One pour every 45 seconds
  console.log(\`\${index * 45}s: pour to \${Math.round(total)} g\`);
}
\`\`\``,
        translation: {
          locale: "pl",
          text: `Super! Ja chciałem mieć też dolewki, więc oto mój. Wypisuje kolejne sumy dla metody 4:6:

\`\`\`ts pours.ts
const water = 300;
const pours = [0.2, 0.2, 0.2, 0.2, 0.2];

let total = 0;
for (const [index, share] of pours.entries()) {
  total += water * share;
  // One pour every 45 seconds
  console.log(\`\${index * 45}s: pour to \${Math.round(total)} g\`);
}
\`\`\``,
        },
        react: { like: 4, thanks: 1 },
      },
      {
        by: "leo",
        text: "Does it work without the refractometer if I just make the number up?",
        translation: {
          locale: "pl",
          text: `Czy zadziała bez refraktometru, jeśli po prostu zmyślę liczbę?`,
        },
        react: { haha: 4 },
      },
      {
        by: "dev",
        re: 2,
        text: `@leo of course:

\`\`\`python
tds = 1.38  # trust me
\`\`\``,
        translation: {
          locale: "pl",
          text: `@leo oczywiście:

\`\`\`python
tds = 1.38  # trust me
\`\`\``,
        },
        react: { haha: 6 },
      },
    ],
  },

  {
    forum: "coldbrew",
    by: "jonas",
    title: "Cold brew concentrate ratio for summer?",
    prefix: "Question",
    tags: ["cold-brew", "recipes"],
    answer: { reply: 0 },
    daysAgo: 9,
    text: `Summer is coming and I want a big jar of concentrate in the fridge.

What ratio do you use, and for how long? Last year I did 1:8 for 24 hours and it was muddy and a bit bitter.`,
    translation: {
      locale: "pl",
      title: "Jaka proporcja na koncentrat cold brew na lato?",
      text: `Idzie lato i chcę mieć w lodówce duży słój koncentratu.

Jakiej proporcji używacie i ile to trzymacie? W zeszłym roku zrobiłem 1:8 przez 24 godziny i wyszło mętne i trochę gorzkie.`,
    },
    replies: [
      {
        by: "dev",
        text: `I do **1:5 for concentrate**, coarse grind, 16-18 hours in the fridge, then dilute 1:1 with water or milk. Past 20 hours it gets woody.

Filter twice: once through a sieve, then a paper filter. That fixes the mud.`,
        translation: {
          locale: "pl",
          text: `Robię **1:5 na koncentrat**, grube mielenie, 16-18 godzin w lodówce, potem rozcieńczam 1:1 wodą albo mlekiem. Po 20 godzinach zaczyna smakować drewnem.

Filtruj dwa razy: najpierw przez sitko, potem przez papier. To załatwia mętność.

Edycja: zapomniałem o ziarnach. Najlepsze są średnio i ciemno palone, jasne na zimno smakują płasko.`,
        },
        react: { like: 5, thanks: 3 },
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
        translation: {
          locale: "pl",
          text: `Przy rozcieńczaniu dodaj szczyptę soli. Brzmi dziwnie, ale łagodzi ostrość.`,
        },
        react: { wow: 2, disagree: 2 },
      },
      {
        by: "jonas",
        re: 0,
        text: "Double filtering, of course. Doing 1:5 for 18 hours this weekend.",
        translation: {
          locale: "pl",
          text: `Podwójne filtrowanie, no jasne. W ten weekend robię 1:5 przez 18 godzin.`,
        },
      },
      {
        by: "jonas",
        wait: 44,
        text: `Report: 1:5, 18 hours, double filtered. Smooth and chocolatey, no mud.

![First glass of the batch, with milk](icedCoffee)

[x] Concentrate in the fridge
[x] Ice cube tray of coffee so it doesn't water down
[ ] Try @sofia's salt trick`,
        translation: {
          locale: "pl",
          text: `Raport: 1:5, 18 godzin, podwójnie filtrowane. Gładkie i czekoladowe, bez osadu.

![Pierwsza szklanka z tej partii, z mlekiem](icedCoffee)

[x] Koncentrat w lodówce
[x] Kostki lodu z kawy, żeby się nie rozwadniała
[x] Trik z solą, autorka: @sofia

**Edycja:** sól sprawdzona. Mała szczypta na szklankę naprawdę łagodzi ostrość. Jestem przekonany.`,
        },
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

  {
    forum: "coldbrew",
    by: "jonas",
    title: "Iced filter coffee vs cold brew - I tested both",
    tags: ["cold-brew", "pour-over"],
    suggestTags: ["Iced coffee"],
    daysAgo: 4,
    followers: ["hana", "priya", "maya"],
    text: `After my cold brew thread, @tomasz kept telling me iced filter coffee is better. So I brewed both with the same beans.

**Cold brew** (1:5, 18 hours, diluted 1:1): smooth, chocolatey, low acidity, a bit flat.
**Iced filter** (brewed hot straight onto ice): brighter, more aroma, tastes like the bean.

This is the method I used for the iced filter:

!youtube(PApBycDrPo0)

![Iced filter, brewed straight onto ice](icedBlack)

Verdict: iced filter for black coffee, cold brew for milk. Both stay in the rotation.`,
    translation: {
      locale: "pl",
      title: "Mrożony przelew kontra cold brew - sprawdziłem oba",
      text: `Po moim temacie o cold brew @tomasz ciągle powtarzał, że mrożony przelew jest lepszy. Zaparzyłem więc oba z tych samych ziaren.

**Cold brew** (1:5, 18 godzin, rozcieńczony 1:1): gładki, czekoladowy, mało kwasowy, trochę płaski.
**Mrożony przelew** (parzony na gorąco prosto na lód): żywszy, bardziej aromatyczny, smakuje jak ziarno.

Tą metodą robiłem mrożony przelew:

!youtube(PApBycDrPo0)

![Mrożony przelew, parzony prosto na lód](icedBlack)

Werdykt: mrożony przelew do czarnej, cold brew do mleka. Oba zostają na stałe.`,
    },
    react: { like: 6, wow: 2 },
    replies: [
      {
        by: "tomasz",
        text: "Told you 😄 Glad cold brew still wins for milk, that's fair.",
        translation: {
          locale: "pl",
          text: `A nie mówiłem 😄 Fajnie, że z mlekiem nadal wygrywa cold brew, to uczciwy wynik.`,
        },
        react: { haha: 3 },
      },
      {
        by: "sofia",
        text: `Cold brew concentrate with oat milk is my summer drink. No regrets.

![Cold brew with oat milk](icedLatte)`,
        translation: {
          locale: "pl",
          text: `Koncentrat cold brew z mlekiem owsianym to mój napój na lato. Niczego nie żałuję.

![Cold brew z mlekiem owsianym](icedLatte)`,
        },
        react: { love: 4 },
      },
      {
        by: "dev",
        text: "Did you adjust the recipe for the ice? I replace about 40% of the water with ice.",
        translation: {
          locale: "pl",
          text: `Zmieniłeś przepis ze względu na lód? Ja zastępuję lodem jakieś 40% wody.`,
        },
      },
      {
        by: "jonas",
        re: 2,
        text: "@dev same, 60 g of water and 40 g of ice for every 100 g. Straight from the video.",
        translation: {
          locale: "pl",
          text: `@dev tak samo, 60 g wody i 40 g lodu na każde 100 g. Prosto z filmu.`,
        },
      },
      {
        by: "leo",
        text: "Student version: leftover morning coffee in the fridge. I'm told this is a crime.",
        translation: {
          locale: "pl",
          text: `Wersja studencka: resztka porannej kawy z lodówki. Podobno to zbrodnia.`,
        },
        react: { haha: 6, disagree: 2 },
      },
      {
        by: "nadia",
        re: 4,
        text: "@leo not a crime, just a misdemeanour.",
        translation: {
          locale: "pl",
          text: `@leo nie zbrodnia, najwyżej wykroczenie.`,
        },
        react: { haha: 4 },
      },
    ],
  },

  {
    forum: "grinders",
    by: "leo",
    title: "Upgrading from a blade grinder on a student budget",
    form: {
      template: "buying",
      answers: { brew: "Filter", budget: "80", used: "yes" },
    },
    prefix: "Question",
    tags: ["grinders", "buying-advice", "beginner"],
    answer: { reply: 0 },
    daysAgo: 16,
    text: `I have a blade grinder and my coffee is inconsistent no matter what. What is the cheapest real improvement?

I mostly make pour-over and AeroPress. An espresso grinder is not in my budget right now.`,
    translation: {
      locale: "pl",
      title: "Z młynka ostrzowego na coś lepszego, za studenckie pieniądze",
      text: `Mam młynek ostrzowy i kawa za każdym razem wychodzi inaczej, cokolwiek zrobię. Jaka najtańsza zmiana naprawdę coś da?

Robię głównie przelewy i AeroPress. Na młynek do espresso na razie mnie nie stać.`,
    },
    replies: [
      {
        by: "tomasz",
        text: "For filter only: a **hand grinder** with steel burrs. Same cup quality as electric grinders that cost three times as much, you just do the cranking.",
        translation: {
          locale: "pl",
          text: `Tylko do przelewu: **młynek ręczny** ze stalowymi żarnami. Kawa taka sama jak z elektrycznych trzy razy droższych, tylko sam kręcisz.`,
        },
        react: { like: 6 },
      },
      {
        by: "dev",
        text: "Buy second-hand if you can. Grinders last forever, and people upgrade all the time. Check the burrs for chips and you are fine.",
        translation: {
          locale: "pl",
          text: `Jeśli możesz, kup używany. Młynki są wieczne, a ludzie ciągle zmieniają je na lepsze. Sprawdź, czy żarna nie są wyszczerbione, i tyle.`,
        },
      },
      {
        by: "oliver",
        text: "Devil's advocate: a blade grinder plus a cheap sieve to remove fines gets you surprisingly close.",
        translation: {
          locale: "pl",
          text: `Adwokat diabła: młynek ostrzowy i tanie sitko do odsiania pyłu dają zaskakująco podobny efekt.`,
        },
      },
      {
        by: "tomasz",
        re: 2,
        text: "@oliver close-ish, but you throw away a third of your coffee. A hand grinder pays for itself in beans.",
        translation: {
          locale: "pl",
          text: `@oliver w miarę podobny, ale wyrzucasz jedną trzecią kawy. Młynek ręczny zwraca się w ziarnach.`,
        },
        react: { like: 3 },
      },
      {
        by: "leo",
        wait: 70,
        text: "Found a used hand grinder from a member of a local group, burrs look perfect. Thanks all!",
        translation: {
          locale: "pl",
          text: `Mam używany ręczny od kogoś z lokalnej grupy, żarna wyglądają idealnie. Dzięki wszystkim!`,
        },
        react: { love: 5 },
      },
    ],
  },

  {
    forum: "grinders",
    by: "oliver",
    title: "A grinder for the home office - does quiet matter?",
    form: {
      template: "buying",
      answers: { brew: "Filter", budget: "250", used: "no" },
    },
    prefix: "Question",
    tags: ["grinders", "home-setup"],
    daysAgo: 2,
    followers: ["jonas", "priya"],
    text: `I work from home and grind three times a day, often during calls. My current grinder sounds like a leaf blower.

Is a quieter grinder worth paying for, or is that marketing? Hand grinders are an option, but I'm lazy before 9 am.

![The current setup on my desk](grinderDesk)`,
    translation: {
      locale: "pl",
      title: "Młynek do domowego biura - czy cisza ma znaczenie?",
      text: `Pracuję z domu i mielę trzy razy dziennie, często podczas rozmów. Mój obecny młynek brzmi jak dmuchawa do liści.

Czy warto dopłacić do cichszego, czy to tylko marketing? Ręczny to jakaś opcja, ale przed 9 rano jestem leniwy.

![Obecny zestaw na moim biurku](grinderDesk)`,
    },
    react: { haha: 1, like: 3 },
    replies: [
      {
        by: "dev",
        text: "Quiet matters more than people think if you grind often. Big flat burrs at low speed are much quieter than small conical ones at high speed.",
        translation: {
          locale: "pl",
          text: `Jeśli mielisz często, cisza znaczy więcej, niż się wydaje. Duże płaskie żarna na niskich obrotach są dużo cichsze niż małe stożkowe na wysokich.`,
        },
        react: { like: 3 },
      },
      {
        by: "leo",
        text: "Hand grinder plus the mute button. Cheapest solution 😄",
        translation: {
          locale: "pl",
          text: `Młynek ręczny plus przycisk wyciszenia. Najtańsze rozwiązanie 😄`,
        },
        react: { haha: 4 },
      },
      {
        by: "maya",
        text: "Grind before the call, not during it? The coffee is fine for ten minutes.",
        translation: {
          locale: "pl",
          text: `A może mielić przed rozmową, a nie w trakcie? Kawie nic się nie stanie przez dziesięć minut.`,
        },
      },
      {
        by: "oliver",
        re: 2,
        text: "@maya that requires planning, which is exactly the skill I lack before 9 am.",
        translation: {
          locale: "pl",
          text: `@maya to wymaga planowania, a dokładnie tego mi brakuje przed 9 rano.`,
        },
        react: { haha: 5 },
      },
      {
        by: "tomasz",
        text: "A rubber mat under the grinder takes a surprising amount of the noise away. Costs nothing.",
        translation: {
          locale: "pl",
          text: `Gumowa mata pod młynkiem zaskakująco dobrze tłumi hałas. Prawie nic nie kosztuje.`,
        },
      },
      {
        by: "oliver",
        re: 4,
        wait: 20,
        text: "The mat worked. Not silent, but my colleagues stopped asking if I'm drilling.",
        translation: {
          locale: "pl",
          text: `Mata zadziałała. Cicho nie jest, ale koledzy z pracy przestali pytać, czy wiercę.`,
        },
        react: { haha: 2, like: 4 },
      },
    ],
  },

  {
    forum: "machines",
    by: "ines",
    title: "How often should I descale, and with what?",
    prefix: "Question",
    tags: ["maintenance", "home-setup"],
    // @ines never came back to mark it, so a moderator did.
    answer: { reply: 0, byStaff: true, after: 30 },
    daysAgo: 14,
    text: `The manual says "descale regularly", which is not very helpful. How often, and what should I use? Vinegar?`,
    translation: {
      locale: "pl",
      title: "Jak często odkamieniać i czym?",
      text: `W instrukcji jest „odkamieniaj regularnie”, co niewiele mówi. Jak często i czego użyć? Octu?`,
    },
    replies: [
      {
        by: "nadia",
        text: `**Not vinegar.** It is hard to rinse out and can damage seals in espresso machines.

How often depends on your water. Use a citric-acid based descaler, and ideally get a cheap water hardness strip to know where you stand.`,
        translation: {
          locale: "pl",
          text: `**Nie octu.** Trudno go wypłukać i może uszkodzić uszczelki w ekspresie.

Jak często, zależy od wody. Użyj odkamieniacza na bazie kwasku cytrynowego, a najlepiej kup też tani pasek do badania twardości, żeby wiedzieć, na czym stoisz.`,
        },
        react: { like: 5 },
      },
      {
        by: "dev",
        text: "Even better: use softer water from the start and you will rarely need to descale. Prevention beats cure.",
        translation: {
          locale: "pl",
          text: `Jeszcze lepiej: od początku używaj bardziej miękkiej wody, a rzadko będziesz musiała odkamieniać. Lepiej zapobiegać, niż leczyć.`,
        },
      },
      {
        by: "ines",
        re: 0,
        text: "Good thing I asked, vinegar was going in tonight 😬",
        translation: {
          locale: "pl",
          text: `Dobrze, że zapytałam, ocet miał iść dziś wieczorem 😬`,
        },
        react: { haha: 4 },
      },
      {
        by: "maya",
        text: "For a rough schedule: hard water every 1-2 months, soft water every 4-6. Write the date on a sticker on the machine so you remember.",
        translation: {
          locale: "pl",
          text: `Orientacyjnie: twarda woda co 1-2 miesiące, miękka co 4-6. Zapisz datę na naklejce na ekspresie, żeby pamiętać.`,
        },
        react: { like: 3 },
      },
    ],
  },

  {
    forum: "machines",
    by: "nadia",
    title: "Buyer's checklist: your first espresso machine",
    prefix: "Guide",
    tags: ["buying-advice", "espresso", "beginner"],
    daysAgo: 20,
    text: `This question comes up every week, so here's a checklist to go through before you buy. Bookmark it, print it, argue with it.

## Before you look at machines

[ ] Budget for a **grinder** too. A great machine with a bad grinder makes bad espresso.
[ ] Decide whether you mostly drink milk drinks or straight espresso.
[ ] Measure your counter. Seriously.

## What to compare

| | Single boiler | Heat exchanger | Dual boiler |
|---|---|---|---|
| Price | Low | Medium | High |
| Steam and brew at once | No | Yes | Yes |
| Temperature control | Basic | Good | Best |
| Good for | Espresso, a milk drink now and then | Daily milk drinks | Enthusiasts |

!warning Avoid pressurised baskets if you want to learn. They hide grinder problems, so you never find out what you're tasting.

## Further reading

- [How espresso machines work](https://en.wikipedia.org/wiki/Espresso_machine)
- [Why the grinder matters: burr grinders](https://en.wikipedia.org/wiki/Burr_mill)
- @priya's thread about fast shots, a classic pressurised basket problem.`,
    translation: {
      locale: "pl",
      title: "Pierwszy ekspres do espresso: lista przed zakupem",
      text: `To pytanie wraca co tydzień, więc oto lista, którą warto przejść przed zakupem. Dodaj do zakładek, wydrukuj, kłóć się z nią.

## Zanim zaczniesz oglądać ekspresy

[ ] Zostaw budżet także na **młynek**. Świetny ekspres ze złym młynkiem robi złe espresso.
[ ] Ustal, czy pijesz głównie kawy mleczne, czy samo espresso.
[ ] Zmierz blat. Poważnie.

## Co porównać

| | Jeden bojler | Wymiennik ciepła | Dwa bojlery |
|---|---|---|---|
| Cena | Niska | Średnia | Wysoka |
| Parzenie i spienianie naraz | Nie | Tak | Tak |
| Kontrola temperatury | Podstawowa | Dobra | Najlepsza |
| Dla kogo | Espresso, czasem kawa mleczna | Kawy mleczne na co dzień | Pasjonaci |

!warning Jeśli chcesz się uczyć, unikaj sitek ciśnieniowych. Ukrywają problemy z mieleniem, więc nigdy się nie dowiesz, co właściwie czujesz.

## Do poczytania

- [Jak działają ekspresy do espresso](https://en.wikipedia.org/wiki/Espresso_machine)
- [Dlaczego młynek ma znaczenie: młynki żarnowe](https://en.wikipedia.org/wiki/Burr_mill)
- Temat o zbyt szybkim espresso, który założyła @priya, klasyczny kłopot z sitkiem ciśnieniowym.`,
    },
    react: { like: 5, love: 1, thanks: 3, disagree: 1 },
    followers: ["ines", "hana", "sofia", "jonas"],
    replies: [
      {
        by: "priya",
        text: `> Avoid pressurised baskets if you want to learn.

I wish I had read this a month ago. Learned it the hard way, as you all know 😅`,
        translation: {
          locale: "pl",
          text: `> Jeśli chcesz się uczyć, unikaj sitek ciśnieniowych.

Szkoda, że nie przeczytałam tego miesiąc temu. Jak wszyscy wiecie, nauczyłam się na własnych błędach 😅`,
        },
        react: { haha: 3, love: 2, sad: 2 },
      },
      {
        by: "maya",
        text: "Adding one: buy a **scale with a timer**. Cheap, and it makes dialing in ten times easier.",
        translation: {
          locale: "pl",
          text: `Dorzucam: kup **wagę ze stoperem**. Tania, a ustawianie espresso robi się dziesięć razy łatwiejsze.`,
        },
        react: { like: 5 },
      },
      {
        by: "oliver",
        text: `> Measure your counter. Seriously.

Can confirm. Mine doesn't fit under the cupboards, so I pull it out every morning.`,
        translation: {
          locale: "pl",
          text: `> Zmierz blat. Poważnie.

Potwierdzam. Mój nie mieści się pod szafkami, więc co rano go wysuwam.`,
        },
        react: { haha: 6, sad: 1 },
      },
      {
        by: "leo",
        text: "What about used machines? On a student budget, new is not really an option.",
        translation: {
          locale: "pl",
          text: `A używane ekspresy? Przy studenckim budżecie nowy raczej odpada.`,
        },
      },
      {
        by: "nadia",
        re: 3,
        text: `@leo used is a great option. Check three things:

1. Ask for the descaling history.
2. Look for limescale around the group head.
3. Pull a shot before you pay, or at least watch the seller do it.`,
        translation: {
          locale: "pl",
          text: `@leo używany to świetna opcja. Sprawdź trzy rzeczy:

1. Zapytaj, jak często był odkamieniany.
2. Poszukaj kamienia wokół grupy.
3. Zrób espresso, zanim zapłacisz, albo chociaż zobacz, jak robi je sprzedawca.`,
        },
        react: { like: 4, thanks: 3 },
      },
      {
        by: "leo",
        re: 4,
        wait: 30,
        text: "Thanks @nadia, found one nearby with a full service history. Picking it up on Saturday!",
        translation: {
          locale: "pl",
          text: `Dzięki, @nadia, w okolicy jest jeden z pełną historią serwisową. Odbieram w sobotę!`,
        },
        react: { love: 3 },
      },
    ],
  },

  {
    forum: "roasting",
    by: "dev",
    title: "First roast with a popcorn popper - notes",
    prefix: "Roast log",
    tags: ["roast-logs", "beans"],
    daysAgo: 11,
    text: `Did my first roast this weekend with a hot-air popcorn popper on the balcony.

- 80 g green beans per batch
- First crack around 4:30
- Pulled at about 5:45, just after first crack ended
- Cooled in a metal colander, shaking

![The first batch, two days after roasting](beansPile)

Rested two days and brewed as pour-over. Bright and a little grassy, but *very* drinkable for a first try. Smoke was manageable outdoors; do not try this in a small kitchen.`,
    translation: {
      locale: "pl",
      title: "Pierwsze palenie w maszynce do popcornu - notatki",
      text: `W weekend po raz pierwszy paliłem kawę, w maszynce do popcornu na gorące powietrze, na balkonie.

- 80 g zielonych ziaren na partię
- Pierwsze pęknięcie około 4:30
- Koniec około 5:45, tuż po pierwszym pęknięciu
- Studzenie w metalowym durszlaku, z potrząsaniem

![Pierwsza partia, dwa dni po paleniu](beansPile)

Po dwóch dniach odpoczynku zaparzyłem ją jako przelew. Żywa i trochę trawiasta, ale jak na pierwszy raz *całkiem* do picia. Na zewnątrz dym dało się znieść, ale nie próbujcie tego w małej kuchni.`,
    },
    react: { wow: 4, like: 5 },
    followers: ["oliver", "jonas"],
    replies: [
      {
        by: "maya",
        text: "Grassy usually means a bit underdeveloped. Try another 30-45 seconds after first crack next time.",
        translation: {
          locale: "pl",
          text: `Trawiasty smak zwykle znaczy, że kawa jest trochę niedopalona. Następnym razem dodaj 30-45 sekund po pierwszym pęknięciu.`,
        },
        react: { like: 3 },
      },
      {
        by: "jonas",
        text: "This is how it starts. In a year you will own a drum roaster.",
        translation: {
          locale: "pl",
          text: `Tak to się zaczyna. Za rok będziesz mieć piec bębnowy.`,
        },
      },
      {
        by: "dev",
        re: 1,
        text: "@jonas don't, my partner is reading this forum.",
        translation: {
          locale: "pl",
          text: `@jonas cicho, moja druga połówka czyta to forum.`,
        },
        react: { haha: 8 },
      },
      {
        by: "dev",
        re: 0,
        wait: 72,
        text: `@maya batch two, +40 seconds: grassiness gone, way more sweetness. Logging everything in a spreadsheet now.

![Batch two, a little darker and much more even](beansBowl)`,
        translation: {
          locale: "pl",
          text: `@maya druga partia, +40 sekund: trawiastość zniknęła, słodyczy dużo więcej. Teraz zapisuję wszystko w arkuszu.

![Druga partia, trochę ciemniejsza i dużo równiejsza](beansBowl)`,
        },
        react: { like: 4 },
      },
      {
        by: "jonas",
        re: 3,
        text: "!gif(minions)",
        react: { haha: 5 },
      },
    ],
  },

  {
    forum: "roasting",
    by: "dev",
    title: "Roast log #3: first batch on a drum roaster",
    prefix: "Roast log",
    tags: ["roast-logs", "beans"],
    suggestTags: ["Drum roaster"],
    daysAgo: 5,
    followers: ["jonas", "hana", "leo"],
    text: `After a couple of popcorn popper roasts, I got to use a small drum roaster at a local roastery. Totally different world.

![Beans dropping into the cooling tray](coffeeRoaster)

## The roast

- 250 g of a washed Guatemalan.
- Charged at 200 °C, first crack at 8:40.
- Dropped at 10:30, about 1:50 of development.

Much more even than anything I managed with the popper, and no chaff storm on the balcony. Tasting it after three days of rest.`,
    translation: {
      locale: "pl",
      title: "Dziennik palenia nr 3: pierwsza partia w piecu bębnowym",
      text: `Po kilku paleniach w maszynce do popcornu mogłem skorzystać z małego pieca bębnowego w lokalnej palarni. Zupełnie inny świat.

![Ziarna wysypujące się na tacę chłodzącą](coffeeRoaster)

## Palenie

- 250 g mytej Gwatemali.
- Wsyp przy 200 °C, pierwsze pęknięcie w 8:40.
- Wysyp w 10:30, czyli jakieś 1:50 rozwinięcia.

Dużo równiej niż cokolwiek, co udało mi się w maszynce, i bez burzy łusek na balkonie. Spróbuję po trzech dniach odpoczynku.

**Degustacja, dzień trzeci:** mleczna czekolada, czerwone jabłko, długi słodki finisz. Moje najlepsze palenie.

![Partia po trzech dniach odpoczynku](roastedBeans)`,
    },
    react: { like: 6, wow: 4 },
    edits: [
      {
        after: 72,
        append: `**Tasting, day three:** milk chocolate, red apple, a long sweet finish. Best roast I've done.

![The batch after three days of rest](roastedBeans)`,
      },
    ],
    replies: [
      {
        by: "priya",
        text: "I want to start with a popcorn popper first. Any guides you trust?",
        translation: {
          locale: "pl",
          text: `Chcę zacząć od maszynki do popcornu. Znacie jakieś dobre poradniki?`,
        },
      },
      {
        by: "dev",
        re: 0,
        text: `@priya this one from Sweet Maria's is how I started:

!youtube(OTsC6JWM0qU)

And this one goes deeper into timing and cooling:

!youtube(ySBAVyQA-Ys)`,
        translation: {
          locale: "pl",
          text: `@priya od tego, z Sweet Maria's, sam zaczynałem:

!youtube(OTsC6JWM0qU)

A ten wchodzi głębiej w czas i studzenie:

!youtube(ySBAVyQA-Ys)`,
        },
        react: { like: 4, thanks: 2 },
      },
      {
        by: "tomasz",
        text: "1:50 of development on a washed coffee sounds perfect for filter. Can I buy a bag off you? 😄",
        translation: {
          locale: "pl",
          text: `1:50 rozwinięcia na mytej kawie to coś idealnego do przelewu. Sprzedasz mi paczkę? 😄`,
        },
        react: { haha: 2 },
      },
      {
        by: "dev",
        re: 2,
        text: "@tomasz bring a cup to the next meetup and you'll get a free tasting.",
        translation: {
          locale: "pl",
          text: `@tomasz weź kubek na następne spotkanie, a dostaniesz darmową degustację.`,
        },
      },
      {
        by: "oliver",
        text: "Do it outside. My neighbour still reminds me about my first popper roast.",
        translation: {
          locale: "pl",
          text: `Pal na zewnątrz. Sąsiad do dziś wypomina mi pierwsze palenie w maszynce.`,
        },
        react: { haha: 4 },
      },
    ],
  },

  {
    forum: "beans",
    by: "nadia",
    title: "What are you drinking this week?",
    tags: ["beans"],
    daysAgo: 3,
    text: "The weekly thread. Bean, roaster or origin, how you brew it, and one line on how it tastes.",
    translation: {
      locale: "pl",
      title: "Co pijecie w tym tygodniu?",
      text: `Cotygodniowy temat. Kawa, palarnia albo pochodzenie, sposób parzenia i jedno zdanie o smaku.`,
    },
    react: { like: 4 },
    replies: [
      {
        by: "tomasz",
        text: "Washed Ethiopian, V60. Jasmine and lemon tea. Very happy.",
        translation: {
          locale: "pl",
          text: `Myta Etiopia, V60. Jaśmin i herbata z cytryną. Bardzo zadowolony.`,
        },
      },
      {
        by: "maya",
        text: `A Brazilian natural for espresso. Milk chocolate and hazelnut, foolproof.

![This morning's cappuccino](cappuccino)`,
        translation: {
          locale: "pl",
          text: `Naturalna Brazylia do espresso. Mleczna czekolada i orzech laskowy, nie da się zepsuć.

![Dzisiejsze poranne cappuccino](cappuccino)`,
        },
      },
      {
        by: "sofia",
        text: "Same as @maya but in flat whites. Tastes like a chocolate bar.",
        translation: {
          locale: "pl",
          text: `To samo co @maya, ale we flat white. Smakuje jak tabliczka czekolady.`,
        },
        react: { haha: 1 },
      },
      {
        by: "jonas",
        text: "Colombian as cold brew concentrate. Caramel, almost no acidity.",
        translation: {
          locale: "pl",
          text: `Kolumbia jako koncentrat cold brew. Karmel, prawie zero kwasowości.`,
        },
      },
      {
        by: "hana",
        text: "A Kenyan on my Kalita. Blackcurrant, really juicy.",
        translation: {
          locale: "pl",
          text: `Kenia na mojej Kalicie. Czarna porzeczka, bardzo soczysta.

Edycja: z małej palarni dwie ulice dalej. Palą w poniedziałki, więc chodzę w środy.`,
        },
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
        translation: {
          locale: "pl",
          text: `Ciemno palona z supermarketu, French press. Smakuje jak kawa. No i co mi zrobicie?`,
        },
        react: { haha: 6, disagree: 3 },
      },
      {
        by: "nadia",
        re: 5,
        text: "@oliver no fighting allowed, it's in the guidelines 😄",
        translation: {
          locale: "pl",
          text: `@oliver nic, bijatyki są zakazane, tak jest w zasadach 😄`,
        },
        react: { haha: 5 },
      },
      {
        by: "leo",
        text: `Whatever the machine in the library basement serves. Before the first cup, this is me:

!gif(catNotYet)`,
        translation: {
          locale: "pl",
          text: `Cokolwiek naleje automat w piwnicy biblioteki. Przed pierwszą kawą to ja:

!gif(catNotYet)`,
        },
        react: { haha: 7, love: 1 },
      },
    ],
  },

  {
    forum: "beans",
    by: "hana",
    title: "My first cupping - notes from a beginner",
    prefix: "Tasting notes",
    tags: ["beans", "beginner"],
    daysAgo: 10,
    followers: ["maya", "priya", "dev"],
    text: `The roastery two streets away runs a public cupping on Saturdays, so I finally went. Eight coffees, a lot of slurping, and I understood maybe half of it.

![The cupping table before we started](cuppingTable)

What I learned:

- You smell the dry grounds first, then break the crust after four minutes.
- Slurping loudly is the point. It spreads the coffee over your tongue.
- "Citrus" means something different in every coffee.

My favourite was a Kenyan that honestly tasted like tangerines. I bought a bag on the way out.

![The bag I took home](coffeeBag)`,
    translation: {
      locale: "pl",
      title: "Mój pierwszy cupping - notatki początkującej",
      text: `Palarnia dwie ulice dalej organizuje w soboty otwarty cupping, więc w końcu poszłam. Osiem kaw, dużo siorbania, a zrozumiałam może połowę.

![Stół przed rozpoczęciem cuppingu](cuppingTable)

Czego się nauczyłam:

- Najpierw wącha się suchą zmieloną kawę, a po czterech minutach przełamuje kożuch.
- Głośne siorbanie to cały sens. Rozprowadza kawę po języku.
- „Cytrusy” w każdej kawie znaczą coś innego.

Moja ulubiona to Kenia, która naprawdę smakowała mandarynkami. Wychodząc, kupiłam paczkę.

![Paczka, którą zabrałam do domu](coffeeBag)`,
    },
    react: { like: 4, love: 5 },
    replies: [
      {
        by: "tomasz",
        text: "Tangerines in a Kenyan is the real deal. Enjoy that bag!",
        translation: {
          locale: "pl",
          text: `Mandarynki w Kenii to jest to. Ciesz się tą paczką!`,
        },
      },
      {
        by: "hana",
        re: 0,
        text: `@tomasz I bought actual tangerines to compare. It's close!

![Tasting notes, but literal](tangerines)`,
        translation: {
          locale: "pl",
          text: `@tomasz kupiłam prawdziwe mandarynki do porównania. Blisko!

![Nuty smakowe, ale dosłownie](tangerines)`,
        },
        react: { haha: 7, love: 3 },
      },
      {
        by: "sofia",
        text: "Slurping loudly in public is the best part of cupping.",
        translation: {
          locale: "pl",
          text: `Głośne siorbanie przy ludziach to najlepsza część cuppingu.`,
        },
        react: { haha: 3 },
      },
      {
        by: "ines",
        text: "Is it okay to go if you know nothing? I'd love to try.",
        translation: {
          locale: "pl",
          text: `Czy można przyjść, jeśli nic się nie wie? Chętnie bym spróbowała.`,
        },
      },
      {
        by: "hana",
        re: 3,
        text: "@ines absolutely, half the table were first-timers. Shall we go together next Saturday?",
        translation: {
          locale: "pl",
          text: `@ines jasne, połowa stołu była tam pierwszy raz. Idziemy razem w następną sobotę?`,
        },
      },
      {
        by: "ines",
        re: 4,
        text: "@hana yes! It's a date ☕",
        translation: { locale: "pl", text: `@hana tak! Jesteśmy umówione ☕` },
        react: { love: 3 },
      },
    ],
  },

  {
    forum: "beans",
    by: "oliver",
    title: "Unpopular opinion: light roasts are overrated",
    prefix: "Discussion",
    tags: ["light-roast", "dark-roast", "beans"],
    // Ended on a good note; staff close it before round two, then open it
    // again the next day once everyone has cooled down.
    closed: { after: 6, reopenAfter: 26 },
    daysAgo: 13,
    text: `I'll say it. Half the light roasts I've bought taste like hot lemon water with a ++very++ expensive label.

Everyone talks about *florals* and *stone fruit*. I get sour. Am I brewing them wrong, or is this the emperor's new coffee?

Arguments welcome. Complaints go to @nadia.`,
    translation: {
      locale: "pl",
      title: "Niepopularna opinia: jasno palone kawy są przereklamowane",
      text: `Powiem to. Połowa jasno palonych, które kupiłem, smakuje jak gorąca woda z cytryną z ++bardzo++ drogą etykietą.

Wszyscy mówią o *kwiatach* i *owocach pestkowych*. Ja czuję kwas. Źle je parzę czy to nowa kawa cesarza?

Argumenty mile widziane. Skargi przyjmuje @nadia.`,
    },
    react: { haha: 4, like: 1, disagree: 5 },
    followers: ["ines", "leo", "priya", "jonas"],
    replies: [
      {
        by: "tomasz",
        text: `> I get sour. Am I brewing them wrong

Probably, yes. Light roasts need **hotter water** and a **finer grind** than you'd think. Try 96 °C and two clicks finer.

Light roasts dissolve less easily, so a medium-roast recipe under-extracts them. That's the sourness.`,
        translation: {
          locale: "pl",
          text: `> Ja czuję kwas. Źle je parzę

Pewnie tak. Jasno palone potrzebują **gorętszej wody** i **drobniejszego mielenia**, niż się wydaje. Spróbuj 96 °C i dwa kliknięcia drobniej.

Trudniej się rozpuszczają, więc przepis na średnie palenie daje niedoekstrahowany napar. Stąd ten kwas.`,
        },
        react: { like: 5, thanks: 4 },
      },
      {
        by: "oliver",
        re: 0,
        text: "@tomasz two clicks finer, fine. But I shouldn't need a thermometer to enjoy a cup of coffee.",
        translation: {
          locale: "pl",
          text: `@tomasz dwa kliknięcia drobniej, niech będzie. Ale do przyjemności z kawy nie powinienem potrzebować termometru.`,
        },
        react: { haha: 3 },
      },
      {
        by: "hana",
        text: `> hot lemon water with a very expensive label

I laughed, but a Kenyan from the roastery near me changed my mind. Not lemon at all, more like blackcurrant jam.`,
        translation: {
          locale: "pl",
          text: `> gorąca woda z cytryną z bardzo drogą etykietą

Uśmiałam się, ale Kenia z palarni obok zmieniła moje zdanie. Żadnej cytryny, raczej dżem z czarnej porzeczki.`,
        },
        react: { like: 3 },
      },
      {
        by: "dev",
        text: `Roaster's point of view: a lot of "light" roasts are really ~~light~~ underdeveloped. Sour and grassy means the roast was too short, not that light roasting is bad.

| Taste | Usually means |
|---|---|
| Sour, grassy | Underdeveloped roast |
| Sour, bright, sweet | Under-extracted brew |
| Fruity, sweet, clean | A good light roast, brewed well |`,
        translation: {
          locale: "pl",
          text: `Z punktu widzenia palącego: wiele „jasnych” kaw jest tak naprawdę ~~jasnych~~ niedopalonych. Kwas i trawa znaczą, że palenie było za krótkie, a nie że jasne palenie jest złe.

| Smak | Zwykle oznacza |
|---|---|
| Kwaśny, trawiasty | Niedopalona kawa |
| Kwaśny, żywy, słodki | Niedoekstrahowany napar |
| Owocowy, słodki, czysty | Dobra jasno palona, dobrze zaparzona |`,
        },
        react: { like: 5, wow: 4 },
      },
      {
        by: "oliver",
        re: 3,
        text: "@dev this table is the first useful thing anyone has told me about light roasts. Fine, I'll try one more bag.",
        translation: {
          locale: "pl",
          text: `@dev ta tabela to pierwsza przydatna rzecz, jaką ktoś mi powiedział o jasnym paleniu. Dobra, spróbuję jeszcze jednej paczki.`,
        },
        react: { haha: 2, love: 2 },
      },
      {
        by: "jonas",
        text: 'Honestly, light roast people are the most insufferable crowd on the internet. If you enjoy paying 20 euros for sour water, fine, but stop acting like everyone else is too dumb to taste the "notes".',
        translation: {
          locale: "pl",
          text: `Szczerze, fani jasnego palenia to najbardziej nieznośna ekipa w internecie. Lubicie płacić 20 euro za kwaśną wodę, proszę bardzo, ale przestańcie udawać, że cała reszta jest za głupia, żeby wyczuć „nuty”.`,
        },
        react: { disagree: 5, sad: 2 },
        warning: {
          reason: "conduct",
          note: "First time from @jonas, usually fine. Points expire in a month.",
        },
      },
      {
        by: "nadia",
        re: 5,
        text: `@jonas that one crossed the line, and the team has been in touch. Good debate otherwise, so I'm keeping it open. A reminder from the guidelines:

> Be kind. Everyone started with sour shots.

Which feels extra fitting in this thread 😄`,
        translation: {
          locale: "pl",
          text: `@jonas tym razem to przesada i zespół już się odezwał. Poza tym dyskusja jest dobra, więc zostawiam ją otwartą. Przypomnienie z zasad:

> Bądź życzliwy. Każdy zaczynał od kwaśnych espresso.

W tym temacie pasuje to wyjątkowo 😄`,
        },
        react: { like: 6, thanks: 2 },
      },
      {
        by: "oliver",
        wait: 60,
        text: `Update: light roast, 96 °C, finer grind, as @tomasz said. It was ++good++. Fruity, sweet, not sour.

I take back ~~half~~ a quarter of what I said.`,
        translation: {
          locale: "pl",
          text: `Aktualizacja: jasno palona, 96 °C, drobniejsze mielenie, jak radził @tomasz. Była ++dobra++. Owocowa, słodka, bez kwasu.

Odwołuję ~~połowę~~ jedną czwartą tego, co napisałem.`,
        },
        react: { haha: 7, love: 3 },
      },
    ],
  },

  {
    forum: "filter",
    by: "tomasz",
    title: "Twarda woda z kranu: dzbanek filtrujący czy butelkowana?",
    prefix: "Question",
    tags: ["pour-over", "recipes"],
    answer: { reply: 0 },
    daysAgo: 9,
    followers: ["ines", "leo"],
    text: `Przeprowadziłem się i ta sama kawa, ten sam przepis i ten sam młynek dają teraz płaski, kredowy napar. Podejrzewam wodę, bo czajnik po tygodniu ma już biały osad.

Mój przepis na V60:

- 15 g kawy, średnie mielenie
- 250 g wody, 94 °C
- całość w około 3:00

Zastanawiam się nad trzema opcjami:

1. Dzbanek filtrujący
2. Woda butelkowana o niskiej mineralizacji
3. Woda demineralizowana z dodatkiem minerałów

Co sprawdza się u was na co dzień?`,
    translation: {
      locale: "en",
      title: "Hard tap water: filter jug or bottled?",
      text: `I moved house, and the same coffee, the same recipe and the same grinder now give me a flat, chalky cup. I suspect the water, because my kettle has a white crust after just a week.

My V60 recipe:

- 15 g of coffee, medium grind
- 250 g of water, 94 °C
- done in about 3:00

I am considering three options:

1. A filter jug
2. Low-mineral bottled water
3. Demineralised water with minerals added

What works for you day to day?`,
    },
    react: { like: 5, thanks: 1 },
    replies: [
      {
        by: "maya",
        text: "Start with one bottle of low-mineral water, before you buy anything. Brew it next to your tap water with the same recipe. If the bottled cup is clearly better, a filter jug will get you most of the way there.",
        translation: {
          locale: "pl",
          text: `Zanim cokolwiek kupisz, weź jedną butelkę wody niskozmineralizowanej. Zaparz na niej kawę obok tej z kranówki, według tego samego przepisu. Jeśli butelkowana wyraźnie wygra, dzbanek filtrujący załatwi większość sprawy.`,
        },
        react: { like: 5, thanks: 2 },
      },
      {
        by: "oliver",
        text: "A jug, but change the cartridge on time. An old one does nothing except hold water.",
        translation: {
          locale: "pl",
          text: `Dzbanek, ale wymieniaj wkład na czas. Stary nie robi nic poza trzymaniem wody.`,
        },
        react: { haha: 3, like: 2 },
      },
      {
        by: "tomasz",
        re: 0,
        wait: 22,
        text: "@maya zrobiłem test w ciemno i różnica jest ogromna. Na butelkowanej wróciła słodycz i owoce, a kranówka smakuje jak karton. Zamawiam dzbanek.",
        translation: {
          locale: "en",
          text: `@maya I did a blind test and the difference is huge. With bottled water the sweetness and fruit came back, and the tap water tastes like cardboard. Ordering a jug.`,
        },
        react: { like: 4, wow: 2 },
      },
      {
        by: "hana",
        text: "I had the same chalky taste and blamed my beans for months. Reading this in translation just saved my next bag.",
        translation: {
          locale: "pl",
          text: `Miałam ten sam kredowy posmak i miesiącami obwiniałam ziarna. Ten wątek, przeczytany w tłumaczeniu, właśnie uratował moją następną paczkę.`,
        },
        react: { love: 3 },
      },
      {
        by: "tomasz",
        re: 3,
        text: "@hana cieszę się! Daj znać, jak wyjdzie. I odkamień czajnik, u mnie to też pomogło.",
        translation: {
          locale: "en",
          text: `@hana glad to hear it! Let me know how it goes. And descale your kettle, that helped me too.`,
        },
        react: { like: 2 },
      },
    ],
  },
  {
    forum: "announcements",
    by: "staff",
    title: "Spotkanie w Warszawie - kto wpada?",
    prefix: "Event",
    tags: ["announcement", "meetups"],
    daysAgo: 4,
    followers: ["sofia"],
    text: `Po udanym kawowym poranku czas na spotkanie w Polsce! Rezerwujemy stolik w Warszawie, w sobotę o 11:00.

## Plan

- Degustacja trzech kaw z przelewu, w ciemno
- Krótki pokaz metody 4:6, prowadzi @tomasz
- Wymiana ziaren: przynieś paczkę, wróć z inną

!info Wstęp jest wolny, a sprzęt czeka na miejscu. Wystarczy ulubiony kubek.

Napisz w odpowiedzi, czy będziesz i co chcesz przynieść.`,
    translation: {
      locale: "en",
      title: "Meetup in Warsaw - who is coming?",
      text: `After a great coffee morning, it is time for a meetup in Poland! We are booking a table in Warsaw, on Saturday at 11:00.

## The plan

- A blind tasting of three pour-overs
- A short demo of the 4:6 method, led by @tomasz
- A bean swap: bring one bag, go home with another

!info It is free, and the gear will be there. All you need is your favourite mug.

Reply to tell us if you are coming and what you want to bring.`,
    },
    react: { love: 4, like: 3 },
    replies: [
      {
        by: "tomasz",
        text: "Będę! Biorę dwa drippery, wagę i kawę z Kenii, która pachnie czarną porzeczką.",
        translation: {
          locale: "en",
          text: `I will be there! I am bringing two drippers, a scale and a Kenyan coffee that smells of blackcurrant.`,
        },
        react: { like: 4, love: 1 },
      },
      {
        by: "nadia",
        text: 'I am in Warsaw that weekend, count me in! My Polish ends at "kawa" and "dziękuję", is that enough?',
        translation: {
          locale: "pl",
          text: `Akurat będę wtedy w Warszawie, wpiszcie mnie na listę! Mój polski kończy się na „kawa” i „dziękuję”, wystarczy?`,
        },
        react: { haha: 5 },
      },
      {
        by: "tomasz",
        re: 1,
        text: "@nadia to dokładnie dwa słowa, których potrzebujesz. Resztę przetłumaczymy na miejscu.",
        translation: {
          locale: "en",
          text: `@nadia those are exactly the two words you need. We will translate the rest on the spot.`,
        },
        react: { haha: 3, love: 2 },
      },
      {
        by: "leo",
        text: "Too far for my student budget this time, but please post photos!",
        translation: {
          locale: "pl",
          text: `Tym razem za daleko jak na mój studencki budżet, ale koniecznie wrzućcie zdjęcia!`,
        },
        react: { like: 2 },
      },
    ],
  },

  {
    forum: "offtopic",
    by: "sofia",
    title: "Show us your favourite mug",
    daysAgo: 6,
    text: `Not the most expensive one, the one you always reach for. Mine is a plain white cup on a blue saucer from my grandmother's kitchen. The saucer is chipped, the cup is too small for latte art, and it's perfect for Sunday mornings.

![My grandmother's cup and saucer](mugOnSaucer)`,
    translation: {
      locale: "pl",
      title: "Pokażcie swój ulubiony kubek",
      text: `Nie najdroższy, tylko ten, po który zawsze sięgacie. Mój to zwykła biała filiżanka na niebieskim spodku z kuchni mojej babci. Spodek jest wyszczerbiony, filiżanka za mała na latte art, a na niedzielne poranki jest idealna.

![Filiżanka i spodek mojej babci](mugOnSaucer)`,
    },
    react: { love: 6 },
    replies: [
      {
        by: "hana",
        text: "A handmade one from a ceramics class. It is lopsided and I love it.",
        translation: {
          locale: "pl",
          text: `Własnoręcznie zrobiony na zajęciach z ceramiki. Jest krzywy i go uwielbiam.`,
        },
        react: { love: 3 },
      },
      {
        by: "leo",
        text: "Free mug from a careers fair. Holds a lot of coffee, which is what matters.",
        translation: {
          locale: "pl",
          text: `Darmowy kubek z targów pracy. Mieści dużo kawy, a to się liczy.`,
        },
        react: { haha: 4 },
      },
      {
        by: "tomasz",
        text: "A small glass cup, so I can see the colour of the brew. Very nerdy, I know.",
        translation: {
          locale: "pl",
          text: `Mała szklana filiżanka, żebym widział kolor naparu. Wiem, straszne kujoństwo.`,
        },
      },
      {
        by: "ines",
        text: "A tiny espresso cup I stole from... I mean, bought at a café in Porto.",
        translation: {
          locale: "pl",
          text: `Maleńka filiżanka do espresso, którą ukradłam... to znaczy kupiłam w kawiarni w Porto.`,
        },
        react: { haha: 6 },
      },
      {
        by: "priya",
        text: "!gif(catMug)",
        react: { love: 5, haha: 2 },
      },
    ],
  },
  {
    forum: "offtopic",
    by: "ines",
    title: "The most beautiful café you've been to?",
    daysAgo: 2.5,
    followers: ["sofia", "tomasz", "nadia"],
    text: `Not the best coffee necessarily, the place itself. I found this one on a trip last month: plants everywhere, a glass roof, and nobody in a hurry.

![Plants, a glass roof and nobody in a hurry](cafeGarden)

Where is yours?`,
    translation: {
      locale: "pl",
      title: "Najpiękniejsza kawiarnia, w jakiej byliście?",
      text: `Niekoniecznie najlepsza kawa, chodzi o samo miejsce. Na tę trafiłam w zeszłym miesiącu w podróży: wszędzie rośliny, szklany dach i nikt się nie spieszy.

![Rośliny, szklany dach i nikt się nie spieszy](cafeGarden)

A wasza?`,
    },
    react: { love: 6 },
    replies: [
      {
        by: "maya",
        text: "The café downstairs from my old job, purely because I trained there. Not pretty, but it's home.",
        translation: {
          locale: "pl",
          text: `Kawiarnia na dole w mojej dawnej pracy, tylko dlatego, że tam się uczyłam. Ładna nie jest, ale to dom.`,
        },
        react: { love: 2 },
      },
      {
        by: "jonas",
        text: "A tiny kiosk on a ferry in Stockholm. Terrible coffee, best view.",
        translation: {
          locale: "pl",
          text: `Malutki kiosk na promie w Sztokholmie. Okropna kawa, najlepszy widok.`,
        },
        react: { haha: 2 },
      },
      {
        by: "hana",
        text: `Cheating with a tea house, but this tray in Kyoto was the calmest morning of my life.

![A tea tray in Kyoto](teaTray)`,
        translation: {
          locale: "pl",
          text: `Trochę oszukuję, bo to herbaciarnia, ale ta taca w Kioto to najspokojniejszy poranek mojego życia.

![Taca z herbatą w Kioto](teaTray)`,
        },
        react: { love: 4 },
      },
      {
        by: "leo",
        text: "The university library café, because it's open until midnight.",
        translation: {
          locale: "pl",
          text: `Kawiarnia w bibliotece uniwersyteckiej, bo jest otwarta do północy.`,
        },
        react: { haha: 3 },
      },
      {
        by: "oliver",
        text: "Any café that doesn't play music too loud. A rare species.",
        translation: {
          locale: "pl",
          text: `Każda, w której muzyka nie gra za głośno. Rzadki gatunek.`,
        },
        react: { like: 3 },
      },
      {
        by: "sofia",
        re: 4,
        text: "!gif(catAtCafe)",
        react: { love: 6 },
      },
    ],
  },
  // A topic that is only a GIF, answered mostly in GIFs.
  {
    forum: "offtopic",
    by: "leo",
    title: "POV: the bag is empty and it's Monday",
    daysAgo: 1.4,
    text: "!gif(noCoffee)",
    translation: {
      locale: "pl",
      title: "Gdy paczka jest pusta, a tu poniedziałek",
      text: `!gif(noCoffee)`,
    },
    react: { haha: 9, sad: 2 },
    replies: [
      { by: "jonas", text: "!gif(catBusiness)", react: { haha: 6 } },
      {
        by: "maya",
        text: `Come by the café, first one is on me.

!gif(espressoPour)`,
        translation: {
          locale: "pl",
          text: `Wpadnij do kawiarni, pierwsza na mój koszt.

!gif(espressoPour)`,
        },
        react: { love: 5 },
      },
      { by: "leo", re: 1, text: "!gif(sheepThumbsUp)", react: { haha: 3 } },
      {
        by: "nadia",
        text: "This is why the guidelines say to keep a backup bag. (They don't, but they should.)",
        translation: {
          locale: "pl",
          text: `Właśnie dlatego w zasadach jest, żeby mieć zapasową paczkę. (Nie ma, ale powinno być.)`,
        },
        react: { haha: 4 },
      },
    ],
  },
  {
    forum: "offtopic",
    by: "deals",
    title: "ESPRESSO MACHINES 80% OFF!!! LIMITED STOCK",
    hidden: { after: 0.5, reason: "Spam: advertising a shop." },
    daysAgo: 1.2,
    text: `Best prices on all espresso machines and grinders, **80% OFF** today only!!!

Visit our shop and order now, free delivery, best deals every day. Contact us for wholesale.`,
    translation: {
      locale: "pl",
      title: "EKSPRESY DO KAWY 80% TANIEJ!!! OGRANICZONA ILOŚĆ",
      text: `Najlepsze ceny na wszystkie ekspresy i młynki, **80% TANIEJ** tylko dziś!!!

Odwiedź nasz sklep i zamów teraz, darmowa dostawa, najlepsze okazje każdego dnia. W sprawie hurtu napisz do nas.`,
    },
    reportedBy: [
      {
        by: "nadia",
        description:
          "Spam - new account advertising a shop, posted in several places.",
      },
      { by: "oliver", description: "Looks like a scam shop." },
    ],
    warning: {
      reason: "spam",
      note: "Brand new account, same shop link in the blog comments too.",
    },
    replies: [
      {
        by: "oliver",
        text: "80% off a new machine is not a deal, it is a warning sign. Reported.",
        translation: {
          locale: "pl",
          text: `80% taniej za nowy ekspres to nie okazja, tylko znak ostrzegawczy. Zgłoszone.`,
        },
        react: { like: 6 },
      },
    ],
  },
  // The word filters at work (`filters.ts`): masked words in a friendly
  // thread, a fair post held and approved, spam held or refused outright.
  {
    // Posted under Espresso; staff move it where grinder questions live and
    // add the tag it was missing.
    forum: "espresso",
    by: "jonas",
    title: "Is a hand grinder enough for espresso?",
    prefix: "Question",
    tags: ["espresso"],
    moderation: [
      { action: "move", to: "grinders", after: 1.5 },
      { action: "retag", tags: ["grinders", "espresso"], after: 1.6 },
    ],
    daysAgo: 6.5,
    text: "Thinking of skipping the electric grinder and going manual for espresso. Realistic, or will I regret it every single morning?",
    translation: {
      locale: "pl",
      title: "Czy młynek ręczny wystarczy do espresso?",
      text: `Myślę, żeby odpuścić elektryczny i do espresso mielić ręcznie. Realne czy będę tego żałować każdego ranka?`,
    },
    replies: [
      {
        by: "leo",
        text: "Totally realistic. Mine does espresso fine, it just takes a minute of cranking.",
        translation: {
          locale: "pl",
          text: `Całkowicie realne. Mój radzi sobie z espresso, tylko trzeba minutę pokręcić.`,
        },
        react: { like: 3 },
      },
      {
        // "noob" is masked as "newcomer".
        by: "dev",
        text: "Ask any noob what they regret and it is the blade grinder, never the hand grinder. Buy once, cry once.",
        translation: {
          locale: "pl",
          text: `Zapytaj dowolnego nowicjusza, czego żałuje, a powie, że młynka ostrzowego, nigdy ręcznego. Kup raz, płacz raz.`,
        },
        react: { like: 2 },
      },
      {
        // "Damn" is masked as "****".
        by: "priya",
        re: 1,
        text: 'Damn, "buy once, cry once" is exactly what my wallet needed to hear.',
        translation: {
          locale: "pl",
          text: `****, „kup raz, płacz raz” to dokładnie to, co musiał usłyszeć mój portfel.`,
        },
        react: { haha: 2 },
      },
      {
        // "idiot" becomes "friend".
        by: "oliver",
        text: "Go electric, you idiot 😄 Your arms will thank you at 6am.",
        translation: {
          locale: "pl",
          text: `Bierz elektryczny, przyjacielu 😄 Twoje ręce podziękują ci o 6 rano.`,
        },
        react: { haha: 3 },
      },
      {
        by: "jonas",
        text: "Ordered a hand grinder anyway. Report back next week!",
        translation: {
          locale: "pl",
          text: `I tak zamówiłem ręczny. Za tydzień zdam relację!`,
        },
        react: { thanks: 2 },
      },
    ],
  },
  {
    // "promo code" holds it for approval; staff read it and let it through.
    forum: "roasting",
    by: "sofia",
    title: "Our local roaster gave the forum a discount",
    prefix: "Deal",
    tags: ["beans"],
    daysAgo: 5.5,
    text: `Talked to the folks at Hill Street Roasters on Saturday. They offered everyone here 10% off whole beans for a month, promo code **FORUM10** at the counter.

No affiliation, I just like their washed Ethiopians.`,
    translation: {
      locale: "pl",
      title: "Nasza lokalna palarnia dała forum zniżkę",
      text: `W sobotę udało mi się pogadać z ludźmi z Hill Street Roasters. Każdy stąd dostanie u nich przez miesiąc 10% zniżki na kawę ziarnistą, wystarczy podać przy kasie kod **FORUM10**.

Nie mam z tego nic, po prostu lubię ich myte Etiopie.`,
    },
    react: { like: 4 },
    replies: [
      {
        by: "maya",
        text: "Used it yesterday, the Yirgacheffe is lovely. Thanks Sofia!",
        translation: {
          locale: "pl",
          text: `Skorzystałam wczoraj, Yirgacheffe jest przepyszna. Dzięki, Sofia!`,
        },
        react: { like: 2 },
      },
      {
        by: "oliver",
        text: "Nice of them. And nice of the mods to let this one through.",
        translation: {
          locale: "pl",
          text: `Miło z ich strony. I miło, że moderatorzy to przepuścili.`,
        },
        react: { haha: 2 },
      },
    ],
  },
  {
    // Two held words at once; it waits in Approvals for a moderator.
    forum: "offtopic",
    by: "deals",
    title: "Crypto giveaway for coffee lovers ☕💰",
    daysAgo: 2.2,
    text: `Celebrating our launch with a **crypto giveaway**! Send a small amount to verify your wallet and get 10x back.

DM me on Telegram for details.`,
    translation: {
      locale: "pl",
      title: "Rozdajemy kryptowaluty miłośnikom kawy ☕💰",
      text: `Świętujemy start i **rozdajemy kryptowaluty**! Wyślij małą kwotę, żeby zweryfikować portfel, a dostaniesz 10 razy tyle.

Po szczegóły napisz do mnie na Telegramie.`,
    },
    filtered: { keepInQueue: true },
    replies: [],
  },
  {
    // Refused, and refused again: look-alikes count as the word.
    forum: "offtopic",
    by: "deals",
    title: "FREE ROBUX for every member",
    daysAgo: 1.6,
    text: "Get free robux today, no survey needed!",
    filtered: {
      retry: {
        title: "FR33 R0BUX for every member",
        text: "Get FR33 R0BUX today, no survey needed!!",
      },
    },
    replies: [],
  },
  {
    forum: "coldbrew",
    by: "hana",
    // A vague title that staff make searchable.
    title: "cold brew help pls",
    prefix: "Question",
    tags: ["cold-brew", "beginner"],
    moderation: [
      {
        action: "retitle",
        title: "Cold brew ratio for a 1 litre jar?",
        after: 2,
      },
      { action: "prefix", prefix: "Recipe", after: 3 },
    ],
    answer: { reply: 0 },
    daysAgo: 3.5,
    text: "Making my first batch this weekend. What ratio do you use for a 1 litre jar, and how long do you steep it?",
    translation: {
      locale: "pl",
      title: "Jaka proporcja cold brew na litrowy słoik?",
      text: `W ten weekend robię pierwszą partię. Jakiej proporcji używacie na litrowy słoik i ile to macerujecie?`,
    },
    replies: [
      {
        by: "ines",
        text: "1:8 with a coarse grind, 16 hours in the fridge, then dilute 1:1 with water or milk. Hard to mess up.",
        translation: {
          locale: "pl",
          text: `1:8, grube mielenie, 16 godzin w lodówce, potem rozcieńczyć 1:1 wodą albo mlekiem. Trudno to zepsuć.`,
        },
        react: { like: 4, thanks: 1 },
      },
      {
        // "c4sin0" is "casino": held, and left for the moderators.
        by: "deals",
        text: "While it steeps, try the best c4sin0 bonuses of the week, link in my profile!",
        translation: {
          locale: "pl",
          text: `Zanim się zaparzy, sprawdź najlepsze bonusy tygodnia w kasynie, link w moim profilu!`,
        },
        filtered: { keepInQueue: true },
      },
      {
        // Refused: the spammer does not try again.
        by: "deals",
        text: "Want more people to see your cold brew? Buy followers from us, cheap!",
        filtered: {},
      },
      {
        by: "hana",
        re: 0,
        text: "16 hours it is. Thanks Inês, starting it tonight.",
        translation: {
          locale: "pl",
          text: `Czyli 16 godzin. Dzięki, Inês, zaczynam dziś wieczorem.`,
        },
        react: { like: 2 },
      },
      {
        // "Crap" is masked as "****".
        by: "tomasz",
        text: "Crap, I always forget to dilute it and end up wide awake until 3am.",
        translation: {
          locale: "pl",
          text: `****, zawsze zapominam ją rozcieńczyć i nie śpię do trzeciej w nocy.`,
        },
        react: { haha: 3 },
      },
    ],
  },
  ...DEMO_MODERATION_TOPICS,
  ...DEMO_POLL_TOPICS,
];
