---
name: vitnode-content-engine
description: Add or change a Content Engine content type, such as articles, products or events that staff write and readers see. Use for typed fields, drafts and publishing, revisions, public content APIs and their permissions.
---

# Build with the Content Engine

The Content Engine turns one definition into a table, staff CRUD routes, permissions and AdminCP screens. Use it for records people write and publish. For anything else, use a plain API resource from the `vitnode-create-plugin` skill.

## Create a content type

In `plugins/<name>`:

```bash
{{VITNODE}} g resource articles --kind content --fields "title:text,body:richText,featured?:boolean" --singular Article --dry-run
```

Read the diff, then run it without `--dry-run`. The first required `text` field is the title. A `?` makes a field optional.

The result is for staff only: no public API, no drafts. Turn each of these on in `src/content/<name>.ts` only when it's needed:

| Option | What it changes |
| --- | --- |
| `publication: true` | Records start as drafts. Adds the `can_publish` permission |
| `editorial: true` | Keeps revisions, and refuses a save over someone else's. Adds `can_restore` |
| `publicApi: { path, fields }` | Anyone can read published records. Only the fields you list leave the server |

Read [the checks before you change a live type](references/live-types.md) when the type already has records.

## Keep the rules on the server

- Limits such as `required` and `maxLength` belong in the field definition. The server enforces them for every caller.
- List public fields one by one, and leave internal notes and user data out.
- A write to an editorial type sends the version it was based on. A `409` means someone saved in between: load the record again, never retry without a look.

## Build, then migrate

1. `{{VITNODE}} build` in the plugin's folder.
2. Follow the `vitnode-database` skill to write and review the migration.

## Check the result

1. `{{VITNODE}} plugin validate` in the plugin's folder.
2. `{{VITNODE}} inspect routes` lists the generated routes with `can_view`, `can_create`, `can_edit` and `can_delete`.
{{#if web}}
3. In the AdminCP, create a record, save it, and sign in as staff without the permission to see it refused.
{{/if}}
{{#if !web}}
3. Call the staff routes with and without the permission, and expect `403` without it.
{{/if}}
4. With `publicApi`, request a draft as a guest. It must not be there.

## Stop and ask

- It isn't clear who may read or publish the records, or which fields are public.
- The change removes a field or a content type that has records.

## Report

The type and its fields, who can read and write it, what is public, the migration, and the result of each check.
