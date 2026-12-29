import { lazy, Suspense, type ReactNode } from "react";

const MathExpression = lazy(async () => await import("./math"));

const RenderMath = ({ source }: { source: string }) => (
  <span className="inline-block max-w-full overflow-x-auto align-middle">
    <Suspense fallback={source}>
      <MathExpression source={source} />
    </Suspense>
  </span>
);

/** Keep ordinary lesson prose, including old formula blocks, as plain text. */
export const Formula = ({ source }: { source: string }) =>
  /[\\^_]/.test(source) ? <RenderMath source={source} /> : <>{source}</>;

/** Inline math uses explicit delimiters so currency amounts remain unchanged. */
export const MathText = ({ text }: { text: string }) => {
  const parts: ReactNode[] = [];
  let start = 0;
  for (const match of text.matchAll(/\\\((.{1,1024}?)\\\)/g)) {
    if (parts.length >= 64) return <>{text}</>;
    parts.push(
      text.slice(start, match.index),
      <RenderMath key={match.index} source={match[1]} />,
    );
    start = match.index + match[0].length;
  }
  return (
    <>
      {parts}
      {text.slice(start)}
    </>
  );
};
