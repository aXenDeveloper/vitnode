/** Keep the source order and load at most two compiled MDX pages at a time. */
export const collectDocsText = async <Page>(
  pages: readonly Page[],
  read: (page: Page) => Promise<string>,
): Promise<string> => {
  const parts: string[] = []
  const readPair = async (): Promise<void> => {
    if (parts.length === pages.length) return
    const pair = pages.slice(parts.length, parts.length + 2)
    parts.push(...(await Promise.all(pair.map(read))))
    return readPair()
  }

  await readPair()

  return parts.join('\n\n')
}
