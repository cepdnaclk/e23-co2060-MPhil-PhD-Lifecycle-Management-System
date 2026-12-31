# Regression registry

Historical report 05 is held with the private investigation. [Recovery log](../../project-integrity-recovery/12_RECOVERY_IMPLEMENTATION_LOG.md) maps commits to files. Use one row per failure or decision. Reopen on a failing guard or missing proof. Add the reproducer before changing behavior. VERIFIED below covers the named repository contract only.

| ID | Cause and expected outcome | Commit or gate and repeatable evidence | Status |
|---|---|---|---|
| R01, G01 | A pushed retirement (e4866e7) missed integration. Keep searchable role Help without an assistant. | fdebf85 · help.spec.ts checks launcher and retired POST, help.test.ts checks audience | VERIFIED |
| R02, G02 | PR 57 merge 6870fea is outside current main history. Preserve undotted MPhil and PhD headings. | feb8f3c · admin-department-progress and shared progress table | VERIFIED |
| D01 | PR 124 moved recovery. Restore 68aaf40 placement with current runtime availability and fallback. | 16f6912 · integrity.spec.ts, password-pages, login-form, account-recovery-route | VERIFIED |
| D02 | Missing planner destination allowlist lost notification dates. Allow only canonical valid civil dates. | 4d6e710 · calendar-return and login-form | VERIFIED |
| D03 | Configured private buckets absent. Verify identity, inventory and policies before commissioning. | Release preflight, operations and release-approval tests | BLOCKED |
| D04 | Configured ledger missing the isolation entry. Never substitute a matching schema for history. | Review 20261212200000_isolate_application_tables under [release contract](DATABASE_STORAGE_CONTRACT.md) | BLOCKED |
| D05 | Nine unguarded page shells. Require server role entry and independent API checks. | d70ca1e · dashboard-entry, with-auth and session-route | VERIFIED |
| D06 | Dominant art, no confirmed lost opacity map. Keep three compact frames. Product acceptance pending. | 3046bf7 · integrity-artwork, [paired evidence](../../project-integrity-recovery/15_VISUAL_COMPARISON_REPORT.md) | PARTIALLY_VERIFIED |
| D07 | Unlocated standalone news implementation or standalone dashboard calendar widget. Keep group announcements, message updates and planner links. | direct-messages and calendar protect the located features only | BLOCKED |
| D08 | Two calendar database suites omitted from CI. Require both alongside real message and student tests. | 5a6fe63 · npm run test:database | VERIFIED |
| D09 | Pages success provided no application identity. Require protected release and deployed SHA. | release-approval, release-smoke and production checklist | BLOCKED |
| N01 | Browser/server date locale mismatch. Hydrate stable markup on archive and viva pages. | c172aa7, 041c5c9 · local-date and page-error checks | VERIFIED |
| N02 | Removed clearance variable broke history height and narrow composer visibility. | eed9e8f, 3db9d4d · direct-messages tall thread and mobile tests | VERIFIED |
| N03 | Stale dashboard test assumed a static role heading. Check role workspace, greeting, active link and session. | d1d3e79, c073c31 · login.spec.ts | VERIFIED |
| N04 | Stale text-only report fixture. Require verified PDF and evidence for both examiners. | 51dc869 · lifecycle-mutation with isolated storage | VERIFIED |
| N05 | Management panels relied on client identity before session hydration. Use existing cookie and CSRF path. | 9be4f4c · admin-session and admin-users-route | VERIFIED |
| N06 | Dashboard data loads showed spinners or premature empty states. The root fallback could stream a spinner before the calendar boundary. Use skeletons during dashboard loads and retries. Keep sign-in and document action indicators. | loading-states, calendar-return.spec.ts, login-form, dashboard-summary, document-repository-panel, proposal-submission-panel and traffic-monitoring-panel. Human review across authenticated roles pending. | PARTIALLY_VERIFIED |
| N07 | Account invitations displayed as unstyled paragraphs in Gmail. Keep the shared maroon and gold layout, inline seal, readable role and password actions in HTML, with working plain-text links. | email-workflow, email, password-recovery and department-application-workflow. Live inbox and human design review pending. | PARTIALLY_VERIFIED |
| N08 | Blocked dependency installation scripts left Prisma Client missing and caused session requests to return HTTP 500. Generate the client in `predev`. | integrity.test.mjs and a fresh clone with `npm ci --ignore-scripts`, then `npm run dev`. Check /apply and a JSON validation error from POST /api/auth/session. | VERIFIED |
| N09 | The pinned `ws` release blocked the production audit in CI run 267. The full audit also flagged `js-yaml`. Update both overrides and refresh affected `semver` copies within their existing major versions. | Run `npm run audit:production` and `npm run audit:all` against the lockfile. Both must pass at the high severity threshold. | VERIFIED |
| G03 | Case-distinct README refs collide on Windows. Fetch exact names. Repository owner to reconcile historical aliases after preservation. | npm run integrity and independent single-branch clone | PARTIALLY_VERIFIED |

Keep the two historical regressions separate from decisions, test repairs and operational risks. Attach redacted evidence and the relevant SHA when changing status.
