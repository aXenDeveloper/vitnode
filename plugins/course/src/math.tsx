import { createElement as h, type ReactElement } from "react";

// Only literal MathML elements are emitted. No HTML, CSS, URLs, macros or
// expression evaluation. Keep costs bounded even while an author is typing.
const commands = new Map([
  ["\\times", "×"],
  ["\\cdot", "·"],
  ["\\div", "÷"],
  ["\\pm", "±"],
  ["\\le", "≤"],
  ["\\ge", "≥"],
  ["\\ne", "≠"],
  ["\\approx", "≈"],
  ["\\pi", "π"],
  ["\\alpha", "α"],
  ["\\beta", "β"],
  ["\\gamma", "γ"],
]);

function parse(source: string) {
  if (source.length > 1024 || /<[a-zA-Z][^>]*>/.test(source)) return null;
  const tokens = source.match(/\\[a-zA-Z]+|[0-9]+(?:[.,][0-9]+)?|[^\s]/gu);
  if (!tokens?.length || tokens.length > 200) return null;
  let at = 0;
  function atom(depth: number): ReactElement {
    const token = tokens?.[at++];
    if (depth > 16 || !token) throw new Error("Missing expression");
    if (token === "{") {
      const inner = row(depth + 1);
      if (tokens?.[at++] !== "}") throw new Error("Incomplete group");
      return inner;
    }
    if (token === "\\frac")
      return h("mfrac", null, atom(depth + 1), atom(depth + 1));
    if (token === "\\sqrt") return h("msqrt", null, atom(depth + 1));
    const value = commands.get(token) ?? token;
    if (/^\d/.test(value)) return h("mn", null, value);
    if (/^\p{L}$/u.test(value)) return h("mi", null, value);
    if (/^[+\-−=×÷*/()<>.,;:±≤≥≠≈·%|!]$/.test(value))
      return h("mo", null, value);
    throw new Error("Unsupported symbol");
  }
  function row(depth: number): ReactElement {
    const nodes: ReactElement[] = [];
    while (tokens?.[at] && tokens[at] !== "}") {
      let base = atom(depth);
      const mark = tokens[at];
      if (mark === "^" || mark === "_") {
        at++;
        base = h(mark === "^" ? "msup" : "msub", null, base, atom(depth + 1));
      }
      nodes.push(base);
    }
    if (!nodes.length) throw new Error("Empty group");
    return h("mrow", null, ...nodes);
  }
  try {
    const content = row(0);
    return at === tokens.length ? content : null;
  } catch {
    return null;
  }
}

/** Render a bounded math notation subset, preserving unsupported input as text. */
const MathExpression = ({ source }: { source: string }) => {
  const content = parse(source);
  return content ? (
    h(
      "math",
      { "aria-label": source, xmlns: "http://www.w3.org/1998/Math/MathML" },
      content,
    )
  ) : (
    <>{source}</>
  );
};
export default MathExpression;
