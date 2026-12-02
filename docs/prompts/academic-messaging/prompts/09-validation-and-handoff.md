# Release validation and handoff

**Objective** Verify every approved requirement and produce an evidence-based release record.

## Starting point

Read the [requirements map](../requirements.md), [progress record](../progress.md), stages 01–08, and [CI and migration gates](../../../operations/CI_AND_MIGRATION_GATES.md). Confirm test infrastructure and approval for any protected staging operations.

## Work

1. Run Prisma generation, validation, migration policy, type check, lint, Vitest, real database tests, production build and relevant public/authenticated Playwright suites. Run applicable hosted/dependency gates. Run external testing in isolated Firebase, storage, scanner, SMTP and PostgreSQL environments.
2. Trace coverage for every approved feature. Test all five roles, authorized and denied contact/group/file paths, concurrent sessions, device and browser differences, visibility, suspend/reconnect, upload/record/play, actions, search, unread and policy transitions. Rehearse the populated migration and record restore or rollback evidence. Separate measured runtime behavior from code inspection.
3. Recheck login, profile, dashboard navigation, public routes, theme, upload/document paths, email and lifecycle decisions. Review the final diff for scope. Keep any commits focused and preserve user changes. Record the exact revision under test when one is available.
4. Produce the final report from tested evidence. Include executive summary, verified and unverified capabilities, approved exclusions, architecture and actual model, permissions, component rationale, screenshots, file inventory, dependencies, configuration, security controls, automated/manual results, performance, responsive/accessibility audits, limitations, deployment and maintenance. Record unfinished work explicitly.

## Acceptance checks

- Every approved source requirement links to passing evidence or an explicit approved release disposition. Checks distinguish historical, observed, verified and pending results. Group, private files, live updates and policy gates are considered separately before release readiness is recorded.
- Successful production build and required regression tests are recorded for the exact revision. No active placeholder controls or false message statuses appear. Maintenance and staged deployment instructions respect the existing migration policy.
