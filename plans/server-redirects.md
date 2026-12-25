# Server redirects for migrated URLs

Ship Core, the host and the create-vitnode-app template together in one PR to canary. The deployment owns the rules. No AdminCP, database migration, background job or required cache service.

## 1. Define the server contract

- Add optional `redirects` to `buildServerConfig`. Keep the shared config, browser registry and Vite discovery independent of server code. Vite must be able to discover plugins without executing credentials or migration callbacks.
- Accept fixed internal paths, path and query captures, a trailing wildcard, content references and sync or async callbacks. Default to temporary redirects so a new mapping can be checked before making it permanent.
- Compile rules when the server entry loads. Also run the same validation in the migration generator before writing output. Reject malformed sources, missing parameters, duplicate patterns and fixed cycles. Keep generated files under the importing app's control.

## 2. Intercept old URLs

- Wrap the host and template server entries outside the HTML cache. Return the original entry for an absent or empty list. Keep the existing documentation redirects intact.
- Only consider GET and HEAD. Exclude API, admin and internal server routes. Use the existing locale router to translate between public and internal paths. Do not copy incoming query strings or build redirect origins from request headers.
- Match exact paths before patterns. Within a group try query-specific rules before the fallback. Refuse ambiguous query values, unsafe paths and self redirects. A missing target resumes routing. A transport outage must not create a permanent redirect.
- Resolve Content Engine IDs with the anonymous delivery API, including the first in-process request. Use the current canonical route and locale. Never cache access decisions or pass credentials into a lookup.

## 3. Generate migration rules

- The external importer owns parsing IPS, WordPress or another source. After reconciliation, group the old path and query formats by destination. Use one target declaration per group. Emit a typed TypeScript module and import it from the server config.
- Omit the ID map only if identity is guaranteed. For remapped IDs, an absent entry must never resolve to the same numeric ID by accident. For large imports, keep the map outside the Worker and use a request-time lookup after a source matches.
- Check preserved, changed and missing IDs on a staging deployment. Re-run generation from the final import snapshot, review the diff and deploy with the imported data. Remove the rules and redeploy to roll back server behavior. Previously cached permanent responses may outlive that rollback.

## 4. Check cost and behavior

- Index static routes by path and patterns by their first segment. Avoid generated regexes, per-request compilation, per-record rules for preserved IDs and dependencies on Node APIs in the Worker.
- Cover ordering, normalization, i18n, unsafe input, cycles, content visibility, failure handling and the generated module in tests. Check that unrelated requests never invoke resolvers.
- Build packages and app, run lint and tests, then package the Cloudflare Worker and check the dry run. Compare disabled, miss and hit paths locally. Record what was measured separately from production CPU.
- Publish setup, verification and migration examples in the developer docs. Check the MDX and Markdown outputs and navigation.
