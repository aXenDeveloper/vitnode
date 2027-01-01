/**
 * Topics whose polls use different settings, so every state of a poll can be
 * seen on the site: a survey, a ranking, public votes, results open to
 * everyone, results hidden until the end, a poll that has not opened and one
 * staff closed. The meetup topic in `conversations.ts` has the everyday kind.
 */
import type { DemoTopic } from "./conversations";

export const DEMO_POLL_TOPICS: DemoTopic[] = [
  // Closed by staff: the final results, for everyone.
  {
    forum: "announcements",
    by: "nadia",
    title: "Pick our next brewing challenge",
    prefix: "Event",
    tags: ["announcement"],
    daysAgo: 17,
    text: `One challenge, two weeks, everyone joins in with the gear they already have. Which one should we do?

We'll close the poll in five days and start the weekend after.`,
    translation: {
      locale: "pl",
      title: "Wybierzcie nasze następne wyzwanie",
      text: `Jedno wyzwanie, dwa tygodnie, każdy bierze udział ze sprzętem, który już ma. Które robimy?

Za pięć dni zamkniemy ankietę, a startujemy w kolejny weekend.`,
    },
    poll: {
      question: "Which challenge should we do next?",
      options: [
        "Same beans, three methods",
        "Two weeks without sugar",
        "The best cup under 1 euro",
        "Brew without a scale",
      ],
      closedAfter: 120,
      votes: {
        maya: [[0]],
        tomasz: [[0]],
        dev: [[0]],
        leo: [[2]],
        sofia: [[0]],
        oliver: [[2]],
        ines: [[0]],
        hana: [[3]],
        jonas: [[2]],
        priya: [[0]],
      },
    },
    react: { like: 4 },
    replies: [
      {
        by: "tomasz",
        text: "Brewing without a scale is not a challenge, it is a cry for help.",
        translation: {
          locale: "pl",
          text: `Parzenie bez wagi to nie wyzwanie, tylko wołanie o pomoc.`,
        },
        react: { haha: 5 },
      },
      {
        by: "nadia",
        wait: 121,
        text: "The poll is closed: **Same beans, three methods** wins with 6 votes out of 10. Grab a bag, we start on Saturday!",
        translation: {
          locale: "pl",
          text: `Ankieta zamknięta: wygrywa **Same beans, three methods** z 6 głosami na 10. Kupcie paczkę, zaczynamy w sobotę!`,
        },
        react: { love: 4, like: 3 },
      },
    ],
  },
  // Five questions on one ballot, the later ones optional.
  {
    forum: "announcements",
    by: "staff",
    title: "Community survey: how do you brew?",
    prefix: "Survey",
    tags: ["announcement"],
    daysAgo: 8.5,
    text: `Five short questions about your coffee, so we know which guides to write next. It takes about a minute.

Only the first two need an answer. Skip the rest if you like.`,
    translation: {
      locale: "pl",
      title: "Ankieta społeczności: jak parzycie kawę?",
      text: `Pięć krótkich pytań o waszą kawę, żebyśmy wiedzieli, jakie poradniki pisać dalej. Zajmie to około minuty.

Odpowiedzi wymagają tylko dwa pierwsze. Resztę można pominąć.`,
    },
    poll: {
      title: "How do you brew?",
      description: "Your answers decide which guides we write next.",
      question: "What do you brew most often?",
      options: ["Espresso", "Pour-over", "Immersion", "Moka pot", "Cold brew"],
      additionalQuestions: [
        {
          question: "How many cups do you drink a day?",
          options: ["One", "Two or three", "Four or more"],
        },
        {
          question: "What do you own?",
          options: [
            "Scale",
            "Hand grinder",
            "Electric grinder",
            "Gooseneck kettle",
            "Espresso machine",
          ],
          maxChoices: 5,
          optional: true,
        },
        {
          question: "Which guides should we write next?",
          options: [
            "Dialing in espresso",
            "Water for coffee",
            "Milk and latte art",
            "Roasting at home",
          ],
          maxChoices: 2,
          optional: true,
        },
        {
          question: "How long have you been here?",
          options: ["Less than a month", "Longer"],
          optional: true,
        },
      ],
      allowVoteChange: true,
      closesInDays: 12,
      votes: {
        maya: [[0], [2], [0, 2, 4], [2], [1]],
        tomasz: [[1], [1], [0, 1, 3], [1], [1]],
        priya: [[3], [1], [4], [0, 2], []],
        dev: [[1], [2], [0, 2, 3], [3], [1]],
        sofia: [[0], [1], [0, 2, 4], [2], [1]],
        leo: [[2], [2], [1], [0, 1], [0]],
        jonas: [[4], [1], [0, 2], [], [1]],
        hana: [[1], [0], [0, 3], [1], []],
        oliver: [[0], [1], [], [], []],
        nadia: [[2], [1], [0, 1], [1, 3], [1]],
        ines: [[2], [0], [], [0], [0]],
      },
    },
    react: { like: 5 },
    replies: [
      {
        by: "oliver",
        text: "Answered the two that need an answer and not one more. A perfectly designed survey.",
        translation: {
          locale: "pl",
          text: `Moje odpowiedzi: dwie wymagane i ani jednej więcej. Idealnie zaprojektowana ankieta.`,
        },
        react: { haha: 5 },
      },
      {
        by: "tomasz",
        text: "Vote for the water guide. It's 98% of your cup and nobody talks about it.",
        translation: {
          locale: "pl",
          text: `Głosujcie na poradnik o wodzie. To 98% filiżanki, a nikt o niej nie mówi.`,
        },
        react: { like: 4, haha: 1 },
      },
    ],
  },
  // Ranked: members put every choice in order, and each place gives points.
  {
    forum: "beans",
    by: "dev",
    title: "Group buy: rank the four finalists",
    prefix: "Discussion",
    tags: ["beans"],
    daysAgo: 3.6,
    text: `We have enough people for a 10 kg order, so we get the wholesale price. Four coffees are left.

Put them in order, best first. A coffee everyone has second can beat one that half of us have last, which is the point.`,
    translation: {
      locale: "pl",
      title: "Wspólne zamówienie: ułóżcie czterech finalistów",
      text: `Zebrało się dość osób na zamówienie 10 kg, więc mamy cenę hurtową. Zostały cztery kawy.

Ułóżcie je od najlepszej. Kawa, którą wszyscy mają na drugim miejscu, może wygrać z taką, którą połowa stawia na końcu, i o to chodzi.`,
    },
    poll: {
      question: "Which coffee should we order?",
      options: [
        "Ethiopia Guji, washed",
        "Colombia Huila, washed",
        "Brazil Cerrado, natural",
        "Kenya Nyeri, washed",
      ],
      ranked: true,
      allowVoteChange: true,
      closesInDays: 5,
      votes: {
        tomasz: [[3, 0, 1, 2]],
        maya: [[1, 2, 0, 3]],
        oliver: [[2, 1, 0, 3]],
        hana: [[3, 1, 0, 2]],
        sofia: [[0, 1, 3, 2]],
        jonas: [[2, 1, 3, 0]],
        ines: [[1, 0, 2, 3]],
        leo: [[2, 1, 0, 3]],
      },
    },
    react: { like: 3 },
    followers: ["priya"],
    replies: [
      {
        by: "oliver",
        text: "Brazil first. It tastes like coffee.",
        translation: {
          locale: "pl",
          text: `Brazylia na pierwszym. Smakuje jak kawa.`,
        },
        react: { haha: 4 },
      },
      {
        by: "tomasz",
        re: 0,
        text: "@oliver I put it last with great care.",
        translation: {
          locale: "pl",
          text: `@oliver a u mnie, po głębokim namyśle, na ostatnim.`,
        },
        react: { haha: 6 },
      },
    ],
  },
  // Results stay hidden until the end, even for those who voted.
  {
    forum: "filter",
    by: "tomasz",
    title: "Blind test: which cup is the expensive one?",
    prefix: "Question",
    tags: ["pour-over"],
    daysAgo: 3.1,
    text: `I brewed three coffees the same way: 15 g, 250 g of water, 94 °C. One costs 9 euros a bag, one 16 and one 38.

- **Cup A** is sweet and round, with some chocolate
- **Cup B** is bright, floral and a bit like tea
- **Cup C** is fruity and slightly boozy

Which one is the 38 euro bag? You get one guess, and nobody sees the results until the poll closes.`,
    translation: {
      locale: "pl",
      title: "Test w ciemno: która filiżanka jest ta droga?",
      text: `Trzy kawy zaparzone tak samo: 15 g, 250 g wody, 94 °C. Jedna kosztuje 9 euro za paczkę, druga 16, a trzecia 38.

- **Filiżanka A** jest słodka i okrągła, z nutą czekolady
- **Filiżanka B** jest żywa, kwiatowa i trochę jak herbata
- **Filiżanka C** jest owocowa i lekko alkoholowa

Która to ta za 38 euro? Macie jeden strzał, a wyników nikt nie zobaczy, dopóki ankieta się nie zamknie.`,
    },
    poll: {
      question: "Which cup is the 38 euro bag?",
      options: ["Cup A", "Cup B", "Cup C"],
      results: "after_close",
      closesInDays: 3,
      votes: {
        dev: [[2]],
        oliver: [[0]],
        maya: [[1]],
        sofia: [[1]],
        hana: [[1]],
        jonas: [[2]],
        nadia: [[1]],
      },
    },
    react: { like: 3, wow: 2 },
    replies: [
      {
        by: "dev",
        text: "Locked in. I refuse to say what I picked, in case I'm wrong.",
        translation: {
          locale: "pl",
          text: `Głos oddany. Nie powiem na co, na wypadek gdyby to była pomyłka.`,
        },
        react: { haha: 4 },
      },
    ],
  },
  // Public votes: names under every choice, and each voter agreed to it.
  {
    forum: "offtopic",
    by: "nadia",
    title: "Bring-and-share table at the meetup: who brings what?",
    tags: ["meetups"],
    daysAgo: 2.8,
    text: `Last time we had five bags of beans and no cake. Let's not do that again.

Pick everything you'll bring. Votes are public here, so we can see who has the cake covered.`,
    translation: {
      locale: "pl",
      title: "Wspólny stół na spotkaniu: kto co przynosi?",
      text: `Ostatnio było pięć paczek kawy i ani jednego ciasta. Nie powtarzajmy tego.

Zaznaczcie wszystko, co przyniesiecie. Głosy są tu publiczne, więc będzie widać, kto ma ciasto.`,
    },
    poll: {
      question: "What are you bringing?",
      options: [
        "Cake or cookies",
        "Something savory",
        "Beans to swap",
        "Milk and oat milk",
        "Cups",
      ],
      maxChoices: 5,
      publicVotes: true,
      allowVoteChange: true,
      votes: {
        sofia: [[0, 3]],
        maya: [[3, 4]],
        leo: [[1]],
        dev: [[2]],
        hana: [[0]],
        tomasz: [[2]],
      },
    },
    react: { love: 3, like: 2 },
    replies: [
      {
        by: "hana",
        text: "Matcha cookies, so there is something for the tea people too.",
        translation: {
          locale: "pl",
          text: `Ciasteczka z matchą, żeby i herbaciarze coś mieli.`,
        },
        react: { love: 4 },
      },
      {
        by: "leo",
        text: "Something savory = crisps. I stand by it.",
        translation: {
          locale: "pl",
          text: `Coś słonego = chipsy. Nie zmieniam zdania.`,
        },
        react: { haha: 5 },
      },
    ],
  },
  // Everyone sees the results, voter or not, and each in another order.
  {
    forum: "offtopic",
    by: "oliver",
    title: "Milk in filter coffee?",
    daysAgo: 1.9,
    text: `A simple question with only wrong answers.

The results are open from the start and there's no changing your vote, so own it.`,
    translation: {
      locale: "pl",
      title: "Mleko do kawy z przelewu?",
      text: `Proste pytanie, same złe odpowiedzi.

Wyniki widać od początku, a głosu nie da się zmienić, więc bez wymówek.`,
    },
    poll: {
      question: "Do you put milk in filter coffee?",
      options: ["Always", "Only in bad coffee", "Never", "Oat milk counts?"],
      results: "always",
      shuffle: true,
      votes: {
        tomasz: [[2]],
        leo: [[0]],
        maya: [[1]],
        priya: [[0]],
        jonas: [[2]],
        ines: [[3]],
        sofia: [[1]],
        dev: [[1]],
        nadia: [[3]],
      },
    },
    react: { haha: 5 },
    replies: [
      {
        by: "priya",
        text: "Always, and I sleep very well at night.",
        translation: {
          locale: "pl",
          text: `Zawsze, i śpię bardzo spokojnie.`,
        },
        react: { haha: 3, love: 2 },
      },
      {
        by: "tomasz",
        re: 0,
        text: "@priya I don't, now that I know.",
        translation: {
          locale: "pl",
          text: `@priya a ja już nie, odkąd to wiem.`,
        },
        react: { haha: 7 },
      },
    ],
  },
  // Not open yet: the choices are there, voting starts in two days.
  {
    forum: "espresso",
    by: "sofia",
    title: "Latte art throwdown: voting opens soon",
    tags: ["latte-art", "milk"],
    daysAgo: 1.1,
    text: `Four pours made it to the final. Voting opens in two days, so everyone has time to post their photo in this topic first.

Judge the pour, not the mug.`,
    translation: {
      locale: "pl",
      title: "Pojedynek latte art: wkrótce głosowanie",
      text: `W finale są cztery wzory. Głosowanie rusza za dwa dni, żeby każdy zdążył najpierw wrzucić tu swoje zdjęcie.

Oceniajcie wzór, nie kubek.`,
    },
    poll: {
      title: "Latte art throwdown",
      description: "One vote each. The winner picks the next theme.",
      question: "Which pour wins?",
      options: [
        "Maya's rosetta",
        "Sofia's swan",
        "Priya's first heart",
        "Leo's abstract blob",
      ],
      opensInDays: 2,
      closesInDays: 9,
      results: "after_close",
      shuffle: true,
      votes: {},
    },
    react: { love: 4 },
    replies: [
      {
        by: "leo",
        text: "It is not a blob, it is a *cloud*.",
        translation: {
          locale: "pl",
          text: `To nie plama, to *chmura*.`,
        },
        react: { haha: 6, love: 1 },
      },
    ],
  },
];
