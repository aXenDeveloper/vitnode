// Keep MDX examples verbatim. Outside code, the step headings and labeled
// package-manager fences already carry the information in the layout.
export const readableMarkdown = (text: string, origin?: string) => {
  const lines: string[] = [];
  let fence = "";
  let packageTabs = false;
  for (const line of text.split("\n")) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence || marker) {
      if (!fence) fence = marker ?? "";
      else if (marker?.startsWith(fence) && line.trim() === marker) fence = "";
      lines.push(line);
      continue;
    }

    if (/^<\/?Steps?>$/.test(line)) continue;
    if (line.startsWith('<Tabs groupId="package-manager"')) {
      packageTabs = true;
      continue;
    }
    if (packageTabs && line === "</Tabs>") {
      packageTabs = false;
      continue;
    }
    if (origin && line.startsWith("<ImgDocs ")) {
      const src = / src="([^"]+)"/.exec(line)?.[1];
      const alt = / alt="([^"]*)"/.exec(line)?.[1];
      if (src && alt) {
        lines.push(`![${alt}](${new URL(src, origin).href})`);
        continue;
      }
    }
    lines.push(line);
  }
  return lines.join("\n");
};

/** Keep the source order and load at most two compiled MDX pages at a time. */
export const collectDocsText = async <Page>(
  pages: readonly Page[],
  read: (page: Page) => Promise<string>,
): Promise<string> => {
  const parts: string[] = [];
  const readPair = async (): Promise<void> => {
    if (parts.length === pages.length) return;
    const pair = pages.slice(parts.length, parts.length + 2);
    parts.push(...(await Promise.all(pair.map(read))));
    return readPair();
  };

  await readPair();

  return parts.join("\n\n");
};
