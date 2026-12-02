# Academic messaging progress and evidence

The scope was approved on 2 December 2026. The [release report](release-report.md) records the implementation, evidence and deployment requirements.

| Stage | Status | Evidence or prerequisite |
| --- | --- | --- |
| 00 | Approved on 2 December 2026 | [Application audit](audit/01-current-application.md), [research](audit/02-research-and-components.md), [scope](audit/03-scope-and-permissions.md), [architecture](audit/04-architecture-and-validation.md), [requirements map](requirements.md) |
| 01 | Verified locally | All 23 migrations applied to a fresh PostgreSQL 18.4 test database with no Prisma schema drift. The populated rehearsal retained the pair and message checksums, four memberships and the pre-existing read position. A granted unprivileged test role read zero legacy message and membership rows. |
| 02 | Verified locally | All six original direct-route cases passed after the migration. Integration received a committed PostgreSQL wakeup and authorized delta, and a retry of an edited message recovered the original sequence. |
| 03 | Verified in Chromium | Desktop and compact paths passed on the production build. The browser suite includes all five dashboards, six zoom-equivalent widths, 320 and 390 CSS pixel reflow, keyboard navigation and dark-mode axe checks. |
| 04 | Verified at the API boundary | Committee and supervision tests cover authorized group creation, scope rejection, management transfer, removal and fresh history after rejoin. |
| 05 | Verified at the API boundary | Reply, versioned edit, reaction, hide, withdrawal and authorized forwarding passed the integration journey. |
| 06 | Verified locally in Chromium | The browser journey used the actual application routes, PostgreSQL, the Firebase Auth emulator, a loopback private storage fixture, and an HTTPS scanner fixture. It verified scanner rejection, authorized photo preview and download, recording permission feedback, interruption, cancellation, upload retry, voice playback and seeking, range responses, and nonparticipant denial. API tests also cover scanner outage, withdrawal and cleanup. Staging provider and physical-device checks remain before enabling voice for users. |
| 07 | Verified locally | Integration passed for bounded filtering and search, preferences, read markers and scope changes. Browser tests exercised live unread and recovery across separate sessions. |
| 08 | Measured locally | Optimized the large-history query. Warm API p95 is below 500 ms for measured requests. A 50-request burst remains above target. Measurements and limits are in the [release report](release-report.md). |
| 09 | Local validation complete | 452 unit tests, 12 database tests, eight Chromium cases, TypeScript, repository lint and a production build passed. The npm audit reported zero vulnerabilities after transitive updates. Provider and device acceptance gates remain in the [release report](release-report.md). |

The 12 source files reconstructed all 43,026 attachment bytes. The requirements map covers sections 1–46. All 10 work prompts have starting points, work instructions and acceptance checks. The local document and heading links passed validation. Attachment SHA-256 is `5d56c4fbd00c40f7243ec11ed46b8ed4e40534ece0f7c595d1512b3956351cc0`.

## Baseline and preserved behavior

- The media-enabled production build, 452 unit tests, 11 PostgreSQL messaging tests and all nine Chromium messaging journeys passed in the local rehearsal. The committee member-removal journey passed in a focused rerun that checked the active roster. Browser checks used synthetic accounts and a fixture microphone. [Media rehearsal](release-report.md#isolated-private-media-rehearsal)
- `npm test -- tests/integration/direct-messages.test.ts` passed all six baseline messaging tests against disposable local PostgreSQL 18.4. Evidence covers five-role direct messaging, session and membership checks, duplicate starts and sends, paging, read progress, deactivation and request limits. These results cover the working-tree baseline at `db50561` with local edits.
- `tests/unit/back-to-top.dom.test.tsx` passed in the focused baseline run.
- The dashboard shell unit fixture now uses the same tooltip provider as the root app. The shell and Back to top regression checks passed. [Dashboard shell test](../../../tests/unit/dashboard-shell.dom.test.tsx) · [Root provider](../../../src/app/layout.tsx)
