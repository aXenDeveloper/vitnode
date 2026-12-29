import type { CourseDraft, Item, Question } from "./contracts";

const question = (
  id: string,
  type: Question["type"],
  prompt: string,
  correct: string[],
  explanation: string,
  labels?: string[],
): Question => ({
  id,
  type,
  prompt,
  correct,
  explanation,
  labels,
  options:
    type === "matching" || type === "ordering" ? [...correct].sort() : [],
  skill: type === "formula" || id === "verify" ? "Potęgi" : "Ułamki",
  unit: "",
  tolerance: 0,
  hints:
    type === "formula" || id === "verify"
      ? ["Wykładnik potęgi określa liczbę równych czynników."]
      : [
          "Zamień ułamki na liczby dziesiętne, dzieląc licznik przez mianownik.",
        ],
  mistakes: [],
});
const questions = [
  question(
    "pairs",
    "matching",
    "Dopasuj ułamki do ich zapisów dziesiętnych.",
    ["0,5", "0,25", "0,75"],
    "Podziel każdy licznik przez mianownik.",
    [
      String.raw`\(\frac{1}{2}\)`,
      String.raw`\(\frac{1}{4}\)`,
      String.raw`\(\frac{3}{4}\)`,
    ],
  ),
  question(
    "sort",
    "ordering",
    "Ustaw liczby od najmniejszej do największej.",
    ["0,2", "0,75", "2", "10"],
    "Obie liczby dziesiętne są mniejsze od jedności.",
  ),
  question(
    "complete",
    "gaps",
    "Uzupełnij licznik i mianownik. 1/2 = ___/8 = 5/___",
    ["4", "10"],
    "Pomnóż licznik i mianownik przez tę samą liczbę.",
  ),
  question(
    "power",
    "formula",
    "Zapisz iloczyn x · x · x jako potęgę, używając znaku ^.",
    ["x^3", "x^{3}"],
    String.raw`Występują trzy czynniki, więc wynik to \(x^3\).`,
  ),
  question(
    "verify",
    "boolean",
    String.raw`Czy \(\sqrt{49}=7\)?`,
    ["true"],
    "7 × 7 = 49.",
  ),
  question(
    "equivalent",
    "boolean",
    String.raw`Czy \(\frac{3}{5}=0,5\)?`,
    ["false"],
    "3 ÷ 5 = 0,6.",
  ),
  question(
    "denominator",
    "gaps",
    "Uzupełnij równość. 3/4 = ___/12",
    ["9"],
    "Pomnóż obie liczby przez 3.",
  ),
  question(
    "rank",
    "ordering",
    "Uporządkuj od najmniejszej wartości.",
    ["0,25", "1/2", "80%", "1"],
    "Zapis dziesiętny to kolejno 0,25, 0,5, 0,8 i 1.",
  ),
];
const fractions: Item = {
  id: "fractions",
  title: "Ułamki zwykłe i dziesiętne",
  type: "lesson",
  required: true,
  seconds: 60,
  maxAttempts: 0,
  pass: 70,
  questions: [],
  blocks: [
    {
      id: "identity",
      type: "formula",
      text: String.raw`\frac{3}{4}=\frac{75}{100}=0,75`,
      steps: [],
      questionId: "",
      required: false,
      url: "",
    },
    ...questions.slice(0, 5).map(q => ({
      id: "exercise-" + q.id,
      type: "practice" as const,
      text: "",
      steps: [],
      questionId: q.id,
      required: true,
      url: "",
    })),
  ],
};

/** Polish practice and timed assessment with separate question banks. */
export const mathCourse: CourseDraft = {
  title: "Ułamki i potęgi",
  description:
    "Porównuj ułamki, uzupełniaj równości i ćwicz zapis potęg. Na koniec sprawdź się w krótkim teście.",
  level: "Klasa 8",
  locale: "pl",
  minutes: 15,
  visibility: "public",
  access: "self",
  roleIds: [],
  sequential: false,
  ai: false,
  questions,
  reviewIds: [],
  sections: [
    {
      id: "rational",
      title: "Liczby wymierne",
      items: [
        fractions,
        {
          id: "verify-skills",
          title: "Sprawdź swoje umiejętności",
          type: "training",
          required: true,
          seconds: 180,
          maxAttempts: 0,
          pass: 60,
          blocks: [],
          questions: questions
            .slice(5)
            .map(q => ({ questionId: q.id, points: 1, seconds: 60 })),
        },
      ],
    },
  ],
};
