# Change a content type that has records

Check these before you edit a definition people already use:

- **Renaming a field** drops one column and adds another, unless the migration says it's a rename. Answer drizzle-kit's question only when you're sure.
- **Making a field required** fails for records without a value. Backfill them first.
- **Lowering `maxLength`** makes long records impossible to save until someone shortens them.
- **Turning `publication` on** gives existing records a state. Read the migration to see which one: drafts disappear from the public API.
- **Changing the id of a type** orphans its permissions, revisions and search entries. Keep the id.
- **Adding a field to `publicApi.fields`** publishes it for every published record at once.

After the change, open an old record, save it, and compare the public response from before and after.
