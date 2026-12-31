import type {
  DemoEdit,
  DemoReactions,
  DemoReply,
} from "../forum/conversations";
/**
 * What the demo blog holds: the coffee community's own magazine. Long-form
 * articles by the team and regulars - guides, a gear test, an origin story,
 * a member interview - written to show off the editor (headings, tables,
 * lists, task lists, quotes, panels, code, photos, an uploaded clip and
 * YouTube embeds), some in Polish too, one scheduled and one still a
 * draft. Readers comment in English and Polish, reply to each other, react and
 * follow; every comment with text carries a saved translation. Posts use the
 * Markdown-like syntax of `lib/rich-text.ts`; `@handle` mentions a member
 * from `people.ts`.
 */
import type { DemoImageKey } from "../lib/images";

export interface DemoBlogCategory {
  /** One of the AdminCP palette presets, like the forum's. */
  color: string;
  key: string;
  name: string;
  namePl: string;
}

/** A reader's comment. `re` answers an earlier comment on the same article. */
export interface DemoComment extends DemoReply {
  /** Members who report the comment to the moderators. */
  reportedBy?: { by: string; description: string }[];
}

export interface DemoArticle {
  /** Handles from `people.ts`, in byline order. `staff` is the admin. */
  authors: string[];
  /** Keys of {@link DEMO_BLOG_CATEGORIES}. */
  categories: string[];
  comments: DemoComment[];
  cover?: { alt: string; altPl?: string; image: DemoImageKey };
  /**
   * When it went out, in days before now on a 42-day timeline (`--days`
   * scales it). For a scheduled article, days from now until it goes out.
   */
  daysAgo: number;
  /** The authors come back later; only `after` and `append` apply. */
  edits?: DemoEdit[];
  /** Members who follow without commenting. */
  followers?: string[];
  /** The Polish translation, published with the English one. */
  pl?: { text: string; title: string };
  react?: DemoReactions;
  /** Unset: published. `draft` is never published; `scheduled` is booked to go out later. */
  status?: "draft" | "scheduled";
  text: string;
  title: string;
}

export const DEMO_BLOG_CATEGORIES: DemoBlogCategory[] = [
  {
    key: "guides",
    name: "Guides",
    namePl: "Poradniki",
    color: "hsl(30, 90%, 38%)",
  },
  {
    key: "gear",
    name: "Gear reviews",
    namePl: "Recenzje sprzętu",
    color: "hsl(215, 81%, 52%)",
  },
  {
    key: "origins",
    name: "Origins",
    namePl: "Pochodzenie",
    color: "hsl(137, 66%, 33%)",
  },
  {
    key: "community",
    name: "Community",
    namePl: "Społeczność",
    color: "hsl(0, 67%, 55%)",
  },
];

