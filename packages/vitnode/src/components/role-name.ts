export interface RoleNameEntry {
  languageCode: string;
  name: string;
}

export interface RoleNameRef {
  id?: number;
  name: RoleNameEntry[];
}

export const resolveRoleName = (role: RoleNameRef, locale: string): string =>
  role.name.find(item => item.languageCode === locale)?.name ??
  role.name[0]?.name ??
  (role.id === undefined ? "" : String(role.id));

/** Keep the configured hue, with legible small text on light and dark surfaces. */
export const roleTextColor = (color: string): string =>
  `light-dark(oklch(from ${color} min(l, 0.46) min(c, 0.16) h / 1), oklch(from ${color} max(l, 0.76) min(c, 0.16) h / 1))`;
