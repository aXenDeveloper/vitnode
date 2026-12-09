/** The page → prerendered file map `vitNodePrerenderedPagesNitroModule` writes. */
declare module "#vitnode/prerendered-pages" {
  const pages: Readonly<Record<string, string | undefined>>;
  export default pages;
}