export const DEMO_ARTICLES: DemoArticle[] = [
  {
    authors: ["staff", "nadia"],
    categories: ["community"],
    daysAgo: 40,
    cover: {
      image: "cafeInterior",
      alt: "A quiet café with wooden tables in the morning light",
      altPl: "Spokojna kawiarnia z drewnianymi stolikami w porannym świetle",
    },
    title: "Welcome to Brew Notes, the community blog",
    text: `The forum is where we talk. This blog is where we **slow down**: longer guides, honest gear tests, stories from farms and roasteries, and interviews with the people who make this place what it is.

Even the water matters. We track what dissolves in H~2~O as carefully as the beans we buy.

## What you will find here

- **Guides** that start from zero and end somewhere useful
- **Gear reviews** where we buy the thing, use it for a month, and say what we actually think
- **Origins**: where the beans come from, and who grows them
- **Community** stories, starting with the members who post the best photos

## Behind this site

https://github.com/aXenDeveloper/vitnode

## Who writes it

Mostly the regulars. @maya is working on an espresso guide, @tomasz has a trip report from a washing station, and @oliver has been quietly testing grinders on his kitchen table for weeks. If you want to write something, say hi in the forum. *Every* article goes through a friendly edit, so nobody needs to be a writer.

!info Comments are open on every article. Be kind, stay on topic, and remember that the person who wrote it is reading.

---

Grab a cup. We are glad you are here.`,
    pl: {
      title: "Witamy w Brew Notes, blogu naszej społeczności",
      text: `Na forum rozmawiamy. Na blogu **zwalniamy**: znajdziesz tu dłuższe poradniki, uczciwe testy sprzętu, historie z farm i palarni oraz wywiady z ludźmi, dzięki którym to miejsce jest takie, jakie jest.

## Co tu znajdziesz

- **Poradniki**, które zaczynają od zera i kończą się czymś przydatnym
- **Recenzje sprzętu**: kupujemy, używamy przez miesiąc i mówimy, co naprawdę myślimy
- **Pochodzenie**: skąd są ziarna i kto je uprawia
- Historie **społeczności**, na początek o autorach najlepszych zdjęć

## Kto to pisze

Głównie stali bywalcy. @maya pracuje nad poradnikiem o espresso, @tomasz ma relację ze stacji obróbki, a @oliver od tygodni po cichu testuje młynki na kuchennym stole. Chcesz coś napisać? Odezwij się na forum. *Każdy* artykuł przechodzi życzliwą redakcję, więc nie trzeba być pisarzem.

!info Pod każdym artykułem można komentować. Bądź miły, trzymaj się tematu i pamiętaj, że autor to czyta.

---

Zrób sobie kawę. Cieszymy się, że jesteś.`,
    },
    react: { like: 6, love: 3 },
    followers: ["hana"],
    comments: [
      {
        by: "maya",
        text: "So happy this exists. The espresso guide is half written, promise.",
        translation: {
          locale: "pl",
          text: `Tak się cieszę, że to powstało. Poradnik o espresso jest w połowie gotowy, obiecuję.`,
        },
        react: { like: 4, haha: 1 },
      },
      {
        by: "tomasz",
        text: "Long-form posts were the one thing the forum was missing. Count me in.",
        translation: {
          locale: "pl",
          text: `Dłuższych tekstów brakowało na forum najbardziej. Wchodzę w to.`,
        },
        react: { like: 3 },
      },
      {
        by: "ines",
        re: 0,
        text: "@maya please include the part where you explain what a ratio is, for people like me 😅",
        translation: {
          locale: "pl",
          text: `@maya dodaj proszę fragment o tym, czym jest proporcja, dla takich jak ja 😅`,
        },
        react: { like: 3, love: 1 },
      },
      {
        by: "maya",
        re: 2,
        text: "@ines it is literally the second section. You inspired it.",
        translation: {
          locale: "pl",
          text: `@ines to dosłownie druga sekcja. Ty mnie do niej zainspirowałaś.`,
        },
        react: { love: 3 },
      },
      {
        by: "jonas",
        text: "Will there be anything about cold brew, or is this an espresso-only club?",
        translation: {
          locale: "pl",
          text: `Będzie coś o cold brew, czy to klub tylko dla fanów espresso?`,
        },
        react: { haha: 2, like: 1 },
      },
      {
        by: "nadia",
        re: 4,
        text: "@jonas you just volunteered. Summer article is yours.",
        translation: {
          locale: "pl",
          text: `@jonas właśnie się zgłosiłeś. Letni artykuł jest twój.`,
        },
        react: { haha: 5 },
      },
      {
        by: "jonas",
        re: 5,
        text: "!gif(winkThumbsUp)",
        react: { haha: 4, like: 1 },
      },
    ],
  },
  {
    authors: ["maya", "dev"],
    categories: ["guides"],
    daysAgo: 34,
    cover: {
      image: "portafilter",
      alt: "A portafilter with freshly ground coffee next to whole beans",
      altPl: "Kolba ze świeżo zmieloną kawą obok całych ziaren",
    },
    title: "The complete guide to dialing in espresso",
    text: `Dialing in means adjusting your recipe until a coffee tastes the way it should. It sounds scary. It is mostly patience and a scale.

!success **Short version:** keep the dose fixed, change the grind, taste every shot, and write it down.

## What you need

- A grinder that can make small adjustments
- A scale that reads to 0.1 g (a cheap jewellery scale is fine)
- A timer, or your phone
- One bag of coffee you are willing to sacrifice

## Ratio, the one number that matters

The **ratio** is how much drink comes out for the coffee that goes in. 18 g of ground coffee giving 36 g of espresso is a 1:2 ratio. That is where almost everyone should start.

| Style | Dose | Yield | Ratio | Tastes |
|---|---|---|---|---|
| Ristretto | 18 g | 27 g | 1:1.5 | Thick, sweet, intense |
| Normale | 18 g | 36 g | 1:2 | Balanced, the default |
| Lungo | 18 g | 54 g | 1:3 | Lighter, more tea-like |

## The method, step by step

1. Weigh 18 g of coffee into the portafilter. Same dose every time.
2. Pull the shot and stop it at 36 g in the cup.
3. Look at the time. Somewhere between 25 and 35 seconds is a good sign, not a rule.
4. **Taste it.** Sour or thin? Grind finer. Bitter or harsh? Grind coarser.
5. Change *one* thing, then go back to step 1.

!warning Do not change the dose and the grind at the same time. You will never know which one fixed it.

### Puck prep, briefly

Distribute the grounds evenly, tamp level, and do not overthink it. Here is the whole routine in fifteen seconds:

!video[Grind, distribute, tamp and extract in fifteen seconds (Scott Schiller, CC BY 2.0)](espressoRoutine)

### Keep a log

@dev convinced me to log every shot. It feels nerdy for about two days, then it becomes the most useful thing on the counter:

\`\`\`
2026-10-24  Ethiopia Guji, roasted 10-18
dose 18.0 g  ->  yield 36.2 g  in 24 s   sour, thin        -> finer
dose 18.0 g  ->  yield 36.0 g  in 29 s   sweet, juicy      -> keep
dose 18.0 g  ->  yield 35.8 g  in 34 s   a bit dry finish  -> coarser
\`\`\`

## Your first-week checklist

[x] Buy a scale
[x] Pick one coffee and stick with it
[ ] Pull five shots at the same dose
[ ] Taste side by side with a friend
[ ] Write down the recipe on the bag

> [by:My first café manager] Taste is the only measurement that matters. Everything else just helps you get there faster.
>
> My first café manager, every single morning

![Three shots of the same coffee, one grind setting apart](espressoFlight)

If you prefer to watch, this is the clearest explanation of why the ratio matters that we know of:

!youtube(F4wrUP4c5P4)

Questions? Ask in the comments, that is what they are for.`,
    pl: {
      title: "Kompletny poradnik ustawiania espresso",
      text: `Ustawianie espresso to poprawianie przepisu, aż kawa smakuje tak, jak powinna. Brzmi groźnie. W praktyce to głównie cierpliwość i waga.

!success **W skrócie:** nie zmieniaj ilości kawy, zmieniaj mielenie, próbuj każdego espresso i wszystko zapisuj.

## Czego potrzebujesz

- Młynka, który pozwala na drobne zmiany
- Wagi z dokładnością do 0,1 g (tania jubilerska wystarczy)
- Stopera albo telefonu
- Jednej paczki kawy, którą możesz poświęcić

## Proporcja, jedyna liczba, która się liczy

**Proporcja** mówi, ile naparu powstaje z użytej kawy. 36 g espresso z 18 g zmielonej kawy to proporcja 1:2. Właśnie od niej warto zacząć prawie zawsze.

| Styl | Kawa | Napar | Proporcja | Smak |
|---|---|---|---|---|
| Ristretto | 18 g | 27 g | 1:1,5 | Gęste, słodkie, intensywne |
| Normale | 18 g | 36 g | 1:2 | Zrównoważone, standard |
| Lungo | 18 g | 54 g | 1:3 | Lżejsze, bliżej herbaty |

## Metoda krok po kroku

1. Odważ 18 g kawy do kolby. Za każdym razem tyle samo.
2. Zaparz espresso i zatrzymaj je przy 36 g w filiżance.
3. Spójrz na czas. Coś między 25 a 35 sekund to dobry znak, a nie zasada.
4. **Spróbuj.** Kwaśne albo cienkie? Miel drobniej. Gorzkie albo ostre? Miel grubiej.
5. Zmień *jedną* rzecz i wróć do kroku 1.

!warning Nie zmieniaj naraz ilości kawy i mielenia. Nigdy się nie dowiesz, co pomogło.

### Przygotowanie kawy w sitku, krótko

Rozprowadź kawę równo, ubij ją poziomo i nie kombinuj za dużo. Oto całość w piętnaście sekund:

!video[Mielenie, rozprowadzanie, ubijanie i parzenie w piętnaście sekund (Scott Schiller, CC BY 2.0)](espressoRoutine)

### Prowadź notatki

@dev przekonał mnie, żeby zapisywać każde espresso. Przez jakieś dwa dni czujesz się dziwnie, a potem to najbardziej przydatna rzecz na blacie:

\`\`\`
2026-10-24  Ethiopia Guji, roasted 10-18
dose 18.0 g  ->  yield 36.2 g  in 24 s   sour, thin        -> finer
dose 18.0 g  ->  yield 36.0 g  in 29 s   sweet, juicy      -> keep
dose 18.0 g  ->  yield 35.8 g  in 34 s   a bit dry finish  -> coarser
\`\`\`

## Lista na pierwszy tydzień

[x] Kup wagę
[x] Wybierz jedną kawę i się jej trzymaj
[ ] Zrób pięć espresso z tej samej ilości kawy
[ ] Porównaj je obok siebie z kimś znajomym
[ ] Zapisz przepis na paczce

> [by:Szefowa mojej pierwszej kawiarni] Smak to jedyny pomiar, który się liczy. Cała reszta tylko pomaga szybciej do niego dojść.
>
> Szefowa mojej pierwszej kawiarni, każdego ranka

![Trzy espresso z tej samej kawy, każde o jeden stopień mielenia dalej](espressoFlight)

Jeśli wolisz oglądać, to najjaśniejsze znane nam wyjaśnienie, dlaczego proporcja ma znaczenie:

!youtube(F4wrUP4c5P4)

Masz pytania? Zadaj je w komentarzach, po to są.

!info **Aktualizacja:** kilka osób pytało o sitka ciśnieniowe. Ukrywają zmiany mielenia, więc ten poradnik zakłada zwykłe sitko. Jeśli do ekspresu było dołączone sitko z podwójnym dnem, zacznij od niego i zmień je, gdy będziesz mieć okazję.`,
    },
    react: { like: 7, love: 3, thanks: 4 },
    followers: ["leo", "hana", "sofia"],
    edits: [
      {
        after: 30,
        append:
          "!info **Update:** a few of you asked about pressurised baskets. They hide grind changes, so this guide assumes a regular one. If your machine came with a double-walled basket, start there and switch when you can.",
      },
    ],
    comments: [
      {
        by: "priya",
        text: 'The table alone was worth it. I had no idea my "espresso" was basically a lungo.',
        translation: {
          locale: "pl",
          text: `Już dla samej tabeli było warto. Nie miałam pojęcia, że moje „espresso” to w zasadzie lungo.`,
        },
        react: { haha: 3, like: 4 },
      },
      {
        by: "maya",
        re: 0,
        text: "@priya very common! Try stopping at 36 g for a week and see what you think.",
        translation: {
          locale: "pl",
          text: `@priya bardzo częste! Przez tydzień kończ na 36 g i zobacz, co powiesz.`,
        },
        react: { like: 3 },
      },
      {
        by: "priya",
        re: 1,
        text: "@maya day three: sweeter, and I can actually taste fruit. Witchcraft.",
        translation: {
          locale: "pl",
          text: `@maya dzień trzeci: słodsze i naprawdę czuję owoce. Czary.`,
        },
        react: { love: 4, like: 2 },
        wait: 50,
      },
      {
        by: "oliver",
        text: "Good guide. One quibble: 25-35 seconds is doing a lot of work there. Light roasts often want much longer.",
        translation: {
          locale: "pl",
          text: `Dobry poradnik. Jedno zastrzeżenie: te 25-35 sekund to spore uproszczenie. Jasno palone często chcą znacznie dłużej.

Edycja: uczciwie mówiąc, jest tam „nie zasada”. Za szybko czytam.`,
        },
        react: { like: 4, thanks: 1 },
        edits: [
          {
            append:
              'Edit: to be fair, you do say "not a rule". I read too fast.',
            after: 2,
          },
        ],
      },
      {
        by: "dev",
        re: 3,
        text: "@oliver agreed, which is why the log matters more than the clock. My light roasts sit around 40 s and taste great.",
        translation: {
          locale: "pl",
          text: `@oliver zgoda, dlatego notatki są ważniejsze niż stoper. Moje jasno palone mają około 40 s i smakują świetnie.`,
        },
        react: { like: 3 },
      },
      {
        by: "leo",
        text: "Is a €15 kitchen scale good enough or do I need a coffee scale with a timer?",
        translation: {
          locale: "pl",
          text: `Czy waga kuchenna za 15 € wystarczy, czy potrzebuję wagi do kawy ze stoperem?`,
        },
        react: { like: 2 },
      },
      {
        by: "dev",
        re: 5,
        text: "@leo the €15 one is fine. Use your phone as the timer. Spend the money on beans.",
        translation: {
          locale: "pl",
          text: `@leo ta za 15 € wystarczy. Za stoper niech robi telefon. Pieniądze wydaj na ziarna.`,
        },
        react: { like: 4, thanks: 2 },
      },
      {
        by: "leo",
        re: 6,
        text: "@dev best advice on this site.",
        translation: {
          locale: "pl",
          text: `@dev najlepsza rada na tej stronie.`,
        },
        react: { haha: 2 },
      },
    ],
  },
  {
    authors: ["oliver"],
    categories: ["gear"],
    daysAgo: 27,
    cover: {
      image: "grinderDesk",
      alt: "A hand grinder on a desk next to a cup of coffee",
      altPl: "Młynek ręczny na biurku obok filiżanki kawy",
    },
    title: "Five hand grinders under €150, tested for a month",
    text: `I bought five hand grinders with my own money, used each one every morning for a week, and then had six members over to try them blind. Nobody paid for this review, and nobody will.

## How I tested

- Same coffee for every grinder: a washed Colombian, medium roast
- Filter and espresso grind for each, timed with a stopwatch
- Grind consistency checked with a cheap sieve set, not a laser
- Blind tasting with six members, at my kitchen table

## The results

| Grinder | Price | Filter (20 g) | Espresso (18 g) | Verdict |
|---|---|---|---|---|
| Grinder A | €139 | 38 s | 61 s | Best overall |
| Grinder B | ~~€119~~ €99 | 45 s | 75 s | Best value |
| Grinder C | €145 | 41 s | 58 s | Espresso pick |
| Grinder D | €89 | 52 s | n/a | Filter only |
| Grinder E | €65 | 70 s | 110 s | Skip it |

!info Brand names are left out on purpose. The point is what to look for, not which logo to buy. Ask me in the comments if you want the full list.

## What actually mattered

### Burr stability

The grinders with a bearing at **both ends** of the shaft were noticeably more consistent. You can feel it: wobble the handle, and if the burr moves, so will your grind.

### Click size

For filter, nearly anything works. For espresso, you want ++small steps++. Grinder D simply could not go fine enough without skipping, which is why it gets "filter only".

### Speed

Thirty seconds sounds trivial until it is 6 a.m. and you are grinding 18 g of a light roast. Grinder E took almost two minutes and my forearm still remembers.

---

## The blind tasting

> I picked Grinder B as my favourite cup, and I still do not believe it is €40 cheaper than A.
>
> @sofia, at the tasting

Four of six tasters preferred A or C for espresso. For filter, B and A were a coin toss.

## Verdict

!success Buy **Grinder B** if you mostly brew filter. Buy **Grinder A** if you want one grinder for everything and can stretch the budget.

![The test setup on my kitchen table](tastingBoard)`,
    pl: {
      title: "Pięć młynków ręcznych do 150 €, miesiąc testów",
      text: `Kupiłem pięć młynków ręcznych za własne pieniądze, każdego używałem co rano przez tydzień, a potem zaprosiłem sześć osób z forum, żeby spróbowały kawy z nich w ciemno. Nikt nie zapłacił za tę recenzję i nikt nie zapłaci.

## Jak testowałem

- Ta sama kawa w każdym młynku: myta Kolumbia, średnio palona
- W każdym mielenie do przelewu i do espresso, ze stoperem
- Równość mielenia sprawdzona tanim zestawem sit, a nie laserem
- Degustacja w ciemno z sześcioma osobami, przy moim kuchennym stole

## Wyniki

| Młynek | Cena | Przelew (20 g) | Espresso (18 g) | Werdykt |
|---|---|---|---|---|
| Młynek A | 139 € | 38 s | 61 s | Najlepszy ogólnie |
| Młynek B | ~~119 €~~ 99 € | 45 s | 75 s | Najlepszy za tę cenę |
| Młynek C | 145 € | 41 s | 58 s | Wybór do espresso |
| Młynek D | 89 € | 52 s | brak | Tylko przelew |
| Młynek E | 65 € | 70 s | 110 s | Odpuść |

!info Marki pominąłem celowo. Chodzi o to, na co patrzeć, a nie które logo kupić. Jeśli chcesz pełną listę, zapytaj w komentarzach.

## Co naprawdę miało znaczenie

### Stabilność żaren

Młynki z łożyskiem na **obu końcach** osi mieliły wyraźnie równiej. Da się to wyczuć: porusz korbą i jeśli żarno się rusza, mielenie też będzie nierówne.

### Wielkość kliknięcia

Do przelewu wystarczy prawie wszystko. Do espresso potrzebujesz ++małych kroków++. Młynek D po prostu nie umiał zmielić wystarczająco drobno bez przeskakiwania, dlatego dostał „tylko przelew”.

### Szybkość

Trzydzieści sekund brzmi jak nic, dopóki nie jest 6 rano, a ty mielisz 18 g jasno palonej kawy. Młynkowi E zajęło to prawie dwie minuty i moje przedramię wciąż to pamięta.

---

## Degustacja w ciemno

> Za najlepszą uznałam kawę z młynka B i nadal nie wierzę, że jest o tyle tańszy od A.
>
> @sofia, na degustacji

Do espresso cztery z sześciu osób wolały A lub C. Do przelewu między B a A można było rzucać monetą.

## Werdykt

!success Kup **młynek B**, jeśli parzysz głównie przelewy. Kup **młynek A**, jeśli chcesz jeden do wszystkiego i możesz trochę dopłacić.

![Stanowisko testowe na moim kuchennym stole](tastingBoard)

!warning **Aktualizacja, kilka dni później:** młynek B znów jest w promocji, teraz za 89 €. Jeśli się wahasz, to rozstrzyga sprawę.`,
    },
    react: { like: 6, thanks: 4, wow: 1 },
    followers: ["leo", "priya", "ines"],
    edits: [
      {
        after: 96,
        append:
          "!warning **Update, a few days later:** Grinder B is on sale again, now €89. If you were on the fence, that settles it.",
      },
    ],
    comments: [
      {
        by: "dev",
        text: "Love that you did the blind tasting. Did you check retention? Grinder C kept about half a gram for me.",
        translation: {
          locale: "pl",
          text: `Świetnie, że był test w ciemno. Sprawdzałeś retencję? U mnie w młynku C zostawało jakieś pół grama.`,
        },
        react: { like: 3 },
      },
      {
        by: "oliver",
        re: 0,
        text: "@dev I did, all under 0.3 g except C. Should have put it in the table, good catch.",
        translation: {
          locale: "pl",
          text: `@dev sprawdzałem, wszystkie poniżej 0,3 g oprócz C. Powinno to być w tabeli, słuszna uwaga.`,
        },
        react: { like: 2, thanks: 1 },
      },
      {
        by: "tomasz",
        text: "Hiding the brand names is either very principled or very annoying, and I can't decide which.",
        translation: {
          locale: "pl",
          text: `Ukrycie marek jest albo bardzo pryncypialne, albo bardzo irytujące i nie umiem zdecydować, które.`,
        },
        react: { haha: 6, like: 1 },
      },
      {
        by: "oliver",
        re: 2,
        text: "@tomasz yes.",
        translation: { locale: "pl", text: `@tomasz tak.` },
        react: { haha: 7 },
      },
      {
        by: "deals",
        text: "Best grinders 70% OFF today only!!! Free shipping worldwide, visit our shop now, limited stock!!!",
        translation: {
          locale: "pl",
          text: `Najlepsze młynki 70% TANIEJ tylko dziś!!! Darmowa wysyłka na cały świat, odwiedź nasz sklep, ograniczona ilość!!!`,
        },
        reportedBy: [
          {
            by: "nadia",
            description: "Spam link in the comments of a review.",
          },
          { by: "jonas", description: "Advertising, not a comment." },
        ],
        warning: { reason: "spam" },
      },
      {
        by: "jonas",
        re: 4,
        text: "Reported. Nice try.",
        translation: { locale: "pl", text: `Zgłoszone. Niezła próba.` },
        react: { like: 5, haha: 2 },
      },
      {
        by: "leo",
        text: "Grinder B at €89 is going on my wish list. Thank you for saving me from E, it was the one I was about to buy.",
        translation: {
          locale: "pl",
          text: `Młynek B za 89 € trafia na moją listę życzeń. Dzięki za uratowanie mnie przed E, właśnie jego miałem kupić.`,
        },
        react: { love: 2, like: 3 },
        wait: 110,
      },
    ],
  },
  {
    authors: ["tomasz"],
    categories: ["origins"],
    daysAgo: 20,
    cover: {
      image: "beansBowl",
      alt: "A bowl of green and roasted coffee beans",
      altPl: "Miska zielonych i palonych ziaren kawy",
    },
    title: "From farm to cup: a morning at a washing station",
    text: `In September I spent a few days with a small cooperative that washes coffee for about three hundred farmers. Here is what a single morning looks like, from cherry to parchment.

## 5:30, the cherries arrive

Farmers bring the day's pick on foot, by motorbike, or on the back of a pickup. Every bag is weighed, and every farmer is paid by weight **and** by quality.

- Only ripe, red cherries are accepted at the top price
- Underripe or damaged cherries are sorted out by hand
- Each delivery is logged with the farmer's name and plot

## 8:00, pulping and fermentation

The cherries go through a pulper that strips the skin and most of the fruit. What is left, beans covered in a sticky layer called *mucilage*, sits in water tanks for 24 to 48 hours.

> We taste the water. When it changes, the coffee is ready. No timer can tell you that.
>
> The station's head of processing

## 11:00, washing and drying

After fermentation, the beans are washed in long channels and spread out on raised beds to dry for two to three weeks. They are turned by hand every hour.

![Roasted beans from the same cooperative, back home](roastedBeans)

## What it means for your cup

| Step | What it changes |
|---|---|
| Picking only ripe cherries | Sweetness |
| Fermentation time | Acidity and clarity |
| Slow drying | How long the coffee stays fresh |

Next time a bag says "washed", picture the channels, the tanks and the people turning the beds every hour. That is where the clean, bright cup comes from.`,
    pl: {
      title: "Od farmy do filiżanki: poranek w stacji obróbki",
      text: `We wrześniu spędziłem kilka dni w małej spółdzielni, która myje kawę dla około trzystu rolników. Tak wygląda jeden poranek, od owocu do pergaminu.

## 5:30, przyjeżdżają owoce

Rolnicy przynoszą zbiory pieszo, motocyklem albo na pace pickupa. Każdy worek jest ważony, a każdy rolnik dostaje zapłatę za wagę **i** za jakość.

- Najwyższą cenę dostają tylko dojrzałe, czerwone owoce
- Niedojrzałe i uszkodzone owoce są odrzucane ręcznie
- Każda dostawa jest zapisywana z nazwiskiem rolnika i działką

## 8:00, pulpowanie i fermentacja

Owoce trafiają do maszyny, która zdziera skórkę i większość miąższu. To, co zostaje, czyli ziarna pokryte lepką warstwą zwaną *mucylagiem*, leży w zbiornikach z wodą od 24 do 48 godzin.

> Smakujemy wodę. Kiedy się zmienia, kawa jest gotowa. Żaden zegar tego nie powie.
>
> Kierownik obróbki w stacji

## 11:00, mycie i suszenie

Po fermentacji ziarna są myte w długich kanałach i rozkładane na podwyższonych łóżkach, gdzie schną od dwóch do trzech tygodni. Co godzinę ktoś je ręcznie przewraca.

![Palone ziarna z tej samej spółdzielni, już w domu](roastedBeans)

## Co to znaczy dla twojej filiżanki

| Etap | Na co wpływa |
|---|---|
| Zbieranie tylko dojrzałych owoców | Słodycz |
| Czas fermentacji | Kwasowość i czystość |
| Powolne suszenie | Jak długo kawa zostaje świeża |

Następnym razem, gdy na torebce zobaczysz „washed”, pomyśl o kanałach, zbiornikach i ludziach, którzy co godzinę przewracają ziarna. Stamtąd bierze się czysty, żywy smak.`,
    },
    react: { like: 5, love: 4, wow: 2 },
    followers: ["maya", "hana"],
    comments: [
      {
        by: "ines",
        text: "I had no idea someone turns the beans by hand every hour. I will never complain about the price of a bag again.",
        translation: {
          locale: "pl",
          text: `Nie miałam pojęcia, że ktoś co godzinę ręcznie przewraca ziarna. Już nigdy nie będę narzekać na cenę paczki.`,
        },
        react: { like: 5, love: 1 },
      },
      {
        by: "hana",
        text: '"We taste the water" is such a great line. Did you get to try it?',
        translation: {
          locale: "pl",
          text: `„Smakujemy wodę” to świetne zdanie. Udało ci się jej spróbować?`,
        },
        react: { like: 3 },
      },
      {
        by: "tomasz",
        re: 1,
        text: "@hana I did. Day one tastes like sweet fruit water, day two is sharp and vinegary. They stop right before that.",
        translation: {
          locale: "pl",
          text: `@hana tak. Pierwszego dnia smakuje jak słodka woda z owocami, drugiego jest ostra i octowa. Kończą tuż przed tym momentem.`,
        },
        react: { wow: 3, like: 2 },
      },
      {
        by: "dev",
        text: "As a roaster: the drying step is underrated. Badly dried coffee goes flat in a couple of months no matter how well you roast it.",
        translation: {
          locale: "pl",
          text: `Z perspektywy domowej palarni: suszenie jest niedoceniane. Źle wysuszona kawa po paru miesiącach robi się płaska, choćby nie wiem jak dobrze ją upalić.`,
        },
        react: { like: 4, thanks: 1 },
      },
      {
        by: "staff",
        text: "Świetna relacja, czyta się jak reportaż. Ile kosztuje taki worek ziaren na miejscu, zanim trafi do palarni?",
        translation: {
          locale: "en",
          text: `Great report, it reads like a magazine story. What does a sack of beans cost there, before it gets to a roastery?`,
        },
        react: { like: 2 },
      },
      {
        by: "tomasz",
        re: 4,
        text: "Zależy od jakości i sezonu, więc nie chcę zgadywać. Dopytam spółdzielnię i dopiszę to w drugiej części, bo to temat na osobny artykuł.",
        translation: {
          locale: "en",
          text: `It depends on the quality and the season, so I do not want to guess. I will ask the cooperative and cover it in part two, it deserves its own article.`,
        },
        react: { like: 3, thanks: 1 },
      },
    ],
  },
  {
    authors: ["tomasz", "maya"],
    categories: ["guides"],
    daysAgo: 12,
    cover: {
      image: "pourOverKettle",
      alt: "Pouring water from a gooseneck kettle into a pour-over brewer",
      altPl: "Woda lana z czajnika z wąską wylewką do zaparzacza przelewowego",
    },
    title: "Pour-over 101: the 4:6 method, explained",
    text: `The 4:6 method splits your water into five equal pours. The **first 40%** decides sweetness and acidity, the **last 60%** decides strength. Once it clicks, you can steer a cup on purpose instead of by luck.

## The recipe

- 20 g of coffee, ground medium-coarse
- 300 g of water just off the boil (around 93 °C)
- Five pours of 60 g, every 45 seconds

## The pour schedule

| Time | Pour | Total | What it controls |
|---|---|---|---|
| 0:00 | 60 g | 60 g | Sweetness and acidity |
| 0:45 | 60 g | 120 g | Sweetness and acidity |
| 1:30 | 60 g | 180 g | Strength |
| 2:15 | 60 g | 240 g | Strength |
| 3:00 | 60 g | 300 g | Strength |

!info Want it sweeter? Make the first pour smaller and the second bigger. Brighter? The other way around. Stronger? Split the last 60% into more, smaller pours.

## Step by step

1. Rinse the filter with hot water and throw that water away.
2. Add the coffee, shake it flat, and zero the scale.
3. Pour 60 g in slow circles and start the timer.
4. Repeat every 45 seconds until you reach 300 g.
5. Let it drain. Aim to finish around 3:30.

Here is the timer we keep on the fridge, for those who like it written down:

\`\`\`
0:00  pour  60 g   ->  60
0:45  pour  60 g   -> 120
1:30  pour  60 g   -> 180
2:15  pour  60 g   -> 240
3:00  pour  60 g   -> 300
3:30  done, swirl, serve
\`\`\`

Brewing for more than one? Here is the same recipe as a small function. Change the dose and it works out the rest:

\`\`\`ts four-six.ts
interface Pour {
  at: number; // seconds
  total: number; // grams
}

export const fourSix = (dose: number, ratio = 15): Pour[] => {
  const pour = (dose * ratio) / 5;

  return [1, 2, 3, 4, 5].map((step) => ({
    at: (step - 1) * 45,
    total: Math.round(pour * step),
  }));
};

fourSix(20); // 60, 120, 180, 240, 300 g
\`\`\`

## Troubleshooting

- **Drains too slowly** (past 4:00): grind coarser
- **Drains too fast** (before 3:15): grind finer
- **Tastes hollow**: your first two pours were probably too fast

![My morning pour-over setup](pourOverStation)

## Watch it first

We learned the bloom and the swirl from this video:

!youtube(AI4ynXzkSQo)

## Practice plan

[ ] Brew the default recipe three days in a row
[ ] Make the first pour 50 g and the second 70 g
[ ] Split the last 60% into two pours instead of three
[ ] Tell us in the comments which one you liked best`,
    pl: {
      title: "Przelew od podstaw: metoda 4:6 krok po kroku",
      text: `Metoda 4:6 dzieli wodę na pięć równych porcji. **Pierwsze 40%** decyduje o słodyczy i kwasowości, **ostatnie 60%** o mocy. Gdy to załapiesz, smakiem kawy pokierujesz świadomie, a nie na szczęście.

## Przepis

- 20 g kawy, mielonej średnio grubo
- 300 g wody tuż po zagotowaniu (około 93 °C)
- Pięć porcji po 60 g, co 45 sekund

## Kiedy i ile lać

| Czas | Porcja | Razem | Na co wpływa |
|---|---|---|---|
| 0:00 | 60 g | 60 g | Słodycz i kwasowość |
| 0:45 | 60 g | 120 g | Słodycz i kwasowość |
| 1:30 | 60 g | 180 g | Moc |
| 2:15 | 60 g | 240 g | Moc |
| 3:00 | 60 g | 300 g | Moc |

!info Ma być słodsza? Zmniejsz pierwszą porcję, a zwiększ drugą. Bardziej kwaskowa? Odwrotnie. Mocniejsza? Podziel ostatnie 60% na więcej mniejszych porcji.

## Krok po kroku

1. Przelej filtr gorącą wodą i wylej ją.
2. Wsyp kawę, wyrównaj ją potrząśnięciem i wyzeruj wagę.
3. Wlej 60 g powolnymi kółkami i włącz stoper.
4. Powtarzaj co 45 sekund, aż dojdziesz do 300 g.
5. Poczekaj, aż woda spłynie. Celuj w około 3:30.

Oto ściągawka, która wisi u nas na lodówce:

\`\`\`
0:00  wlej  60 g   ->  60
0:45  wlej  60 g   -> 120
1:30  wlej  60 g   -> 180
2:15  wlej  60 g   -> 240
3:00  wlej  60 g   -> 300
3:30  gotowe, zamieszaj, podaj
\`\`\`

## Gdy coś nie wychodzi

- **Spływa za wolno** (ponad 4:00): zmiel grubiej
- **Spływa za szybko** (przed 3:15): zmiel drobniej
- **Smakuje pusto**: pierwsze dwie porcje pewnie poszły za szybko

![Mój poranny zestaw do przelewu](pourOverStation)

## Najpierw obejrzyj

Preinfuzji i mieszania nauczyliśmy się z tego filmu (po angielsku):

!youtube(AI4ynXzkSQo)

## Plan ćwiczeń

[ ] Parz według podstawowego przepisu trzy dni z rzędu
[ ] Zrób pierwszą porcję 50 g, a drugą 70 g
[ ] Podziel ostatnie 60% na dwie porcje zamiast trzech
[ ] Napisz w komentarzu, która wersja smakowała ci najbardziej`,
    },
    react: { like: 6, thanks: 3, love: 2 },
    followers: ["priya", "ines", "jonas"],
    comments: [
      {
        by: "hana",
        text: "The part about the first 40% finally made pour-over make sense to me. Tried 50/70 this morning: noticeably sweeter.",
        translation: {
          locale: "pl",
          text: `Dzięki fragmentowi o pierwszych 40% przelew w końcu nabrał dla mnie sensu. Dziś rano spróbowałam 50/70: wyraźnie słodszy.`,
        },
        react: { like: 4, love: 1 },
      },
      {
        by: "jonas",
        text: "Any reason this would not work iced? Half the water as ice in the server, same pours?",
        translation: {
          locale: "pl",
          text: `Czy jest powód, żeby to nie zadziałało na lodzie? Połowa wody jako lód w dzbanku, te same dolewki?`,
        },
        react: { like: 2 },
      },
      {
        by: "tomasz",
        re: 1,
        text: "@jonas works great. Use 180 g hot water in three pours over 120 g of ice. Save it for your summer article 😉",
        translation: {
          locale: "pl",
          text: `@jonas działa świetnie. Wlej 180 g gorącej wody w trzech dolewkach na 120 g lodu. Zachowaj to na swój letni artykuł 😉`,
        },
        react: { haha: 3, like: 3 },
      },
      {
        by: "ines",
        text: "My V60 keeps stalling at around 4:30 even when I grind coarser. Is it my paper filters?",
        translation: {
          locale: "pl",
          text: `Moje V60 zatyka się przy jakichś 4:30, nawet gdy mielę grubiej. Czy to wina filtrów?`,
        },
        react: { like: 1 },
      },
      {
        by: "maya",
        re: 3,
        text: "@ines probably fines. Try a different paper, or give the dripper a gentle tap after the last pour instead of a swirl.",
        translation: {
          locale: "pl",
          text: `@ines pewnie pył. Spróbuj innego papieru albo po ostatniej dolewce lekko stuknij dripperem, zamiast nim kręcić.`,
        },
        react: { like: 3, thanks: 1 },
      },
      {
        by: "ines",
        re: 4,
        text: "@maya switched papers, 3:40. You are a wizard.",
        translation: {
          locale: "pl",
          text: `@maya zmieniłam filtry, 3:40. Jesteś czarodziejką.`,
        },
        react: { love: 4 },
        wait: 30,
      },
    ],
  },
  {
    authors: ["nadia", "sofia"],
    categories: ["community"],
    daysAgo: 5,
    cover: {
      image: "latteArtPour",
      alt: "Pouring a heart into a flat white",
      altPl: "Nalewanie serca na flat white",
    },
    title: "Meet the members: Sofia's latte art",
    text: `Every few weeks we sit down with a member whose posts we cannot stop looking at. First up: @sofia, whose latte art thread has more photos than the rest of the forum combined.

## How did it start?

*Two months ago I could not pour a heart. I bought a jug, a litre of milk a day, and promised myself I would post every attempt, good or bad.*

## What changed the most?

**Milk texture**, by far. The pattern is the last ten percent. If the milk is right, the heart nearly pours itself.

### Sofia's three rules

1. Stretch early, for two or three seconds, then just spin
2. Stop at 60 °C, when the jug is too hot to hold comfortably
3. Pour from high to mix, then drop low and fast to draw

![A rosetta in a cappuccino cup](latteRosetta)

## Favourite pour so far?

> The tulip from last week. Seven layers, and I was so nervous I forgot to breathe.

![The seven-layer tulip](latteTulip)

## Advice for beginners?

!success Practise with water and a drop of dish soap. It behaves almost like milk, costs nothing, and you can pour fifty times in an evening.

Thank you, Sofia! Have someone in mind for the next interview? Tell us in the comments.`,
    pl: {
      title: "Poznajcie naszą społeczność: latte art Sofii",
      text: `Co kilka tygodni rozmawiamy z kimś, od czyich postów nie możemy oderwać wzroku. Na początek @sofia, której temat o latte art ma więcej zdjęć niż cała reszta forum razem wzięta.

## Jak to się zaczęło?

*Dwa miesiące temu nie umiałam nalać serca. Kupiłam dzbanek i litr mleka dziennie i obiecałam sobie wrzucać każdą próbę, dobrą i złą.*

## Co zmieniło się najbardziej?

Zdecydowanie **konsystencja mleka**. Wzór to ostatnie dziesięć procent. Jeśli mleko jest dobre, serce prawie nalewa się samo.

### Trzy zasady Sofii

1. Napowietrzaj na początku, dwie-trzy sekundy, a potem tylko kręć
2. Skończ przy 60 °C, gdy dzbanek robi się za gorący, żeby wygodnie go trzymać
3. Lej z wysoka, żeby wymieszać, a potem nisko i szybko, żeby rysować

![Rozeta w filiżance cappuccino](latteRosetta)

## Ulubiony wzór do tej pory?

> Tulipan z zeszłego tygodnia. Siedem warstw, a z nerwów zapomniałam oddychać.

![Tulipan z siedmiu warstw](latteTulip)

## Rada dla początkujących?

!success Ćwicz na wodzie z kroplą płynu do naczyń. Zachowuje się prawie jak mleko, nic nie kosztuje i w jeden wieczór nalejesz pięćdziesiąt razy.

Dziękujemy, Sofia! Z kim zrobić następny wywiad? Napiszcie w komentarzach.`,
    },
    react: { love: 6, like: 2, wow: 2 },
    followers: ["priya"],
    comments: [
      {
        by: "maya",
        text: "The soap trick is the best thing I ever learned from a barista and I'm so glad it's in writing now.",
        translation: {
          locale: "pl",
          text: `Trik z płynem to najlepsze, czego nauczyłam się od baristy, i bardzo się cieszę, że w końcu ktoś go spisał.`,
        },
        react: { like: 4 },
      },
      {
        by: "leo",
        text: "Seven layers?! I'm at zero layers and one blob.",
        translation: {
          locale: "pl",
          text: `Siedem warstw?! Ja mam zero warstw i jedną plamę.`,
        },
        react: { haha: 6 },
      },
      {
        by: "sofia",
        re: 1,
        text: "@leo the blob is step one, I had a blob for two weeks. Post it in the thread!",
        translation: {
          locale: "pl",
          text: `@leo plama to krok pierwszy, ja miałam ją przez dwa tygodnie. Wrzuć ją do tematu!`,
        },
        react: { love: 5, like: 2 },
      },
      {
        by: "priya",
        text: "Nominating @dev for the next one, mostly to see the roaster he built in his garage.",
        translation: {
          locale: "pl",
          text: `Na następny wywiad zgłaszam @dev, głównie żeby zobaczyć piec, który zbudował w garażu.`,
        },
        react: { like: 5, haha: 2 },
      },
      {
        by: "dev",
        re: 3,
        text: "@priya it is held together with hope and one very hot screw.",
        translation: {
          locale: "pl",
          text: `@priya trzyma się na nadziei i jednej bardzo gorącej śrubie.`,
        },
        react: { haha: 6 },
      },
    ],
  },
  {
    authors: ["jonas"],
    categories: ["guides", "community"],
    daysAgo: 1.5,
    cover: {
      image: "icedBlack",
      alt: "A glass of iced black coffee",
      altPl: "Szklanka czarnej kawy z lodem",
    },
    title: "Cold brew season is coming: a recipe and a challenge",
    text: `Somebody (@nadia) volunteered me to write about cold brew, so here it is: the recipe I finally settled on, and a small challenge for the rest of you.

## The recipe

- 200 g of coffee, ground **coarse**, like breadcrumbs
- 1 litre of cold, filtered water
- 18 hours in the fridge, then filter twice

That makes a concentrate. Dilute it 1:1 with water or milk over ice.

!warning Do not go past 20 hours. It does not get stronger, it just gets woody.

## The challenge

Brew one batch with a coffee you would normally drink hot, and one with something fruity, like a natural Ethiopian. Post both in the forum with a photo. Best pair gets featured in the next article.

![First glass of the batch, with milk](icedLatte)`,
    pl: {
      title: "Nadchodzi sezon na cold brew: przepis i wyzwanie",
      text: `Ktoś (@nadia) zgłosił mnie do napisania o cold brew, więc proszę: przepis, na którym w końcu stanęło, i małe wyzwanie dla was.

## Przepis

- 200 g kawy, mielonej **grubo**, jak bułka tarta
- 1 litr zimnej, przefiltrowanej wody
- 18 godzin w lodówce, potem dwukrotne filtrowanie

Tak powstaje koncentrat. Rozcieńcz go 1:1 wodą lub mlekiem i podaj z lodem.

!warning Nie przekraczaj 20 godzin. Kawa nie będzie mocniejsza, tylko zacznie smakować drewnem.

## Wyzwanie

Zrób jedną porcję z kawy, którą zwykle pijesz na gorąco, a drugą z czegoś owocowego, na przykład z naturalnej Etiopii. Wrzuć obie na forum ze zdjęciem. Najlepsza para trafi do następnego artykułu.

![Pierwsza szklanka z tej porcji, z mlekiem](icedLatte)`,
    },
    react: { like: 4, love: 1 },
    comments: [
      {
        by: "tomasz",
        text: "Joining the challenge with a washed Kenyan. Prediction: lemonade.",
        translation: {
          locale: "pl",
          text: `Wchodzę w to wyzwanie z mytą Kenią. Przewiduję lemoniadę.`,
        },
        react: { like: 2, haha: 1 },
      },
      {
        by: "nadia",
        text: "Told you you'd write it. Great piece, thank you!",
        translation: {
          locale: "pl",
          text: `Mówiłam, że to napiszesz. Świetny tekst, dziękuję!`,
        },
        react: { love: 3 },
      },
      {
        by: "tomasz",
        wait: 18,
        text: "Pierwsza porcja gotowa: wyszła nie lemoniada, tylko kompot z porzeczek. Polecam każdemu, kto myśli, że cold brew jest nudny.",
        translation: {
          locale: "en",
          text: `First batch done: not lemonade after all, more like redcurrant compote. I recommend it to anyone who thinks cold brew is boring.`,
        },
        react: { like: 2, haha: 2 },
      },
      {
        by: "jonas",
        re: 2,
        text: "@tomasz I had to look up kompot, and now I want both. Photo in the forum, please!",
        translation: {
          locale: "pl",
          text: `@tomasz musiałem sprawdzić, co to kompot, i teraz chcę jedno i drugie. Poproszę zdjęcie na forum!`,
        },
        react: { like: 2 },
      },
    ],
  },
  {
    authors: ["dev"],
    categories: ["guides"],
    daysAgo: 3,
    status: "scheduled",
    cover: {
      image: "coffeeRoaster",
      alt: "A small coffee roaster drum",
      altPl: "Mały bębnowy piec do kawy",
    },
    title: "Roasting at home, part 1: listening for first crack",
    text: `You can roast great coffee in a popcorn popper. Really. This series starts with the one sound every roaster learns to love: **first crack**.

## What first crack is

As the beans heat up, water inside them turns to steam and pressure builds until the bean cracks open, with a sound like popcorn. That is the moment your coffee becomes drinkable.

## The three stages

| Stage | Sound | Time after first crack | Tastes |
|---|---|---|---|
| Light | Crack just ending | 0:30 to 1:00 | Bright, fruity |
| Medium | Silence | 1:30 to 2:30 | Sweet, balanced |
| Dark | Second crack | 3:00+ | Bitter, smoky |

!warning Roast outside or under a strong hood. Chaff flies everywhere, and the smoke is no joke.

Part 2 covers cooling, resting and why you should not drink it the same day.`,
    pl: {
      title: "Palenie kawy w domu, część 1: nasłuchiwanie pierwszego pęknięcia",
      text: `Świetną kawę da się wypalić w maszynce do popcornu. Naprawdę. Tę serię zaczynamy od dźwięku, który z czasem pokocha każdy, kto pali kawę: od **pierwszego pęknięcia**.

## Czym jest pierwsze pęknięcie

Gdy ziarna się nagrzewają, woda w środku zamienia się w parę, a ciśnienie rośnie, aż ziarno pęka z dźwiękiem jak popcorn. Od tej chwili kawę da się pić.

## Trzy etapy

| Etap | Dźwięk | Czas po pierwszym pęknięciu | Smak |
|---|---|---|---|
| Jasny | Pękanie właśnie się kończy | 0:30 do 1:00 | Żywy, owocowy |
| Średni | Cisza | 1:30 do 2:30 | Słodki, zrównoważony |
| Ciemny | Drugie pęknięcie | 3:00+ | Gorzki, dymny |

!warning Pal na zewnątrz albo pod mocnym okapem. Łuski latają wszędzie, a dym to nie żarty.

W części 2: studzenie, odpoczynek i dlaczego nie warto pić kawy tego samego dnia.`,
    },
    comments: [],
  },
  {
    authors: ["oliver", "dev"],
    categories: ["guides"],
    daysAgo: 2,
    status: "draft",
    title: "Water for coffee: what actually matters (draft)",
    text: `Coffee is about 98% water, and most of us never think about it.

## The two numbers

- **Hardness** (calcium and magnesium) pulls flavour out of the coffee
- **Alkalinity** (bicarbonate) softens acidity, and too much makes a cup flat

TODO: table of tap water from members' cities, recipe for mixing your own water, and the descale warning.`,
    pl: {
      title: "Woda do kawy: co naprawdę ma znaczenie (szkic)",
      text: `Kawa to w około 98% woda, a większość z nas nigdy o niej nie myśli.

## Dwie liczby

- **Twardość** (wapń i magnez) wydobywa smak z kawy
- **Zasadowość** (wodorowęglany) łagodzi kwasowość, a jej nadmiar daje płaski napar

DO ZROBIENIA: tabela z kranówką z miast naszych czytelników, przepis na własną wodę i ostrzeżenie o odkamienianiu.`,
    },
    comments: [],
  },
];
