# PGSMS user profile, account settings and personalization

29 November 2026

## 1. Executive summary

PGSMS now has a shared My Account area for Administrator, Student, Supervisor, Examiner and Head of Department. The implementation adds private customization while continuing to read official identity and academic context from the existing records. It reuses the dashboard shell, theme, motion and design tokens. Private profile pictures, password change and recovery are enabled in the local configuration. Hosted deployment requires environment-specific configuration. [Discovery audit](../output/profile-account-audit/REPORT.md)

## 2. Implemented features

- Header account popover with preferred or official name, email, role, initials or private picture, and links to My Account, Appearance and Security.
- Overview, Personal profile, Institutional information, Appearance, Application preferences, Notifications, and Security and privacy. Each has a distinct internal route.
- Preferred name editing and clearing. Photo preview, zoom and positioning, upload, replacement and removal when the separate private storage bucket is configured.
- Light, Dark and System. Motion enabled, Reduced motion and System. Role-validated landing page, saved desktop sidebar state and preference reset.
- Configurable Firebase-backed password change and recovery. Sign-out clears application and Firebase client sessions and restores the browser's signed-out appearance.
- Read-only delivery policy per role. Existing bell, mandatory delivery and outbox behavior continue through their current paths.

## 3. Role-specific feature matrix

| Role | Institutional information | Additional landing options |
| --- | --- | --- |
| Administrator (PG Coordinator) | Official role and optional department. Existing Manage Users remains an independent workflow. | Manage Users, Applications, Department progress |
| Student | Programme, study mode, enrolment, expected completion, academic and registration status, and applicable Supervisor names. Archived academic records are omitted. | Academic progress, Progress reports, Documents |
| Supervisor | Department and specialization. Own profile is separate from the assigned Student Profile. | Assigned students, Progress reports, Thesis readiness |
| Examiner | Department and specialization. The account payload excludes exam reports, assignments, and decisions. | Assigned proposals, Assigned vivas, Correction reviews |
| Head of Department | Department and the department decision role. Approval authority remains in the existing workflows. | Admission decisions, Department progress, Examination decisions |

All roles also have Dashboard overview as a valid destination and receive the same private customization controls.

## 4. Account architecture

A single dynamic route at `/dashboard/account/[[...section]]` verifies the app session before rendering private data. It selects the current role and calls the account service without calling the role summary service. The service selects a minimal account projection and reads precisely one role context. The authenticated subject uses `User.id` internally. API consumers receive no user, provider, or institutional record identifiers. The shared header continues to support the existing identity API during a rollout. [Account route](../src/app/dashboard/account/%5B%5B...section%5D%5D/page.tsx) · [Service](../src/lib/account/service.ts) · [Header popover](../src/components/profile-dropdown.tsx)

## 5. UI and interaction decisions

The existing account popover opens on activation and contains ordinary section links. Base UI handles focus and collision behavior. Sign-out stays in its existing header position. My Account uses a narrow settings column at large widths and a wrapping link grid at smaller widths. Institutional details use a definition list and omit missing fields. Name changes use explicit Save and discard confirmation. The theme choices use preview swatches drawn from the existing background and foreground tokens. Independent preferences save on selection and roll back visual appearance if a save fails. Crop positioning and zoom are keyboard-operable range controls. [Account components](../src/components/account)

## 6. Database schema

| Data | Ownership and constraints |
| --- | --- |
| `account_settings` | One row per `User.id`, with optional preferred name, validated theme and motion enums, allowed landing path, sidebar preference, and update timestamp. Missing rows use defaults. |
| `account_avatars` | Opaque operation key, owner reference, staged/active/retired state, size and creation time. Indexed by owner/state and state/creation time. Partial unique index allows one active photo per owner. Ownership and lifecycle are enforced by service transactions. |

Identity, academic and role data remain in their existing tables. Recovery reuses the existing rate-limit table with separate HMAC namespaces. [Prisma schema](../prisma/schema.prisma)

## 7. Migration

