# Academic calendar and personal planner

University IT owns the reminder schedule and release credentials. The PG Coordinator manages official events in the dashboard. Follow the [release guide](GATED_SUPABASE_RELEASE.md) for calendar migrations. The preliminary audit below predates implementation.

## Preliminary audit

Reviewed the attached checkout at e4866e7 on 12 December 2026, before implementation. The original ai-assistant branch matched origin/ai-assistant. Its generated next-env.d.ts change belongs to the original checkout. Main has different dashboard and Help Center code.

1. **System** Next.js 16 App Router, React 19, TypeScript, Tailwind and CSS modules, Prisma 5 and PostgreSQL. Firebase resolves an active database account and checks the role claim. Students, supervisors, examiners, administrators (PG coordinators) and HODs have separate workflow routes. The department permission matrix and actual assignment tables govern academic visibility.
2. **Existing features** Registration records provide start and expected completion. Programme rules already create fixed progress milestones. Submissions and reviews record history, ethics has validity dates, viva scheduling updates a unique thesis row, correction orders have optional due dates, and completion and graduation have actual dates. Applications have pre-admission assignments. Public revision tokens expire for access control, so their expiry is excluded. No course timetable, assessment, lecture, meeting schedule or general-purpose calendar exists.
3. **Reuse** Use the Messages page's shared dashboard frame, account appearance and session handling, withAuth, secureFetch, serializable transactions, messaging eligibility and member management flags, the notification inbox, lifecycle audit records, Radix dialogs and Lucide icons. Respect the local Inter typography, maroon and gold branding, dark palette, motion preference and responsive rail.
4. **Gaps** Personal storage, repeat rules, per-occurrence completion, scoped official events and minute-level delivery are missing. Student programmes and study modes exist. Departments are nullable staff profile text, with no authoritative department membership for students. Cohorts are messaging groups. There is no course roster.
5. **Architecture** Project dated academic facts at read time, keyed by source and ID. Store only user-authored series, task state and reminder choices. Restrict source queries by identity, dates, exact assignments and current group eligibility. Use a separate authenticated tick for reminders. Daily maintenance cannot provide minute precision.
6. **Conflicts** The email outbox and delivery logs have operational admin views. Keep personal content out of both. Avoid a second group directory, duplicate viva announcements and hardcoded programme dates. Coordinate additive Prisma changes and the common navigation with parallel feature branches.
7. **Placement** A shared /dashboard/calendar entry after Overview works in the collapsed rail and mobile drawer. The header already holds session controls, help and messages. Preserve dashboard summaries and action queues. Give the calendar its own date navigation, compact focused-day panel, task list and accessible editor.

## Operating the planner

Open Calendar after Overview in the dashboard rail or mobile drawer. Month and Week show a selected-day schedule and unscheduled tasks. Compact screens use source dots and the schedule below the grid. Day, Agenda, Upcoming and Tasks show lists. Search and filters apply to the displayed period. Agenda and Upcoming page through 30 days. Tasks shows the preceding 30 days and the next 60 including the selected date, plus undated tasks. Use previous and next for earlier or later work. Lists reveal 50 items at a time.

Create a private entry with New event or New task. Invite people explicitly when creating an event. Sharing scope and group identity are fixed after creation. Change the named recipients within that scope by editing. Invitees have read access and can choose a personal reminder. There is no RSVP workflow. Drag an open, non-repeating private item onto another date, or use Edit to change the timing. Open a task to save individual subtask checks, complete it, or reopen it. The task checkbox is a shortcut. Use the Audience control to publish. The administrator's Published list includes their own institutional events even when they are outside the target audience.

### Role and permission matrix

All five roles can manage their own private items, explicitly invite people, see current group events as eligible members and receive targeted events. Only active staff group owners or designated managers can manage events for that group. Scope is checked on the server on every request and at delivery.

