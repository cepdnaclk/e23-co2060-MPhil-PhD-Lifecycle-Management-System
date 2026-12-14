# Recovery implementation log

13 December 2026 · Local review only · `recovery/project-integrity-restoration`

## Provenance and controls

- Starting tree `6375a89539b9868c8c7abc5743bfb7b0b81aa594` matched local main, its tracking ref and a direct read of GitHub main. The isolated worktree started at that commit. The application and tests reviewed here end at `9be4f4ca6de6071ec8f26af954c85cde9e91837c`. The subsequent evidence commit contains reports and captures only.
- Reviewed the twelve investigation reports and linked evidence. Compared the snapshot manifest for all 1,015 main files and both sets of 1,053 linked files. All matched. The only new untracked content in the original checkout was the 35-file investigation package. Its files matched the private copies. The automated turn capture differed by those same 35 paths. No new source delta needed integration.
- Preserved the calendar checkout's existing generated declaration change, the ignored pipeline archive and private settings in place. None belongs in the recovery diff. The three original worktrees, their staged and unstaged patch bytes, branch tips and upstreams were checked again after the repairs. The additional recovery branch and rotating internal turn captures are excluded from the original-ref comparison.
- Used an independent dependency copy and generated Prisma client, synthetic configuration, disposable local PostgreSQL and loopback servers. Kept the original backup separate. No main checkout, reset, prune, remote update, push, merge, live SQL, storage provisioning or deployment.
- Source delta across 15 focused commits covers 78 files, 375 insertions and 3,694 deletions. Most removals belong to the explicitly retired feature. Review by commit with `git show --stat <hash>`. A, M and D below mean added, modified and deleted. Files can recur across commits.

## Commit ledger

### `fdebf85` · Retire the dashboard assistant and provider while retaining role-aware Help (R01)

Help, operations and environment suites, 32 passed. Role search, article filtering and retired POST verified in Chrome.

<details><summary>46 paths in this commit</summary>

- M `.env.example`
- D `docs/operations/CHARACTER_ASSISTANT.md`
- D `docs/operations/CHARACTER_ASSISTANT_ASSETS.md`
- D `docs/operations/CHARACTER_ASSISTANT_AUDIT.md`
- M `docs/operations/HELP_CENTER.md`
- M `next.config.mjs`
- M `package.json`
- M `scripts/validate-environment.mjs`
- D `src/app/api/help/assistant/route.ts`
- M `src/components/dashboard/dashboard-role-layout.tsx`
- D `src/components/help/assistant/assistant-character.module.css`
- D `src/components/help/assistant/assistant-character.tsx`
- D `src/components/help/assistant/assistant-dialogue.module.css`
- D `src/components/help/assistant/assistant-dialogue.tsx`
- D `src/components/help/assistant/assistant-doodles.module.css`
- D `src/components/help/assistant/assistant-doodles.tsx`
- D `src/components/help/assistant/assistant-scene.module.css`
- D `src/components/help/assistant/assistant-scene.tsx`
- D `src/components/help/assistant/character-assets.ts`
- D `src/components/help/assistant/use-assistant-conversation.ts`
- D `src/components/help/assistant/use-assistant-viewport.ts`
- D `src/components/help/assistant/use-assistant-voice.ts`
- M `src/components/help/dashboard-help-controls.module.css`
- M `src/components/help/dashboard-help-controls.tsx`
- M `src/components/help/help-center.tsx`
- D `src/lib/help/assistant-context.ts`
- D `src/lib/help/assistant-protocol.ts`
- D `src/lib/help/assistant-transport.ts`
- D `src/lib/help/assistant.ts`
- M `src/lib/help/contract.ts`
- D `src/lib/help/conversation.ts`
- D `src/lib/help/dialogue.ts`
- D `src/lib/help/follow-up.ts`
- D `src/lib/help/provider.ts`
- D `src/lib/help/quota.ts`
- M `src/lib/help/search.ts`
- D `tests/e2e/character-assistant.spec.ts`
- M `tests/e2e/help.spec.ts`
- D `tests/integration/help-assistant-route.test.ts`
- D `tests/integration/help-quota.test.ts`
- D `tests/unit/assistant-context.test.ts`
- D `tests/unit/assistant-conversation.test.ts`
- D `tests/unit/assistant-dialogue.test.ts`
- D `tests/unit/assistant-transport.test.ts`
- M `tests/unit/environment-validation.test.mjs`
- M `tests/unit/help.test.ts`

</details>

### `feb8f3c` · Restore PR 57 programme labels on department progress tables (R02)

Two DOM cases failed on dotted text. Both passed after the edit. Four targeted cases passed including the route suite.

<details><summary>2 paths in this commit</summary>

- M `src/components/progress/department-progress-tables.tsx`
- M `tests/integration/admin-department-progress.dom.test.tsx`

</details>

### `16f6912` · Return password recovery below Sign in and preserve runtime availability (D01)

Keyboard assertion failed before the move. Then 35 passed. Matched browser geometry and tab order in report 15.

<details><summary>3 paths in this commit</summary>

- M `src/components/auth/login-form.tsx`
- M `tests/e2e/password-pages.spec.ts`
- M `tests/unit/login-form.dom.test.tsx`

