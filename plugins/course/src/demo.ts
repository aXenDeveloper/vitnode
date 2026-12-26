import type { Block, CourseDraft, Item, Question } from "./contracts";

const skills = ["Procent liczby", "Obniżki i podwyżki", "Cena początkowa"];
function numeric(
  id: string,
  topic: number,
  prompt: string,
  value: number,
  explanation: string,
  choices: number[] = [],
): Question {
  return {
    id,
    prompt,
    skill: skills[topic],
    type: choices.length ? "single" : "number",
    correct: [String(value)],
    options: choices.map(String),
    tolerance: 0,
    unit: topic ? "zł" : "",
    hints: [
      [
        "Podziel procent przez 100.",
        "Ustal, jaka część ceny pozostała po zmianie.",
        "Jaką częścią początkowej ceny jest podana kwota?",
      ][topic],
    ],
    explanation,
    mistakes:
      id === "discount"
        ? [
            {
              value: "48",
              hint: "Dobrze obliczyłeś rabat. Którą kwotę podasz przy kasie?",
            },
          ]
        : [],
  };
}
const practice = [
  numeric(
    "part",
    0,
    "Ile to 25% z 64?",
    16,
    "25% to jedna czwarta. Podziel 64 przez 4.",
  ),
  numeric(
    "half",
    0,
    "Ile to 50% z 90?",
    45,
    "Połowa z 90 to 45.",
    [30, 45, 50],
  ),
  numeric(
    "discount",
    1,
    "Buty kosztowały 240 zł. Po obniżce o 20% ile zapłacisz?",
    192,
    "240 − 48 = 192 zł.",
  ),
  numeric(
    "raise",
    1,
    "Bilet kosztował 40 zł. Ile kosztuje po podwyżce o 10%?",
    44,
    "Do 40 zł dodaj 4 zł.",
    [36, 40, 44],
  ),
  numeric(
    "before",
    2,
    "Po obniżce o 25% torba kosztuje 90 zł. Ile kosztowała wcześniej?",
    120,
    "90 ÷ 0,75 = 120 zł.",
  ),
  numeric(
    "original",
    2,
    "Po obniżce o 50% książka kosztuje 35 zł. Jaka była jej cena?",
    70,
    "35 zł to połowa ceny, więc podwój tę kwotę.",
    [52.5, 70, 105],
  ),
];
const test = [
  numeric("t1", 0, "Ile to 20% ze 150?", 30, "150 × 0,2 = 30."),
  numeric("t2", 0, "Ile to 15% z 60?", 9, "6 + 3 = 9.", [6, 9, 15]),
  numeric(
    "t3",
    1,
    "Plecak za 80 zł przeceniono o 25%. Ile teraz kosztuje?",
    60,
    "80 × 0,75 = 60 zł.",
  ),
  numeric(
    "t4",
    1,
    "Cena 60 zł wzrosła o 20%. Ile wynosi teraz?",
    72,
    "60 × 1,2 = 72 zł.",
    [12, 72, 80],
  ),
  numeric(
    "t5",
    2,
    "Po obniżce o 10% cena wynosi 54 zł. Ile wynosiła wcześniej?",
    60,
    "54 ÷ 0,9 = 60 zł.",
  ),
  numeric(
    "t6",
    2,
    "Po obniżce o 20% płacisz 120 zł. Ile kosztował produkt przed obniżką?",
    150,
    "120 ÷ 0,8 = 150 zł.",
  ),
];
const review = [
  numeric("r1", 0, "Ile to 30% z 80?", 24, "8 × 3 = 24."),
  numeric(
    "r2",
    1,
    "Kurtka kosztuje 300 zł. Ile zapłacisz z rabatem 15%?",
    255,
    "300 × 0,85 = 255 zł.",
  ),
  numeric(
    "r3",
    2,
    "Po obniżce o 25% cena wynosi 60 zł. Jaka była pierwotna cena?",
    80,
    "60 ÷ 0,75 = 80 zł.",
  ),
];
function lesson(
  i: number,
  intro: string,
  formula: string,
  example: string,
  steps: string[],
): Item {
  const id = "lesson-" + String(i + 1);
  function block(type: Block["type"], text: string, questionId = ""): Block {
    return {
      id: [id, type, questionId].join("-"),
      type,
      text,
      url: "",
      questionId,
      required: type === "practice",
      steps: type === "example" ? steps : [],
    };
  }
  return {
    id,
    title: skills[i],
    type: "lesson",
    required: true,
    pass: 70,
    seconds: 600,
    maxAttempts: 0,
    questions: [],
    blocks: [
      block("text", intro),
      block("formula", formula),
      block("example", example),
      ...practice.slice(i * 2, i * 2 + 2).map(q => block("practice", "", q.id)),
      block("summary", practice[i * 2].hints[0]),
    ],
  };
}

/** Editable example for the author workspace and the optional demo seed. */
export const demoCourse: CourseDraft = {
  title: "Procenty w praktyce",
  locale: "pl",
  minutes: 30,
  level: "Klasa 8",
  description:
    "Obliczaj rabaty, porównuj ceny i odtwarzaj kwoty sprzed obniżki. Na koniec sprawdź się w sześciu zadaniach na czas.",
  visibility: "public",
  access: "self",
  roleIds: [],
  sequential: false,
  ai: false,
  questions: [...practice, ...test, ...review],
  reviewIds: review.map(q => q.id),
  sections: [
    {
      id: "percentages",
      title: "Procenty",
      items: [
        lesson(
          0,
          "Jeden procent to jedna setna całości. Aby obliczyć procent liczby, zamień procent na ułamek i pomnóż przez liczbę.",
          "p% liczby x = (p ÷ 100) × x",
          "Ile to 15% z 80?",
          [
            "10% z 80 to 8.",
            "5% to połowa z 10%, czyli 4.",
            "Dodaj obie części. 8 + 4 = 12.",
          ],
        ),
        lesson(
          1,
          "Odróżniaj wartość rabatu od kwoty, którą zapłacisz w sklepie.",
          "cena po rabacie = cena × (1 − p ÷ 100)",
          "Ile kosztuje kurtka za 200 zł po obniżce o 15%?",
          [
            "Po obniżce zostaje 85% ceny.",
            "85% to 0,85.",
            "200 × 0,85 = 170 zł.",
          ],
        ),
        lesson(
          2,
          "Cena po obniżce jest częścią ceny początkowej. Ustal tę część i podziel przez nią znaną kwotę.",
          "cena przed rabatem = cena po ÷ (1 − p ÷ 100)",
          "Po obniżce o 20% płacisz 96 zł. Ile wynosiła cena początkowa?",
          [
            "96 zł stanowi 80% pierwotnej ceny.",
            "Podziel 96 przez 0,8.",
            "Wynik to 120 zł. Sprawdź, odejmując 24 zł.",
          ],
        ),
        {
          id: "check",
          type: "training",
          title: "Sprawdź się",
          required: true,
          blocks: [],
          questions: test.map(q => ({
            questionId: q.id,
            points: 1,
            seconds: 60,
          })),
          pass: 70,
          seconds: 360,
          maxAttempts: 0,
        },
      ],
    },
  ],
};
