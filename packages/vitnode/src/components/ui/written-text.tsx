import { cn } from "cn";

// Long answers stay readable while they arrive, short ones never drag.
const WORD_STEP_MS = 35;
const LAST_WORD_MS = 800;

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** Words of `text`, with every term from `terms` kept whole. */
const toUnits = (text: string, terms: readonly string[]) => {
  const known = terms.filter(Boolean).sort((a, b) => b.length - a.length);
  const isTerm = new Set(known.map(term => term.toLowerCase()));
  const pieces = known.length
    ? text.split(
        new RegExp(
          `(?<![\\p{L}\\p{N}])(${known.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}])`,
          "giu",
        ),
      )
    : [text];

  return pieces.flatMap((piece): { term: boolean; text: string }[] =>
    isTerm.has(piece.toLowerCase())
      ? [{ term: true, text: piece }]
      : Array.from(piece.matchAll(/\s*\S+\s*$|\s*\S+|\s+/gu), ([word]) => ({
          term: false,
          text: word,
        })),
  );
};

/** How many words {@link WrittenText} writes, to continue one count over several texts. */
export const countWrittenWords = (text: string) =>
  text.match(/\S+/gu)?.length ?? 0;

/**
 * Plain text that writes itself in word by word. The whole text takes its
 * space at once, so nothing around it moves. Change `key` to write it again.
 * Reduced motion shows it at once.
 */
export const WrittenText = ({
  start = 0,
  terms = [],
  text,
  total,
  write,
}: {
  /** Words already written before this text. */
  start?: number;
  /** Terms to mark, such as locked glossary entries. */
  terms?: readonly string[];
  text: string;
  /** Words in the whole passage, when this is one part of it. */
  total?: number;
  /** `false` renders the finished text, as on the server. */
  write: boolean;
}) => {
  if (!write && terms.length === 0) return text;
  const units = toUnits(text, terms);
  const count = total ?? units.length;
  const step = count < 2 ? 0 : Math.min(WORD_STEP_MS, LAST_WORD_MS / count);
  let offset = 0;

  return units.map(unit => {
    const key = offset;
    offset += unit.text.length;
    const word = start + countWrittenWords(text.slice(0, key));

    return (
      <span
        className={cn(
          unit.term &&
            "bg-foreground/7 rounded-sm box-decoration-clone px-1 py-0.5 font-medium",
          write &&
            "animate-in fade-in-0 fill-mode-both duration-250 motion-reduce:animate-none",
        )}
        data-term={unit.term || undefined}
        key={key}
        style={
          write ? { animationDelay: `${Math.round(word * step)}ms` } : undefined
        }
      >
        {unit.text}
      </span>
    );
  });
};
