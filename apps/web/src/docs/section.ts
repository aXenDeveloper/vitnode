export const docsSectionOf = (pathname: string): string | undefined => {
  const [, docs, section] = pathname.split('/')

  return docs === 'docs' && section ? section : undefined
}

const DOCS_SECTION_OG_COLORS: Readonly<Record<string, string>> = {
  brand: '#b52755',
  'content-engine': '#14703c',
  dev: '#b3480a',
  guides: '#315bc3',
  ui: '#00715f',
}

export const docsSectionOgCategory = (
  section: null | undefined | { id: string; title: string },
) =>
  section
    ? { color: DOCS_SECTION_OG_COLORS[section.id], title: section.title }
    : undefined
