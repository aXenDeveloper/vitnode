/**
 * Topics staff tidy up with the moderation tools: a duplicate merged into an
 * older topic, a side conversation split into its own, and a vague title
 * rewritten until it says something (**Title history**).
 */
import type { DemoTopic } from "./conversations";

import { DUPLICATE_REPLY, SPLIT_REPLY } from "./reply-templates";

export const DEMO_MODERATION_TOPICS: DemoTopic[] = [
  // Asked before: closed with a link, its replies join the older topic.
  {
    forum: "filter",
    by: "ines",
    title: "Sour V60, what am I doing wrong?",
    prefix: "Question",
    tags: ["pour-over", "beginner"],
    moderation: [
      {
        action: "merge",
        after: "end",
        into: "Why does my pour-over taste sour and empty?",
      },
    ],
    daysAgo: 10.8,
    text: "Every cup comes out sour, no matter which beans I buy. 15 g of coffee, 250 g of water, done in two minutes. Is it me or the dripper?",
    translation: {
      locale: "pl",
      title: "Kwaśna kawa z V60, co robię źle?",
      text: `Każda kawa wychodzi kwaśna, niezależnie od ziaren. 15 g kawy, 250 g wody, koniec po dwóch minutach. To ja czy dripper?`,
    },
    react: { like: 1 },
    replies: [
      {
        by: "oliver",
        text: "Two minutes is too fast. Grind finer. It's always grind finer.",
        translation: {
          locale: "pl",
          text: `Dwie minuty to za szybko. Miel drobniej. Zawsze chodzi o drobniejsze mielenie.`,
        },
        react: { haha: 3, like: 2 },
      },
      {
        by: "ines",
        re: 0,
        text: "@oliver two clicks finer and it already tastes less like lemon. Going for two more.",
        translation: {
          locale: "pl",
          text: `@oliver dwa kliknięcia drobniej i już mniej smakuje cytryną. Próbuję jeszcze dwa.`,
        },
        react: { like: 2 },
      },
      {
        by: "hana",
        text: "For me it was the water: I let it cool down for too long. Now I pour right after it boils.",
        translation: {
          locale: "pl",
          text: `U mnie winna była woda: za długo stygła. Teraz leję od razu po zagotowaniu.`,
        },
        react: { thanks: 2 },
      },
      {
        by: "staff",
        text: DUPLICATE_REPLY.body,
        translation: {
          locale: "pl",
          text: `Mamy już temat o tym samym, więc przenosimy tam odpowiedzi. Zacznij od oznaczonej odpowiedzi, być może to wystarczy.`,
        },
      },
    ],
  },
  // The tea question and its answers move to a topic of their own.
  {
    forum: "machines",
    by: "hana",
    title: "Which kettle do you use?",
    prefix: "Question",
    tags: ["home-setup", "buying-advice"],
    moderation: [
      {
        action: "split",
        after: "end",
        replies: [1],
        title: "What temperature for green tea?",
        introduction:
          "This started in the topic about kettles and deserves its own. How hot is your water for green tea, and how long do you steep it?",
        translation: {
          locale: "pl",
          title: "Jaka temperatura do zielonej herbaty?",
          text: `Zaczęło się w temacie o czajnikach, a zasługuje na własny. Jak gorącą wodą zalewacie zieloną herbatę i jak długo ją parzycie?`,
        },
      },
    ],
    daysAgo: 9.6,
    text: "My old kettle gave up this morning. What do you use, and would you buy it again?",
    translation: {
      locale: "pl",
      title: "Jakiego czajnika używacie?",
      text: `Mój stary czajnik dziś rano odmówił współpracy. Czego używacie i czy kupilibyście to samo jeszcze raz?`,
    },
    react: { like: 2, sad: 1 },
    replies: [
      {
        by: "tomasz",
        text: "A gooseneck with temperature control. Expensive, and yes, I'd buy it again tomorrow.",
        translation: {
          locale: "pl",
          text: `Z gęsią szyją i regulacją temperatury. Drogi i tak, jutro bez wahania ten sam.`,
        },
        react: { like: 4 },
      },
      {
        by: "jonas",
        text: "Slightly off topic: does anyone use theirs for green tea? Mine always turns out bitter.",
        translation: {
          locale: "pl",
          text: `Trochę nie na temat: czy ktoś parzy w ten sposób zieloną herbatę? Moja zawsze wychodzi gorzka.`,
        },
        react: { like: 1 },
      },
      {
        by: "hana",
        re: 1,
        text: "@jonas 70 °C and two minutes. Boiling water is what makes it bitter.",
        translation: {
          locale: "pl",
          text: `@jonas 70 °C i dwie minuty. To wrzątek daje tę gorycz.`,
        },
        react: { thanks: 3, like: 2 },
      },
      {
        by: "oliver",
        re: 2,
        text: "@hana so I've been making tea wrong for twenty years. Good to know.",
        translation: {
          locale: "pl",
          text: `@hana czyli od dwudziestu lat źle parzę herbatę. Dobrze wiedzieć.`,
        },
        react: { haha: 5 },
      },
      {
        by: "dev",
        text: "A cheap stovetop gooseneck and a kitchen thermometer. Less elegant, same coffee.",
        translation: {
          locale: "pl",
          text: `Tani czajnik z gęsią szyją na kuchenkę i termometr kuchenny. Mniej elegancko, kawa ta sama.`,
        },
        react: { like: 3 },
      },
      {
        by: "staff",
        text: SPLIT_REPLY.body,
        translation: {
          locale: "pl",
          text: `Część tej rozmowy zasługuje na własny temat, więc przenosimy tam te odpowiedzi. O pierwszym pytaniu piszcie dalej tutaj.`,
        },
      },
    ],
  },
  // Renamed twice by its author, then once by staff.
  {
    forum: "grinders",
    by: "leo",
    title: "HELP!!!",
    prefix: "Problem",
    form: {
      template: "problem",
      answers: {
        brew: "Both",
        model: "Steel burr hand grinder, two years old",
        steps:
          "Took it apart again and wiped every part.\nTurned it without beans: it still squeaks.",
        unplugged: "yes",
      },
      dates: { since: 1 },
    },
    tags: ["grinders", "maintenance"],
    edits: [
      { title: "My grinder is making a noise" },
      { after: 3, title: "Hand grinder squeaks after cleaning" },
    ],
    moderation: [
      {
        action: "retitle",
        after: 20,
        title: "Hand grinder squeaks after cleaning: how to fix it",
      },
    ],
    answer: { reply: 0 },
    daysAgo: 5.2,
    text: "I took my hand grinder apart to clean it, put it back together, and now it squeaks on every turn. Did I break it?",
    translation: {
      locale: "pl",
      title: "Młynek ręczny skrzypi po czyszczeniu: jak to naprawić",
      text: `Mój ręczny młynek po rozłożeniu, wyczyszczeniu i złożeniu skrzypi przy każdym obrocie. Czy jest zepsuty?`,
    },
    react: { sad: 2, haha: 1 },
    replies: [
      {
        by: "dev",
        text: "Not broken. The shaft is probably dry or the washer is in the wrong place. Take it apart again, compare it with the diagram in the manual, and put one drop of food-safe oil on the bearings.",
        translation: {
          locale: "pl",
          text: `Nie jest zepsuty. Pewnie oś jest sucha albo podkładka trafiła w złe miejsce. Rozłóż go jeszcze raz, porównaj z rysunkiem w instrukcji i daj na łożyska kroplę oleju dopuszczonego do żywności.`,
        },
        react: { like: 4, thanks: 2 },
      },
      {
        by: "leo",
        re: 0,
        text: "It was the washer. It was on the table the whole time.",
        translation: {
          locale: "pl",
          text: `To była podkładka. Cały czas leżała na stole.`,
        },
        react: { haha: 7 },
      },
    ],
  },
];