</details>

### `4d6e710` · Keep valid planner dates through sign-in and reject other redirects (D02)

Two calendar destinations failed before the fix. Then 23 passed. Four signed-out browser cases cover canonicalization.

<details><summary>5 paths in this commit</summary>

- M `src/app/dashboard/calendar/page.tsx`
- M `src/components/auth/login-form.tsx`
- A `src/lib/calendar/navigation.ts`
- A `tests/e2e/calendar-return.spec.ts`
- M `tests/unit/login-form.dom.test.tsx`

</details>

### `d70ca1e` · Require the existing server role check on nine dashboard entry pages (D05)

Nine API and panel cases passed before and after. Nine page-entry cases and two wrong-role checks run in Chrome.

<details><summary>10 paths in this commit</summary>

- M `src/app/dashboard/admin/applications/[id]/page.tsx`
- M `src/app/dashboard/admin/applications/page.tsx`
- M `src/app/dashboard/admin/assignments/supervisors/page.tsx`
- M `src/app/dashboard/admin/users/page.tsx`
- M `src/app/dashboard/student/ethics/page.tsx`
- M `src/app/dashboard/student/progress-reports/page.tsx`
- M `src/app/dashboard/student/proposals/page.tsx`
- M `src/app/dashboard/supervisor/students/[id]/page.tsx`
- M `src/app/dashboard/supervisor/students/page.tsx`
- A `tests/e2e/dashboard-entry.spec.ts`

</details>

### `5a6fe63` · Run both planner PostgreSQL suites in the existing database job (D08)

Both planner files passed on fresh PostgreSQL. Hosted job remains unexecuted for this branch.

<details><summary>1 paths in this commit</summary>

- M `package.json`

</details>

### `c172aa7` · Hydrate viva and archive dates consistently across browser locales (N01)

Six baseline hydration errors across three routes. Two hydration tests plus a scheduling test passed. See paired browser results.

<details><summary>5 paths in this commit</summary>

- M `src/components/admin/completion-lifecycle-panel.tsx`
- M `src/components/admin/viva-schedule-panel.tsx`
- M `src/components/examiner/viva-workspace-panel.tsx`
- A `src/components/ui/local-date.tsx`
- A `tests/unit/local-date.dom.test.tsx`

</details>

### `eed9e8f` · Bound mobile chat history after the floating Help clearance was removed (N02)

Old test recorded zero history scroll range. The first fix exposed a clipped composer at 320 px. See report 17 for the final run.

<details><summary>2 paths in this commit</summary>

- M `src/components/messages/messaging-workspace.tsx`
- M `tests/e2e/direct-messages.spec.ts`

</details>

### `3046bf7` · Use existing compact art in the admin application, user and viva queues (D06)

Four targeted admin cases passed. Compared existing regular and compact frames, see report 15.

<details><summary>3 paths in this commit</summary>

- M `src/components/admin/application-list-panel.tsx`
- M `src/components/admin/user-management-panel.tsx`
- M `src/components/admin/viva-schedule-panel.tsx`

</details>

### `d1d3e79` · Verify the personalized greeting, role workspace and dashboard path at sign-in (N03)

Historical heading assertion failed, then Overview matched two links. Contracts now check personalized text, exact active destination and role.

<details><summary>2 paths in this commit</summary>

- M `tests/e2e/login.spec.ts`
- M `tests/e2e/support/external-test-accounts.ts`

</details>

### `041c5c9` · Use the DOM test harness for hydration assertions (N01)

Six baseline hydration errors across three routes. Two hydration tests plus a scheduling test passed. See paired browser results.

<details><summary>1 paths in this commit</summary>

- M `tests/unit/local-date.dom.test.tsx`

</details>

### `51dc869` · Exercise mandatory examiner PDF upload and verification in the lifecycle fixture (N04)

Baseline HTTP 400 on the text-only report. Local signed PDF, checksum, second examiner record and archived graduation passed.

<details><summary>1 paths in this commit</summary>

- M `tests/e2e/lifecycle-mutation.spec.ts`

</details>

### `c073c31` · Distinguish the active sidebar destination from the brand link (N03)

Historical heading assertion failed, then Overview matched two links. Contracts now check personalized text, exact active destination and role.

<details><summary>1 paths in this commit</summary>

- M `tests/e2e/login.spec.ts`

</details>

### `3db9d4d` · Reserve room for the wrapped mobile header above the message composer (N02)

Old test recorded zero history scroll range. The first fix exposed a clipped composer at 320 px. See report 17 for the final run.

<details><summary>2 paths in this commit</summary>

- M `src/components/messages/messaging-workspace.tsx`
- M `tests/e2e/direct-messages.spec.ts`

</details>

### `9be4f4c` · Use the verified dashboard session for user and supervisor management (N05)

Signed-in users and supervisor assignment pages required a second identity. Fourteen targeted tests passed. Browser verification in 17.

<details><summary>3 paths in this commit</summary>

- M `src/components/admin/supervisor-assignment-panel.tsx`
- M `src/components/admin/user-management-panel.tsx`
- A `tests/e2e/admin-session.spec.ts`

</details>
