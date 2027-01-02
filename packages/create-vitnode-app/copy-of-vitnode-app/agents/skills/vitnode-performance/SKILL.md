---
name: vitnode-performance
description: Find and fix slow requests, database queries and large bundles in this project. Use when something is slow or before shipping a list, feed or other busy screen.
---

# Improve performance

Measure first. Change one thing. Measure the same way again.

## API and database

- Count the queries of the slow request. One query per row of a list is the most common cause: load the related rows in one query and index them by id.
- Give every list a limit and a cursor.
- Select only the columns you return.
- Check that the columns you filter and sort by have an index. Try `EXPLAIN` on a local database with a realistic number of rows.
- Put slow work that nobody waits for, such as emails, into a queue task.
- Cache only what is the same for everyone who gets it. Put the locale and every other input into the key, and clear it after a write.

{{#if web}}
## Pages

- Run `{{VITNODE}} build --analyze` in {{WEB}} and compare the sizes before and after. A larger shared chunk slows every page down.
- Load editors, charts and dialogs with `React.lazy` when they open, not with the page.
- An app route's `head` ships with every page. Import its strings from a small file.
- Start queries that don't depend on each other together.
- Render the first screen on the server, and keep the space for images and late content.

{{/if}}
{{#if deploy:cloudflare}}
## Workers

- A Worker's CPU time per request is limited. Build large tables and catalogs at build time.
- Memory isn't shared between requests or places. Don't rely on it as a cache.
- Never keep one visitor's data in a module variable. The next visitor may get it.

{{/if}}
## Check the result

Use the same data, the same request and the same build type for both measurements, and take several of each. A development server is not a measurement. Run the tests again: a faster query must still respect permissions and order.

## Stop and ask

- The fix changes what people see, such as fewer results or older data.
- It needs a new index on a large table. Follow the `vitnode-database` skill.
- You can only measure on production.

## Report

What was slow, the cause, the numbers before and after with how you took them, and what you didn't measure.
