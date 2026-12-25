/** A fresh id for one send. `randomUUID` needs a secure origin, which a site on plain HTTP is not. */
export const newClientId = (): string => {
  if (window.isSecureContext) return crypto.randomUUID();

  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
};
