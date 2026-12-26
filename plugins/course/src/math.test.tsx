import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import MathExpression from "./math";

const render = (source: string) =>
  renderToStaticMarkup(<MathExpression source={source} />);

describe("Course math", () => {
  it("renders nested fractions, powers and roots as MathML", () => {
    const markup = render(String.raw`\frac{x^2}{\sqrt{9}}`);
    expect(markup).toContain("<mfrac>");
    expect(markup).toContain("<msup><mi>x</mi><mn>2</mn></msup>");
    expect(markup).toContain("<msqrt>");
  });
  it("keeps malformed, unsupported and deeply nested notation readable and inert", () => {
    expect(render(String.raw`\frac{3}`)).toBe(String.raw`\frac{3}`);
    expect(render("<img src=x />")).toBe("&lt;img src=x /&gt;");
    expect(render(String.raw`\text{hello}`)).toBe(String.raw`\text{hello}`);
    const nested = "{".repeat(32) + "x" + "}".repeat(32);
    expect(render(nested)).toBe(nested);
  });
});
