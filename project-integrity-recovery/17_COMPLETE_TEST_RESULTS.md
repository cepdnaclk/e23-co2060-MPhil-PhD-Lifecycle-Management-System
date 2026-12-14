# Test and verification results

13 December 2026 · Application and test commit `9be4f4c` · Node 24.15.0 · Next 16.4.6 Webpack · Vitest 5.0.5 · Chrome 160 · PostgreSQL 18

**Final totals** — 617 Vitest cases passed across the ordinary run and separate database jobs. Playwright passed 95 cases with one skip. No failures in the final executed suites. Repetitions, individual screen measurements and earlier failing attempts do not add to the pass counts.

| Check | Before · `6375a89` | Final · `9be4f4c` |
| --- | --- | --- |
| Environment contract | Synthetic hosted and public contract passed | Same, including separate message media configuration |
| Prisma, policy, replay, status and diff | Passed, 27 migrations | Passed, 27 migrations. Known warning and 12 policy flags remain. |
| Type generation and TypeScript | Passed | Passed |
| ESLint with zero warnings allowed | Passed | Passed |
| Production build | Passed with configured Webpack | Passed. Local build ID `8xcmFD2pqXSnoGtaJwE2q`. No hosted deployment. |
| Ordinary Vitest | 657 passed, 23 deferred | 595 passed, 22 deferred |
| Separate database integration | 22 passed in five files | 21 passed in four files |
| Separate initial admin | 1 passed | 1 passed |
| Public Playwright | 26 passed | 39 passed including four planner returns and nine protected pages |
| Role Playwright | 47 passed, five failed, five skipped, five not run at failure cap | 55 passed, one skipped |
| Lifecycle Playwright | Failed at text-only report submission | Passed through archived graduation |
| Matched browser templates | 68 routes in two conditions, six React errors | Same route set, no page errors. [Additional conditions and measurements](15_VISUAL_COMPARISON_REPORT.md). |

The Vitest count fell after removing the assistant-only protocol, dialogue, transport, provider, quota and route checks. The retired browser feature also had its own suite. The changed test inventory is traceable in [the ledger](12_RECOVERY_IMPLEMENTATION_LOG.md). The Help audience and search tests remain. The new negative HTTP assertion requires 404 on the retired route.

## Execution method

- Used copied installed packages, regenerated the client and supplied synthetic build settings. Ran `npm run build`, `npm run typecheck`, `npm run lint`, `npm run prisma:validate` and `npm run prisma:migrate:check`. Used Prisma deploy, status and diff only against fresh local clusters.
- Ran Vitest with cache off and two workers without provider credentials. Ran the administrator installer separately, then selected the four files in `test:database` serially on the isolated database. The ordinary deferred cases are counted once in those runs. No suite skipped in the separate database runs.
- Ran the repository Playwright specs on the production build with a private runner selecting installed Chrome, a single worker, fresh contexts, no retries and no videos. Public, role and lifecycle groups were separated. Synthetic role sessions passed through the application session route and PostgreSQL identity checks. Local responses replaced the identity provider. Email action browser tests mock provider endpoints. No live mail or push was sent.
- Supplied a local private-object fixture and simulated scanner outcomes. Media tests used synthetic audio. The sole skipped browser case was changing the password of a real temporary provider identity and signing back in. Setup, reset, expired and missing links, email confirmation, verification, restoration and the reset request UI were exercised independently.
- The visual matrix used seeded, empty, loading and failure examples, both themes and reduced motion. Native zoom used fresh Chrome profiles. Additional component tests covered all 40 themed illustration keys and five dashboard summaries. See [browser measurements](browser-samples.tsv).

## Failures separated from final results

1. A concurrent Windows build could not replace an in-use Prisma DLL. Serial regeneration succeeded. A sandbox permission failure prevented Vitest from writing a temporary file. The managed-worktree rerun succeeded. A database fixture initially set its connection after Prisma initialization. The clean run supplied the same loopback target before startup.
2. A build-only synthetic scanner setting affected one mock-scanner test. The unchanged suite passed when isolated from hosted build settings. An initial application origin mismatch caused HTTP 403 in the role harness. Using the actual localhost origin preserved the application's same-origin checks. An early empty queue intercept missed the status query. The corrected intercept was verified against visible text.
3. The baseline had stale dashboard headings, mobile Messages placement and lifecycle report input, and a broken tall-history scroll range. The first revised run still found an ambiguous Overview locator in all five role checks and 84.3% visibility of the 320-pixel composer. Targeted corrections retained exact role, URL, full visibility and membership checks. The final series passed without retries.
4. Synthetic browser sessions also revealed administrator identity timing issues and six locale hydration errors. Both disappeared on the matched final visits. An early profile run could render images but could not write its optimization cache. The final zoom run used a writable isolated cache.
5. Test-specific failures for R02, D01 and D02 were reproduced before the corresponding edits. The focused suites subsequently passed. See [individual results](12_RECOVERY_IMPLEMENTATION_LOG.md).

## Final Playwright breakdown

| Group | Spec | Passed | Skipped |
| --- | --- | --- | --- |
| Public | `application-submission.spec.ts` | 1 | 0 |
| Public | `calendar-return.spec.ts` | 4 | 0 |
| Public | `dashboard-entry.spec.ts` | 9 | 0 |
| Public | `help.spec.ts` | 2 | 0 |
| Public | `password-pages.spec.ts` | 9 | 0 |
| Public | `public-accessibility.spec.ts` | 4 | 0 |
| Public | `scroll-controls.spec.ts` | 3 | 0 |
| Public | `theme.spec.ts` | 6 | 0 |
| Public | `traffic-monitoring.spec.ts` | 1 | 0 |
| Roles | `account-settings.spec.ts` | 12 | 1 |
| Roles | `admin-session.spec.ts` | 4 | 0 |
| Roles | `authenticated-accessibility.spec.ts` | 8 | 0 |
| Roles | `calendar.spec.ts` | 7 | 0 |
| Roles | `dashboard-student.spec.ts` | 1 | 0 |
| Roles | `direct-messages.spec.ts` | 9 | 0 |
| Roles | `help.spec.ts` | 6 | 0 |
| Roles | `login.spec.ts` | 5 | 0 |
| Roles | `mobile-navigation.spec.ts` | 1 | 0 |
| Roles | `supervisor-students.spec.ts` | 1 | 0 |
| Roles | `traffic-monitoring.spec.ts` | 1 | 0 |
| Lifecycle | `lifecycle-mutation.spec.ts` | 1 | 0 |

The local identity, mail, scanner and object substitutes make these results suitable for code review. The exact private harness and logs remain outside Git with the local review material. A locked clean install, remote CI, hosted services, physical devices and deployment checks are separate work.