`20261129120000_add_private_account_settings` creates new types, tables, constraints and indexes. It adds no backfill and includes no destructive statements. All 17 historical migrations and the new migration were applied to fresh and populated disposable PGlite PostgreSQL databases. The populated case retained five fixture identities, activated a replacement image and enforced active-avatar uniqueness and owner foreign keys. The policy check passed with the existing 11 recorded blockers when run against canonical Git bytes. The Windows checkout has CRLF working copies of historical SQL files that fail the byte-based guard. Deploy from a canonical LF checkout using the repository's reviewed migration procedure. [Migration SQL](../prisma/migrations/20261129120000_add_private_account_settings/migration.sql) · [Migration gates](./operations/CI_AND_MIGRATION_GATES.md)

The approved migration was applied to the configured Supabase database. The post-deployment check confirmed both account tables, three enum types, both owner foreign keys and the unique active-avatar index. The migration ledger had no pending entries.

## 8. API inventory

| Endpoint | Behavior |
| --- | --- |
| `GET /api/account` | Private account snapshot and role context. |
| `GET /api/account/identity` | Minimal identity for shared chrome. |
| `PATCH /api/account/profile` | Strict preferred-name update or clearing. |
| `GET/PATCH/DELETE /api/account/preferences` | Read, partial update and reset of account preferences. |
| `GET/POST/PUT/DELETE /api/account/avatar` | Read current owner picture, stage a cropped image, activate the owner's stage and remove the active picture. |
| `POST /api/auth/recovery` | Origin-checked, throttled recovery request with a generic response. |
| `POST/PATCH/DELETE /api/auth/session` | Initializes, refreshes and clears the account appearance mirror along with the session. The sign-in response can include a validated landing page. |

The account API uses the existing session and CSRF mechanisms, browser cookie auth, strict mutation schemas, and private no-store responses. The existing `GET /api/auth/me` contract and `uid` semantics are intact. [Account handlers](../src/app/api/account) · [Recovery handler](../src/app/api/auth/recovery/route.ts)

## 9. Authentication and security

The account route requires a valid active session with matching role. Older sessions created before the appearance marker was introduced sign in once when entering My Account. The marker coordinates browser presentation and grants no access. Activity refresh extends inactivity only and does not reissue the auth cookie. Sign-out clears app cookies and Firebase client state. Another tab with an open dashboard reloads on a session-change signal.

