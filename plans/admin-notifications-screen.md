# AdminCP notifications screen

## Decision (2026-11-30, from /admin/proto/notifications)

- Location: **AdminCP → Users → Notifications** (`/admin/core/users/notifications`), moved from System. It configures what members receive, so it sits with the other member-facing settings (roles, reactions).
- Direction: keep today's layout (page title + Settings sheet, paused alert, notification types accordion grouped by plugin).
- Remove the **Activity** section (four stat tiles with sparklines and the 24h/7d/30d range). The screen is for deciding what members get, not for monitoring.
- Drop the "Notification types" heading and its description; the type list follows the page title directly. Staff without "Can edit" still see the read-only note above the list.
- **Reset all members to defaults** moves into the page header next to **Settings**, as a `ghost` button so the outline **Settings** stays the primary action.
- The admin `GET /stats` endpoint (`models/notifications/stats.ts`, its route and test) is removed with the section; nothing else read it.
- **Send a test email to me** is removed from the Settings sheet together with `POST /test-email`, the `"test"` delivery mode and the overview's `email.adapterConfigured`. Email is tested from **Debug Panel → Services**, which sends through the real email queue.
- **Reset everyone's notification preferences?** uses the compact confirmation layout (icon tile, `size="sm"`), like the other irreversible confirms.

## Rejected

- **Overview** (AI-overview parity: metric picker driving one 260px area chart, status line, types as a compact table opening a Sheet editor). Consistent with AI overview, but it doubled down on monitoring the screen doesn't need, and moved type editing out of place into a sheet.
- **Pipeline** (health first: status banner with scheduler/queue/oldest-waiting vitals, animated delivered/skipped/failed split bar, stacked outcome columns, types as an inline Select matrix). Strongest during an incident, but the heaviest page on a normal day, and the matrix scrolls sideways on phones.
- **Workspace** (tabs: Activity / Types / Maintenance; outcome lines with legend toggles, searchable type cards with one-tap channel toggles, settings inline). Scales to many plugins, but splits health from types across tabs and is the biggest departure from the current page.
- Charts in general: with low or zero volume (most self-hosted sites) the Activity tiles render as flat lines, which is what made the page read as outdated. Removing them fixed that more cleanly than any chart treatment.
