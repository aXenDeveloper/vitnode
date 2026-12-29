import type { DefaultTreeAdapterTypes } from "parse5";

import { createHash } from "node:crypto";
import { parse } from "parse5";

type Element = DefaultTreeAdapterTypes.Element;
const attribute = (element: Element, name: string) =>
  element.attrs.find(attr => attr.name === name)?.value;

/** Only trust scripts the renderer marked with its own nonce. Never sign arbitrary page content. */
export const secureStaticHtml = (html: string, path: string): string => {
  const document = parse(html, { sourceCodeLocationInfo: true });
  const scripts: Element[] = [];
  const markers: Element[] = [];
  let start: number | undefined;
  const visit = (parent: DefaultTreeAdapterTypes.ParentNode) => {
    for (const node of parent.childNodes) {
      if (!("tagName" in node)) continue;
      if (node.tagName === "head")
        start = node.sourceCodeLocation?.startTag?.endOffset;
      if (
        node.tagName === "meta" &&
        attribute(node, "property") === "csp-nonce"
      )
        markers.push(node);
      if (node.tagName === "script") scripts.push(node);
      visit(node);
    }
  };
  visit(document);
  const nonce =
    markers.length === 1 && markers[0] && attribute(markers[0], "content");
  if (!start || !nonce || !/^[A-Za-z0-9+/]{22}==$/.test(nonce)) {
    throw new Error(
      `[VitNode] Missing or ambiguous router nonce on ${path}. Check the strict CSP router setup.`,
    );
  }
  const hashes = new Set<string>();
  for (const script of scripts) {
    if (attribute(script, "nonce") !== nonce) continue;
    if (attribute(script, "src") !== undefined)
      throw new Error(
        `[VitNode] Use a trusted inline loader for external scripts on ${path}.`,
      );
    const source = script.childNodes
      .map(node => ("value" in node ? node.value : ""))
      .join("");
    hashes.add(
      `'sha256-${createHash("sha256").update(source).digest("base64")}'`,
    );
  }
  if (!hashes.size) throw new Error(`[VitNode] No trusted scripts on ${path}.`);
  // The per-page script policy is additive. frame-ancestors stays in the HTTP header.
  const meta = `<meta http-equiv="Content-Security-Policy" content="script-src ${[...hashes].join(" ")} 'strict-dynamic'; object-src 'none'; base-uri 'none'">`;
  return html.slice(0, start) + meta + html.slice(start);
};