With provider verification enabled, password change compares the Firebase client identity to the account address, validates the configured Firebase password policy, reauthenticates the current credential and invokes Firebase to change it. The browser then signs out. The app never sends password form values to its own routes. Recovery uses the configured origin for the continuation and the Firebase-hosted reset handler, including its expired-link experience. Eligible delivery begins after the generic response and uses normalized-address and source rate limits. Provider error details and reset links stay out of application logs. [Firebase user management](https://firebase.google.com/docs/auth/web/manage-users) · [Firebase sessions](https://firebase.google.com/docs/auth/admin/manage-sessions)

## 10. Privacy and permissions

| Data or operation | Read | Write |
| --- | --- | --- |
| Preferred name and profile photo | Self only | Self through validated profile and photo endpoints |
| Appearance, landing page and sidebar | Self only | Self through the validated preferences endpoint |
| Email and official identity | Self in My Account. Existing authorized projections elsewhere. | Existing institutional correction process |
| Programme, registrations, assignments and staff context | Authorized read-only self projection in My Account | Existing academic and administrative workflows |
| Roles, activation and academic authority | Own role label. Other access follows existing authorization. | Existing authorized provisioning and lifecycle operations |
| Password and recovery | Additional controls when configured. Provider hosts credential material. | Firebase reauthentication or verified provider recovery |
| Delivery categories | Self can see policy and read own bell notifications. | Existing delivery policy and channels |

The public Supervisor selector still uses official identity and its original fields. No profile photo or preferred name is added to a public directory.

## 11. Profile media storage

Configure a separate private Supabase bucket. The service checks privacy before staging or delivery and never publishes a storage URL. Uploads are bounded to 4 MiB, 4,096 pixels per edge and 12 megapixels. The byte cap fits the standard Vercel function request body limit. Sharp checks the signature, decodes supported still raster images, applies orientation and the crop, and re-encodes them as 128 px and 384 px WebP without metadata. Only derivatives are stored. The staging/finalize split gives cancellation an explicit boundary. Replacements and removal retire the asset, and maintenance retries failed retirement and collects hour-old stages. [Image processor](../src/lib/account/avatar-image.ts) · [Storage lifecycle](../src/lib/account/avatar-storage.ts) · [Vercel body limits](https://vercel.com/docs/functions/limitations#request-body-size)

The local application is configured to use the private `pgsms-profile-avatars` bucket. A live storage check uploaded and retrieved both WebP sizes, verified that anonymous reads were denied, and confirmed removal of both synthetic objects.

## 12. Preference synchronization

The database is authoritative for authenticated settings. A short-lived presentation cookie is matched against a random sign-in marker. The existing pre-paint scripts and live theme/motion listeners use it before signed-out storage or OS defaults. Explicit System follows OS changes. Same-origin storage events carry only an update signal. They synchronize tabs, with authoritative refresh after saves and on session activity. Separate sign-ins get different markers. Tabs with delayed responses from a previous sign-in cannot apply that account's appearance under a newer marker. Per-field writes preserve unrelated values. Concurrent writes to the same field resolve to the last database write. [Presentation model](../src/lib/account/appearance.ts) · [Preference client](../src/lib/account/client.ts)

While the account migration is pending, My Account still reads official information through the existing user and role records. Database-backed editing is unavailable in this state. If an appearance save fails temporarily, the browser keeps the requested choice for the active sign-in and shows that account sync is unavailable. A successful account save clears the corresponding browser override.

## 13. New files

| Area | Added paths |
| --- | --- |
| Account UI | `src/components/account/account-avatar.tsx`, `account-frame.tsx`, `account-notifications.tsx`, `account-preferences.tsx`, `account-security.tsx`, `avatar-editor.tsx`, `personal-profile.tsx` |
| Domain | `src/lib/account/appearance.ts`, `appearance-response.ts`, `avatar-crop.ts`, `avatar-image.ts`, `avatar-storage.ts`, `client.ts`, `http.ts`, `model.ts`, `recovery.ts`, `schemas.ts`, `service.ts` |
| Routes | `src/app/dashboard/account/[[...section]]/page.tsx`, account API handlers, `src/app/api/auth/recovery/route.ts` |
| Recovery | `src/components/auth/password-recovery.tsx` |
| Schema, tests and report | Additive migration, account-focused unit, integration and external E2E suites, and this report. |

## 14. Existing files modified

`prisma/schema.prisma`, `.env.example`, `package.json`, and `package-lock.json` carry the feature configuration and models. Integration edits are in the dashboard shell and CSS, sidebar provider, header profile popover, appearance scripts and toggles, login form/page, session activity tracker, logout and auth/session route. The existing storage client, request-security helper and maintenance route supply shared primitives. The dashboard shell test was updated to use the current identity DTO. Changes already present in this working tree were retained.

## 15. Dependencies

Sharp 0.35.5 is now a declared runtime dependency. It was already installed transitively through Next.js at the same version. It provides bounded raster decoding and derivative generation. PGlite 0.6.1 was downloaded into a disposable test directory and is outside the application manifest and lockfile.

## 16. Test cases executed

Focused and repository Vitest coverage includes cookie/role authorization, disabled accounts, CSRF, strict field allowlists, role-specific projection, preference defaults and reset, private bucket enforcement, owned avatar replacement, retirement retry, image type/size/dimension handling, crop, orientation stripping, non-enumerating recovery, throttling, sanitized background failure and existing workflow suites. Chromium checks exercised anonymous account-route rejection and the actual components with synthetic role data. Database checks used disposable PostgreSQL fixtures.

## 17. Test results

Vitest passed 439 tests across 116 files. One existing test was skipped because `TEST_DATABASE_URL` was unavailable. The optimized Next.js production build compiled and generated its routes with placeholder frontend configuration. ESLint, TypeScript, Prisma schema validation, isolated Prisma client generation and the diff check passed. Fresh and populated database migrations and canonical baseline hashes passed.

The follow-up production build passed against disposable PostgreSQL. The regression suite passed 445 tests with the separately configured database test skipped. The account browser suite passed all 13 tests in installed Chrome.

## 18. Role-by-role verification

| Order | Role | Verified evidence |
| --- | --- | --- |
| 1 | Administrator | Owner-scoped handler fixture, institutional projection, account UI, profile popover and representative preference/profile interactions. |
| 2 | Student | Owner-scoped handler fixture, academic projection, role destinations and shared account UI. |
| 3 | Supervisor | Owner-scoped handler fixture, staff projection, role destinations and shared account UI. |
| 4 | Examiner | Owner-scoped handler fixture, staff projection, role destinations and shared account UI. |
| 5 | HOD | Owner-scoped handler fixture, institutional projection, role destinations and shared account UI. |

The follow-up used five temporary Firebase identities and disposable PostgreSQL. It verified My Account navigation, preferred name saves and Light mode after reload for all five roles. It also verified theme synchronization across tabs and separate browser contexts, isolation when switching accounts, and private avatar upload, crop, replacement and removal. The password change check rejected an incorrect current password and then signed in with the new password. The temporary identities and test avatar objects were verified removed. [External account suite](../tests/e2e/account-settings.spec.ts)

Recovery verification redeemed a real Firebase reset code for a separate temporary identity, signed in with the reset password and verified the consumed code was rejected. The recipient confirmed delivery of a separate test message from the configured SMTP service. The local sign-in page displayed the enabled recovery action.

## 19. Responsive and browser zoom verification

Chrome fixtures passed 560 viewport checks and 490 native zoom checks across all seven sections, five roles and both themes. Tested widths were 320, 375, 390, 768, 1024, 1280, 1440 and 1920 CSS px. Native zoom levels were 75%, 90%, 100%, 125%, 150%, 175% and 200%. Narrow cases used shortened viewport heights. The document and main region fit, the avatar trigger stayed in view and one account section was active. A remembered expanded sidebar fit at 768 CSS px, and the mobile navigation sheet still opened at 320 CSS px. [Browser measurements](../output/account-implementation/browser-verification.json)

## 20. Accessibility verification

The new UI uses semantic headings, labelled controls, in-context status/error announcements, keyboard-operable avatar sliders, a responsive navigation region and the existing dialog/sheet behavior. All 14 axe scans of the seven Administrator sections at 320 CSS px returned zero violations in light and dark with WCAG A/AA tags through 2.2. Browser checks confirmed keyboard activation, Escape focus return, and touch dismissal by tapping outside the popover. WCAG 2.2 AA is the target. Manual screen-reader and cross-browser verification remain open. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## 21. Screenshots

| Stage | Evidence |
| --- | --- |
| Before | [Original header identity fallback](../output/profile-account-audit/screenshots/admin-anonymous-shell-profile-fallback.png) |
| After, role overview | [Administrator](../output/account-implementation/screenshots/account-administrator-overview.png) · [Student](../output/account-implementation/screenshots/account-student-overview.png) · [Supervisor](../output/account-implementation/screenshots/account-supervisor-overview.png) · [Examiner](../output/account-implementation/screenshots/account-examiner-overview.png) · [HOD](../output/account-implementation/screenshots/account-hod-overview.png) |
| After, mobile dark | [Administrator personal profile](../output/account-implementation/screenshots/account-admin-profile-mobile-dark.png) · [Administrator appearance](../output/account-implementation/screenshots/account-admin-appearance-mobile-dark.png) |

After screenshots contain synthetic identities and were captured from an isolated test copy.

## 22. Regression verification

The existing public Playwright selection passed 10 tests against the final optimized build with explicit loopback dummy service endpoints. An initial dev-server run hit navigation and setup timeouts. The earlier optimized run inherited a database endpoint, and its automatic draft-initialization connections reported unreachable. The repository suite covers provisioning and deactivation, public application and Supervisor selection, assignment and document scope, examination, HOD approval, notifications, outbox retry and academic lifecycle. External database and account-backed checks require the staging setup in Section 25.

## 23. Known limitations

- The account browser checks used disposable PostgreSQL, temporary Firebase identities and the private avatar bucket. The hosted application needs a separate deployment check using its own origin and scheduler.
- Native Windows Prisma generation in the project root reported a DLL replacement error. Generation to a disposable output directory, Next production compilation and disposable PostgreSQL tests passed.
- Initial inspection used Chrome. Safari, Firefox, device testing and screen-reader review remain outside this run.
- A deployment must keep the maintenance schedule active to collect abandoned uploads and retry storage failures.

## 24. Deferred policy and notification inventory

| Delivery category | Classification for this release | Current pathways |
| --- | --- | --- |
| Admissions and account setup | Mandatory | `APPLICATION_STATUS_CHANGED`, applicant intake/revision/decision correspondence, coordinator notices, setup email, lifecycle outbox. |
| Proposal and ethics actions/decisions | Mandatory | `PROPOSAL_STATUS_CHANGED`, `ETHICS_APPROVAL_SUBMITTED`, `ETHICS_APPROVAL_STATUS_CHANGED`, application reviewer work, assigned events and direct delivery. |
| Milestones, examinations and scheduling | Mandatory | `PROGRESS_REPORT_SUBMITTED`, `SUPERVISOR_SUBMISSION_AVAILABLE`, `EXAMINER_REVIEW_ASSIGNED`, `EXAMINER_REVIEW_SUBMITTED`, `ADMIN_REVIEW_RELEASED`, `THESIS_STATUS_CHANGED`, `VIVA_SCHEDULED`, `CORRECTIONS_REQUIRED`. In-app, direct SMTP and outbox according to originating workflow. |
| Completion, graduation and archive | Mandatory | `PROGRAMME_COMPLETION_STATUS_CHANGED`, `GRADUATION_RECORDED`, `RECORD_ARCHIVED`, `THESIS_ARCHIVED`. Existing academic delivery and audit records. |
| Operational and informational messages | Unresolved | `THESIS_DOWNLOADED` and `SYSTEM_NOTICE` remain enabled where emitted. Operational delivery logs and recovery continue. |
| Account recovery | Mandatory when requested and enabled | Separate Firebase-generated action link and direct SMTP. |
| Optional categories | None approved | No opt-out storage or controls. Previously queued messages and retries retain the original delivery semantics. |

Email-address changes, MFA, per-device sessions, privacy export and account deletion await policy. Push and digest delivery are outside this release. [Notification events](../prisma/schema.prisma#L259) · [Direct notifications](../src/lib/notifications.ts) · [Outbox](../src/lib/outbox/service.ts)

## 25. Deployment

1. Use a clean LF checkout and review the additive migration with the repository's migration guard. Apply it to staging with the existing deployment procedure before deploying the feature. Confirm historical ledger status before production rollout.
2. For pictures, create a dedicated private Supabase bucket, set `SUPABASE_PROFILE_STORAGE_BUCKET`, retain service-only object access and verify the maintenance scheduler. Keep the bucket distinct from academic documents. Verify uploads and cleanup with a synthetic account before broad rollout.
3. Verify Firebase email/password provider settings and effective policy. Set `ACCOUNT_PASSWORD_CHANGE_ENABLED=true` only after validation. Align Firebase recovery password requirements with the application's existing sign-in requirements.
4. Validate Firebase authorized domains and the hosted action handler, `APP_BASE_URL`, SMTP and the rate-limit secret before setting `ACCOUNT_PASSWORD_RECOVERY_ENABLED=true`. A non-Vercel reverse proxy must control the forwarded client-IP header for source throttling.
5. Supply authorized external E2E credentials separately and run the account suite by role before rollout. Users with older sessions should sign in again to initialize the private presentation marker.

## 26. Future improvements

Use authorized staging to validate recovery, storage, and device changes, add screen-reader and non-Chrome coverage, and record explicit institutional decisions for optional notification categories and identity correction workflows.

## Feature completion matrix

| Feature | Status | Evidence |
| --- | --- | --- |
| Shared account area, role context and guarded routes | Implemented and verified in source, handler tests and controlled UI | Five role projections and browser fixtures. Anonymous browser request refused. |
| Private preferred names | Implemented and verified in handler tests and controlled UI | Validation, reset capability, explicit owner updates and live header refresh. |
| Private avatar upload, crop, replace, remove and cleanup | Implemented and verified in the local configuration | Authenticated browser flow passed. Private Supabase retrieval and test-object removal were verified. |
| Theme, motion, landing and desktop sidebar | Implemented and verified | Browser coverage for saved themes and account isolation. Persistence service, route allowlist and session scoping covered by automated tests. |
| Password change and recovery | Implemented and enabled in the local configuration | Firebase password change and reset passed with temporary accounts. The recipient confirmed SMTP test delivery. |
| Notification policy and delivery protection | Implemented and verified by inventory and existing workflow regressions | Existing delivery and retries retained. Optional category controls deferred pending institutional policy. |
| Official identity edits, MFA and detailed sessions | Deferred pending institutional policy | Read-only official account information and existing authorities. |
| Public profiles, push, arbitrary personal data and self-service deletion | Intentionally excluded | No new endpoint, schema or control. |
