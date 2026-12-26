---
name: vitnode-i18n
description: Add a language, reword text or fix missing translations in this project. Use for locale files, raw translation keys in the interface or emails, and new strings in a plugin.
---

# Work on translations

Run the commands in {{APP}}. A plugin's own strings are in its `src/locales/`.
{{#if web}}
The app's own strings are in `src/locales/app/en.json` in {{WEB}}.
{{/if}}

## Commands

| Command | Effect |
| --- | --- |
| `{{VITNODE}} i18n check` | Reads only. Lists missing, unknown and unloaded keys. `--ci` fails on missing ones |
| `{{VITNODE}} i18n create <code> <name>` | Writes files for a new language and adds it to the config |
| `{{VITNODE}} i18n update` | Writes files. Adds and removes keys to match the default language |
| `{{VITNODE}} i18n update-ai` | Sends text to the AI model in `vitnode.api.config.ts` and writes the answers. It costs money |

## Change text

1. Run `{{VITNODE}} i18n check` and keep the result to compare.
2. Edit the default language first, then every other language when the meaning changed.
3. Keep placeholders such as `{name}`, plural forms and tags exactly as they are.
4. Don't replace a translation a person wrote unless you were asked to. `i18n update` only adds and removes keys, so commit before you run it and read the diff.
5. Translate a few strings yourself. Use `i18n update-ai` only when someone asked for it and knows that it calls a paid service.

The API returns translation keys, never finished text. Only emails are translated on the server.

## Check the result

1. `{{VITNODE}} i18n check` shows no new problem.
{{#if script:build:plugins}}
2. `{{RUN}} build:plugins` after changing a plugin's files.
{{/if}}
{{#if web}}
3. Open a changed page in each language, and look for cut or wrapped text.
{{/if}}

## Stop and ask

- A string's meaning isn't clear without its screen.
- You'd delete a language. Its content goes too.

## Report

The languages and files you changed, the check before and after, which text a machine translated, and what a speaker should read.