| Role | Academic access | Publishing |
| --- | --- | --- |
| Student | Own linked, non-archived record | Private and invitations |
| Supervisor | Effective student assignments and pending proposed-supervisor application work | Also managed groups |
| Examiner | Own proposal assignments, accepted and unended thesis assignments, corrections requiring the exact originating version | Also managed groups |
| Administrator | Department-wide operating records | Also managed groups and official events for everyone, selected roles including all students, active MPhil or PhD programmes, or named users |
| HOD | Department oversight and academic decisions | Also managed groups |

Neither HOD nor administrator has a private-calendar override. Each institutional publisher can change their own official events. Selecting an audience grants read access, never academic workflow mutation. Programme eligibility uses active or under-review non-archived student records. Cohort, supervision and committee membership uses the messaging system's live predicate. Staff department text is not treated as an enrolment directory.

### Data sources and dates

- The academic projection queries registration and expected completion, progress milestones, report submissions and returns, proposal versions and reviewer assignments, ethics declaration, confirmation and expiry, thesis readiness and submissions, accepted examiner work, viva schedule, corrections, completion and graduation. It uses enrolment fields only when a registration is absent. Targets and recorded events are distinct from enforceable deadlines. No invented presentation, meeting, course, thesis or registration deadlines are assigned.
- Keys such as `progress:<id>` and `viva:<id>` remain stable on reschedule. The planner revalidates on focus and every 30 seconds while open. Academic links enter the relevant role workspace, which applies its own checks. Approved, waived, submitted, returned and past-due states derive from the records. A viva with no outcome stays open. The source has no independent cancellation state for vivas.
- `calendar_items` stores one authored series, UTC instants, IANA zone, audience, task category, checklist, revision and next dispatch time. `calendar_progress` stores checks by series and local date (empty key for non-repeating tasks). `calendar_watches` stores per-user reminder preferences and last observed times. The migrations enable row-level security without browser policies. Use the same trusted server database role as messaging, with no client database grants.
- The owner and request UUID identify retried creates. Revisions protect concurrent edits. Event, official/group audit and in-app notifications commit together. The shared visibility predicate drives both read and delivery. The existing inbox stores delivered notices as historical snapshots. Revocation blocks further access and delivery. It does not retract earlier notifications.
- Times display in the browser zone. An edit preserves the original zone. Date-only items retain their civil dates across time zones, with an exclusive midnight end and reminder anchored to the originating zone. Timed tasks use a single due instant. Recurrence follows local start time and elapsed duration. Invalid local times are rejected on entry, repeated times use the first occurrence, and future DST gaps advance to a valid time. Nonexistent month days are skipped. Repeat-until is inclusive. Editing or deleting a series affects all occurrences. Task progress remains keyed to its original day. After recording progress, start a new task to change repeat frequency.
- Daily reminders use the same in-app channel as meetings. There is no calendar email, push, or direct binary upload. Use HTTPS resource links. Dates and reminders are limited to the ranges in `src/lib/calendar/schemas.ts`.

### API and integration contracts

Calendar endpoints require an existing authenticated session or bearer token and `x-calendar-viewer` matching the active database user ID. Cookie mutations require same-origin CSRF headers from `secureFetch`. Responses are private and non-cacheable.

| Endpoint | Contract |
| --- | --- |
| GET /api/calendar | Query `from`, `to` (inclusive ISO dates, at most 93 days), `zone` (IANA), optional `published=yes` for the creator's institutional management list. Returns `CalendarPage` with entries and manageable groups. |
| POST /api/calendar | JSON discriminated by `action`. Create with `requestId` and `draft`. Update with `id`, `revision` and `draft`. Delete with `id` and `revision`. Progress adds `day`, `done` and `checked` subtask IDs. Watch takes a scoped `key` and `minutes`, with null to remove or revert to the organiser setting. Returns the ID. Invalid input, failed authorization, missing access, stale edits and unavailable service return 400, 401/403, 404, 409 and 503 respectively. |
| POST /api/cron/calendar | Server-only bearer endpoint with the existing CRON_SECRET. Returns counts and a backlog flag. Retry failed ticks. |
| GET /api/notifications | Existing inbox now includes actionUrl. The bell renders only a validated internal calendar date link and refreshes when opened. |

