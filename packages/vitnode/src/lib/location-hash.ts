/** The URL hash without `#`, decoded; a malformed escape (`#%E0`) stays as typed. */
export const readLocationHash = (): string => {
  const hash = window.location.hash.slice(1);
  try {
    return decodeURIComponent(hash);
  } catch {
    return hash;
  }
};
