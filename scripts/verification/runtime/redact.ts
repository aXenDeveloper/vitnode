import { homedir } from "node:os";

const HIDDEN = "[redacted]";

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const PATTERNS: [RegExp, string][] = [
  // scheme://user:password@host, whatever the scheme.
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/:@]*:[^\s/@]+@/gi, `$1${HIDDEN}@`],
  [
    /\b((?:proxy-)?authorization|(?:set-)?cookie)(["']?\s*[:=]\s*)[^\r\n]+/gi,
    `$1$2${HIDDEN}`,
  ],
  [
    /([?&](?:[\w-]*token|code|secret|password|signature|state)=)[^&\s"'<>]+/gi,
    `$1${HIDDEN}`,
  ],
  [/(_authToken\s*=\s*)\S+/gi, `$1${HIDDEN}`],
  [
    /\b([A-Z][A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|_KEY)\s*=\s*)[^\s"']+/g,
    `$1${HIDDEN}`,
  ],
  [/("(?:[\w-]*token|password|secret)"\s*:\s*")[^"]+/gi, `$1${HIDDEN}`],
  [/\bnpm_[A-Za-z0-9]{20,}/g, HIDDEN],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,})/g, HIDDEN],
];

/**
 * Removes credentials and the developer's home folder from text that leaves
 * the machine. `secrets` are this run's own values: its database password, its
 * cron secret, a synthetic account's password.
 */
export const redact = (text: string, secrets: readonly string[]): string => {
  const known = [
    ...new Set(secrets.flatMap(secret => [secret, encodeURIComponent(secret)])),
  ]
    .filter(secret => secret.length >= 4)
    .sort((a, b) => b.length - a.length);

  let clean = known.reduce(
    (rest, secret) => rest.replaceAll(secret, HIDDEN),
    text,
  );
  for (const [pattern, replacement] of PATTERNS) {
    clean = clean.replace(pattern, replacement);
  }

  const home = homedir();

  return home.length > 1
    ? clean.replace(new RegExp(`${escape(home)}(?![\\w.-])`, "g"), "~")
    : clean;
};
