# VitNode HR

Install the API and frontend together. Register `hrApiPlugin()` from
`@vitnode/hr/config.api` in each API configuration, register `hrPlugin()` from
`@vitnode/hr/config` in the web configuration, and import
`@vitnode/hr/styles.css` in the application stylesheet. Generate and migrate
the database after building the plugin. The example app includes all four steps.

## Run a pilot

1. On a private installation grant **Manage all HR teams, accounts and policies** only to trusted HR administrators. Open **/admin/hr**, create a ward or office, and check its required staffing, shift definitions and local time zone.
2. In **Employees** create a record with a unique payroll number. Import simple UTF-8 semicolon-separated rows without a header (`RN-101;Anna Nowak;RN`) in batches of at most 500. No account is necessary. To link a member, verify identity before recording the account ID. New account creation also requires the Core create-user permission. Save the link after the account is created. The member must complete any email verification required by Core. Removing the link revokes access to this record.
3. Grant one linked employee management of the team. A deputy receives access for an inclusive date interval. The team workspace uses a normal member session. A manager can see absence details and staffing needs in their own team. Give authority only to employees permitted to handle those records.
4. Set allowances in **Balance** or configure defaults in **Settings**. Select the strict deadline for a threshold to reject late planned leave, or allow late exceptions for manual review. Annual leave starts at zero hours. An adjustment is a signed amount in the selected pool’s units for the selected year. Record carry-over as an adjustment. A linked employee uses primary and secondary role IDs. An offline employee uses the role IDs entered by HR. Empty role and team lists allow all. The HR administrator can review across teams but cannot decide their own request.
5. Open **/hr/team**, then **Roster**. Assign a shift or cycle, or preview a proposal. Manually entered assignments stay fixed. Review gaps, hours and skills before publishing. Changes in a draft stay private. Select **Show published** to print the current version. Use the browser print dialog for landscape A4 or A3.
6. Open **/hr** as a linked employee. Review and acknowledge shifts, add preferences before the cutoff, submit requests and respond to cover invitations. The team can see the published roster and unavailable cells. Private reasons and balances stay out of the team grid.
7. For absence cover, select **Cover & swaps**, invite a colleague and wait for acceptance. For a colleague without an account, call them and record their answer in the team workspace. Phone decisions are logged separately. A supervisor must confirm before the published assignments change. If no one is available, use the organisation’s escalation procedure.
8. Record actual minutes, export the timesheet and close the month. An HR administrator can reopen it with a reason.

## Operating assumptions

- One installation has one HR time zone, a shared parking inventory and one benefit programme with multiple options. Zero parking capacity and an empty option list disable enrolment. Alternative work locations are off-site. A single employee cannot book overlapping parking dates, including overnight stays.
- The roster is organised by shift start date. Leave must start in the selected month, within one calendar year and span at most 92 days. Split a longer request. If the roster has not been published, the estimate uses calendar days times daily minutes. Reconcile estimates against published assignments. Hour-based force majeure reserves hours but flags the associated shift for manual coverage review.
- A supervisor checks the plan before publication. The generator is a greedy heuristic with three priorities, without a guarantee of optimality. Weekly rest uses Monday through Sunday. The report estimates a weekday target from FTE and team holidays. It does not calculate payroll or certify compliance. Review collective agreements, medical duty rules, holidays, exceptions and record retention with the employer before using real data.
- Configure an email provider, the Core notification queue and a working cron driver. The API checks deadlines at write time. Hourly reminders and benefit renewal depend on cron. No delivery channel is an emergency paging service. Use phone escalation when attendance is uncertain.
- Changes use one installation revision and a PostgreSQL transaction lock. A stale change is refused. Monthly records contain the drafts, published shifts, offers and bookings. Schedule administrators can review the latest audit entries. The database contains sensitive snapshots. Restrict database and backup access and define a retention policy before production use.
