---
name: vitnode-admincp
description: Add or change an AdminCP screen, navigation entry or dashboard widget in a plugin. Use for staff-only pages, their permissions and their translations.
---

# Build an AdminCP screen

An AdminCP screen belongs to a plugin in `plugins/<name>`. It needs three things that must agree: a permission, a guarded API route and a navigation entry.

## Build it

1. **Permission.** Declare it in `src/staff-permissions.ts`. `{{VITNODE}} g route notes/create --admin --permission notes.can_create --declare-permission --dry-run` previews the permission and a guarded route together.
2. **API.** Every route the screen calls has `adminStaffPermission`. Hiding a button is not a permission check.
3. **Page.** Add it to the plugin's `src/routes.ts`. Load data with TanStack Query and `fetcher`, and refresh the query after a save.
4. **Navigation.** Add the entry in `src/admin/nav.tsx` with the same permission.
5. **Text.** Put every string in `src/locales/en.json`, including the permission's label.

Use the components in `@vitnode/core/components/ui` and the project's existing screens as the pattern. Forms use `AutoForm`. Show loading, empty and error states, and use tokens such as `bg-background`, not fixed colors.

For a screen that lists and edits records, check the `vitnode-content-engine` skill first. It generates one.

## Check the result

1. `{{VITNODE}} build`, `{{VITNODE}} plugin validate` and `{{VITNODE}} doctor --strict` in the plugin's folder.
2. Open the screen as an administrator with the permission, at desktop and phone width.
3. Sign in as staff **without** the permission. The entry is gone, the page refuses to open, and the API answers `403`.
4. Sign out and open the page's address. You land on the AdminCP sign-in.
5. `{{VITNODE}} i18n check` in {{WEB}}.

## Stop and ask

- It isn't clear which staff may see or change the data.
- You'd need an account with other permissions and can't create one. Say which state you couldn't check.

## Report

The screen's address, its permission, the routes it calls, the states you opened, and what you couldn't check.