Future announcement publishers can retain a stable UUID for each announcement and use `create` as the authorized administrator, retaining the returned item ID and revision for changes. Resolve current visibility through the calendar API before displaying linked details. Link to `/dashboard/calendar?date=YYYY-MM-DD`. Never trust an audience sent by a public post or implement cross-user publication with a service-account bypass. Future workspace resources should supply a durable, authenticated HTTPS page in `draft.link` and authorize downloads independently. Avoid expiring storage signatures and private metadata in titles. Use the notification inbox with an independent deduplication namespace for unrelated notices. Calendar events already notify their audience. Neither future module is required.

### Deployment

1. Use the project's pinned Node 24 toolchain and dependency lockfile. Review both additive migrations (`20261212140000_calendar_planner` and `20261212173000_calendar_task_categories`) with the normal migration gate in [CI and migration gates](CI_AND_MIGRATION_GATES.md). Run `npm run prisma:migrate:check` and `npm run prisma:validate`. Rehearse on a copy and use the approved `npm run prisma:migrate:deploy` pipeline. Twelve historical migrations are already flagged by the project. No production database was changed.
2. Regenerate Prisma and build with the normal application environment using `npm run build`. Existing Firebase, app session, PostgreSQL and notification settings apply. No new runtime package is needed.
3. Provide the application origin as APP_BASE_URL and the same CRON_SECRET (at least 32 bytes) to a supervised Node process running `node scripts/calendar-reminders.mjs`. Alternatively schedule `node scripts/calendar-reminders.mjs --once` every minute in a trusted scheduler. Supply environment variables to the process directly. Use HTTPS outside loopback. The daily maintenance schedule is unchanged. No browser needs to be open. Without a configured process or scheduler, timed delivery will not run.
4. Check the worker's count and error logs. Each tick picks up to 500 due series, drains backlogs, and checks current watchers in user batches. Stable per-recipient keys prevent duplicate delivery. Missed alarms older than 24 hours are skipped. Verify throughput at the intended institution size, particularly for large audiences and many watched records. The server clock and scheduler cadence determine delivery precision.

### Parallel-development boundaries

The shared edits are the additive Prisma models, relations and date indexes, one navigation entry in the dashboard role layout, notification response and menu deep-link support, and the active examiner filter for existing viva notices. Keep both branches' schema additions and regenerate Prisma after integrating. Preserve independent navigation entries and notification fields from parallel branches. Calendar CSS is locally scoped. Global tokens, package manifests, messaging membership, dashboard summaries and vercel.json are unchanged.

### Verification on 12 December 2026

The production build ran on loopback with PostgreSQL 18 and Firebase Auth Emulator accounts for all roles. No external mail, hosted authentication, production migrations, remote branches or real users were involved.

| Check | Result |
| --- | --- |
| Prisma validation and migration policy | Passed. The existing SetNull relationship warning and historical migration review flags remain. Both calendar migrations applied in two disposable local databases. |
| TypeScript, ESLint and Next.js production build | Passed with the repository commands |
| Vitest with isolated TEST_DATABASE_URL | 586 passed across 138 files, including 13 planner-specific tests |
| Calendar Playwright journeys | 7 passed. All five roles managed private tasks. Additional journeys exercised drag, search, cancellation, deletion, empty results, error recovery and compact views. |
| Existing dashboard accessibility journeys | 8 passed, including all five role dashboards, representative pages and keyboard navigation |
| Existing non-external browser suite | 25 passed. Password recovery skipped because it was disabled in the preview. |
| Timed delivery through the running application | Synthetic examiner task created by authenticated API. Unauthorized cron call denied. No early delivery, one persisted notice at the due minute and zero additional deliveries on replay. |
| Visual and accessibility checks | Chrome desktop, tablet and phone layouts, light and dark. Axe WCAG A and AA scans on representative calendar views and forms returned no violations. CSS zoom and equivalent viewport widths at 50%, 67%, 80%, 90%, 100%, 110%, 125%, 150%, 175% and 200% showed no horizontal document overflow. These were automated approximations of browser zoom. |

