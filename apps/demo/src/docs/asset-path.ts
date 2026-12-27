export const DOCS_ROUTE = '/docs'
export const DOCS_SEARCH_PATH = `${DOCS_ROUTE}/search`
export const DOCS_SEARCH_DATA_PATH = `${DOCS_ROUTE}/search-data.json`
export const DOCS_PAGE_TREE_PATH = `${DOCS_ROUTE}/page-tree.json`

// Markdown keeps its public route so that every page has a canonical Link
// header. Only the body is stored in this static asset.
export const markdownAssetPath = (path: string) => `/_markdown${path}.txt`
