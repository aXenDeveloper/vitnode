---
name: vitnode-finish-work
description: Final quality pass on VitNode before calling work done. Runs six skills in a fixed order (break-ui, fix-layout-shift, mobile-native, review-animations, react-doctor, design-engineer review), applies each one's fixes before starting the next, then splits any source file over 300 lines. Use only when the user types /vitnode-finish-work.
disable-model-invocation: true
---

# VitNode finish work

Run these six skills on the app, **in this order**, then split large files
(step 7). Each step must finish, with its fixes applied and verified, before
the next one starts. Later steps review the code the earlier steps changed,
so the order matters.

| # | Skill to invoke | What it covers |
|---|-----------------|----------------|
| 1 | `emil-break-ui` | Worst-case data: long, missing, huge, empty, non-Latin content |
| 2 | `emil-fix-layout-shift` | Content that jumps on load or after interaction |
| 3 | `emil-mobile-native` | Making the web app feel native on a phone |
| 4 | `review-animations` | Motion and animation code held to a high craft bar |
| 5 | `react-doctor` | React lint, accessibility, bundle size, architecture |
| 6 | `emil-ui-review` | Final review the way a design engineer would do it |
| 7 | *(no skill)* | Split every source file over 300 lines; see below |

`react-doctor` ships in this repo (`.agents/skills`). The others come from
aiforui.dev and the user's own skills; if one isn't installed, see "If a
skill is missing" below.

## Scope

Unless the user names a narrower scope, work on what the current branch
changed against `canary` (`git diff --name-only origin/canary...HEAD` plus
uncommitted changes), and the screens those files render: in `apps/web`,
`packages/vitnode`, and `plugins/*`. With no changes, ask which screens or
packages to cover instead of sweeping the whole monorepo.

## Before step 1

1. Follow `AGENTS.md`. Its UI rules, loading/error-state rules and
   conventions override generic advice from any of the six skills; when a
   skill's fix would break one of them, apply the fix the `AGENTS.md` way or
   skip it and say why.
2. Get the app running so the skills can look at real screens:

   ```bash
   bun install
   bun run docker:dev
   bun run db:migrate
   bun run dev
   ```

   The web app is on `http://localhost:3000`, the AdminCP at `/admin`. Sign
   in with the seeded admin `test@test.com` / `Test123!`. If Docker or the
   database isn't available, say so and run the steps on code alone.
3. Record the baseline: `bun run lint` and `bun run test`. Note anything
   that already fails, so later failures aren't blamed on the fixes.

## For each step

1. **Invoke the skill** with the Skill tool, scoped as above. Follow its own
   instructions fully, including any browser or device checks it asks for.
2. **Apply every fix it finds** that a code change can make. Don't just list
   them. Fix the cause, not the symptom. Keep each file you touch within the
   file size limit below: put new code in a new module instead of growing a
   file past 300 lines.
3. **Verify** before moving on:
   - `bun run lint:fix`, then `bun run lint`: no errors.
   - `bun run test` (or a single file with
     `cd packages/vitnode && bunx vitest run --project unit <file>`).
   - After changing `@vitnode/core` exports or a plugin the app consumes,
     `bun run build:plugins`; after `packages/api/scripts/**`,
     `bun run build:scripts`.
   - A fix that breaks lint, tests or the build, or a check that passed in
     the baseline, isn't done: fix it or revert it.
4. **Note** what was found, what was fixed (files touched), and what was
   left and why (needs a real device, a design decision, or the user).
5. Only then start the next step.

### If a skill is missing

If a skill can't be invoked (not installed, or it fails), say so, skip only
that step, and carry on with the rest. Never pretend a step ran. The
aiforui.dev skills install with
`npx @aiforui/install@latest --token=<token> --global`.

## File size limit

No source file should be longer than **300 lines**; aim for 200 or fewer.

- **Counts:** code and styles the repo owns (`.ts`, `.tsx`, `.js`, `.jsx`,
  `.mts`, `.css`), blank lines and comments included.
- **Doesn't count:** generated files (`*.gen.ts`, `*.gen.d.ts`,
  `routeTree.gen.ts`: change the source and regenerate instead), lockfiles,
  `node_modules`, build output (`dist`, `.output`, `.nitro`,
  `.tanstack`), Drizzle migrations, locale JSON, MDX docs, snapshots and
  test fixtures. Leave those alone.

### Step 7: split large files

After step 6, list every counted file in scope that is over 300 lines.
The monorepo already has hundreds of files over the limit, so only split
files this branch changed (or the scope the user named), never the whole
repo:

```bash
{ git diff --name-only origin/canary...HEAD; git diff --name-only HEAD; git ls-files --others --exclude-standard; } \
  | sort -u | grep -E '^(apps|packages|plugins)/.*\.(ts|tsx|js|jsx|mts|css)$' \
  | grep -vE '\.gen\.(d\.)?ts$|/migrations/|/dist/' \
  | while read -r f; do [ -f "$f" ] && wc -l "$f"; done | sort -rn | awk '$1>300'
```

For each one:

1. Split it along real seams: one component per file, hooks into
   `use-*.ts`, helpers and constants into their own modules, types into
   `types.ts`, subcomponents into a folder next to the parent. Never cut a
   file at an arbitrary line just to hit the number.
2. Move code without changing behavior. Update every import. Keep public
   exports working: if the file is a `package.json` `exports` entry or other
   packages import it, re-export from the original path. Keep the
   `@vitnode/core` → `@vitnode/api` dependency direction, and keep
   `*.server.ts` code in server-only files.
3. Rerun the step's checks (`lint:fix`, `lint`, `test`, plus
   `build:plugins` when exports moved) after each file.
4. If a file can't be split sensibly (one long table, a single switch the
   framework needs), leave it and say why in the report.

Repeat the line count at the end; the report lists any file still over 300.

## Rules

- Keep the order. Don't run steps in parallel or batch their fixes together.
- Don't commit or push unless the user asked for it. Before any commit,
  `bun run lint:fix` must leave `bun run lint` clean.
- Don't restyle or redesign beyond what a step's findings call for.
- Don't add tests while fixing; per `AGENTS.md`, regression tests come in a
  separate session after the work is done.

## Final report

End with one short section per step:

- **Step N, skill name:** issues found → fixed (files) / left open (why)

Then the final lint, test and build status, the files split in step 7 (old
line count → new files), any file still over 300 lines and why, and a short
list of anything that needs a human or a real device.
