/**
 * The two articles that were shared around, for `--analytics-showcase`: they
 * draw a crowd when they go out, and readers comment in the days after. Keyed
 * by title in `articles.ts`.
 */
import { DEMO_ARTICLES } from "./articles";

export const SPOTLIGHT_ARTICLES: Readonly<Record<string, readonly string[]>> = {
  "Five hand grinders under €150, tested for a month": [
    "Finally a test with the same beans in every grinder. More of this, please.",
    "I own the runner-up and agree with every word, including the part about the handle.",
    "Would love to see how they hold up after a year.",
    "Sent this to my brother, who was about to spend twice as much.",
    "The noise comparison is what sold me. Mornings matter.",
    "Did you season the burrs before the first round?",
    "Came here from a link in another forum and signed up. Great read.",
    "Any plans for the same test with electric ones?",
    "The table alone saved me an evening of reviews.",
    "Bought the winner on Tuesday. First cup was already better than my old setup.",
    "I'd add one thing: check whether spare parts are sold separately.",
    "Good to see a test that admits when two of them taste the same.",
    "Small hands here, the note about the grip was very useful.",
    "How coarse do they go? I mostly make cold brew.",
    "Printed this and took it to the shop.",
    "This is why I read this blog.",
  ],
  "Meet the members: Sofia's year of latte art": [
    "The photo from week one gives me so much hope.",
    "Sofia, your tulips are the reason I bought a smaller jug.",
    "What a lovely series. Who's next?",
    "Practising with water and a drop of soap changed everything for me too.",
    "I showed this to my students, thank you both.",
    "A whole year! I gave up after two weekends. Starting again tomorrow.",
    "Which milk do you use on ordinary days?",
    "This made my morning, and then I poured a blob.",
    "More member portraits, please.",
    "The part about pouring faster than feels right finally clicked.",
    "Found this through a friend, staying for the community.",
    "Respect for sharing the bad ones as well.",
    "Do you warm the cup first?",
    "Reading this with a very ugly heart in my cup.",
  ],
};

for (const title of Object.keys(SPOTLIGHT_ARTICLES)) {
  if (!DEMO_ARTICLES.some(article => article.title === title)) {
    throw new Error(`No demo article "${title}" to put in the spotlight.`);
  }
}