The isolated test suite requires a local database named with a test or ci segment in TEST_DATABASE_URL. The calendar browser journeys use the repository's external test account file and PGLMS_E2E_AUTH_EMULATOR_ORIGIN on loopback. Run them with `npx playwright test tests/e2e/calendar.spec.ts` against the configured local application. Cross-browser, production-load, disaster-recovery and hosted scheduler checks remain deployment work.

### Screenshots

These captures use synthetic academic and personal records.

- [Month and focused day](calendar-screens/month.png)
- [Week](calendar-screens/week.png)
- [Tasks and overdue work](calendar-screens/tasks.png)
- [Official role targeting](calendar-screens/admin.png)
- [Tablet in dark mode](calendar-screens/tablet.png)
- [Mobile in dark mode](calendar-screens/mobile.png)
- [Mobile agenda](calendar-screens/agenda.png)

### Branch and review

The implementation began in an isolated checkout at `e4866e7`. For integration, the eight calendar commits were replayed onto `main` at `710ab53` for `feature/calendar-personal-planner`. This keeps the existing AI assistant and Help Center on `main`. The verification table above covers the original implementation checkout.

- `4fe952b` Define calendar storage, scoped audiences and timezone-aware recurrence
- `4b32056` Project role-scoped lifecycle dates from current academic records
- `46b88ec` Enforce calendar audiences, invitations, private tasks and versioned event management
- `bfe9abc` Schedule deduplicated in-app reminders and revalidate academic and group recipients
- `b86a18c` Integrate responsive calendar views, accessible editing and planner navigation for all roles
- `e96a042` Allow private reminder overrides on eligible shared occurrences
- `edd253f` Prioritize academic dates, filter task categories and verify browser workflows
- `8d6863f` Document calendar permissions, scheduler deployment and verified interfaces

### Changed files

- `docs/operations/CALENDAR.md`
- `prisma/migrations/20261212140000_calendar_planner/migration.sql`
- `prisma/migrations/20261212173000_calendar_task_categories/migration.sql`
- `prisma/schema.prisma`
- `scripts/calendar-reminders.mjs`
- `src/app/api/calendar/route.ts`
- `src/app/api/cron/calendar/route.ts`
- `src/app/api/notifications/route.ts`
- `src/app/dashboard/calendar/page.tsx`
- `src/components/calendar/dates.ts`
- `src/components/calendar/details.tsx`
- `src/components/calendar/editor.tsx`
- `src/components/calendar/planner.module.css`
- `src/components/calendar/planner.tsx`
- `src/components/dashboard/dashboard-notifications-menu.tsx`
- `src/components/dashboard/dashboard-role-layout.tsx`
- `src/lib/calendar/academic.ts`
- `src/lib/calendar/access.ts`
- `src/lib/calendar/contract.ts`
- `src/lib/calendar/mutate.ts`
- `src/lib/calendar/notices.ts`
- `src/lib/calendar/read.ts`
- `src/lib/calendar/schemas.ts`
- `src/lib/calendar/shared.ts`
- `src/lib/calendar/time.ts`
- `src/lib/calendar/worker.ts`
- `src/lib/vivas.ts`
- `tests/e2e/calendar.spec.ts`
- `tests/integration/calendar-academic.test.ts`
- `tests/integration/calendar.test.ts`
- `tests/unit/calendar.test.ts`
- `tests/unit/dashboard-notifications-menu.dom.test.tsx`
- `docs/operations/calendar-screens/` contains the seven screenshots listed above.
