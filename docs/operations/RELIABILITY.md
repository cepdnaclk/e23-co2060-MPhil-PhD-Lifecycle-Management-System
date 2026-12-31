# Lifecycle system reliability assessment

**Decision** Keep the modular Next.js application and PostgreSQL as the authority for academic state. The immediate release risk is losing the relationship between a decision, its evidence and the user's confirmation. Bound dependency waits, commit the decision together with its evidence and receipt, and reconcile unknown outcomes before accepting another action.

This assessment covers repository baseline `aa1b221704ec18daee788a68f78cf77ac14fc3f0` and the local candidate on `codex/lifecycle-resilience`. The candidate has no schema, migration, dependency, infrastructure or deployment changes. The CI workflow gains a disposable restore check. No production performance or availability guarantee follows from the local results.

- [Failure matrix and workflow contracts](FAILURE_MATRIX.md) covers the 15 transitions, remaining races, operator actions and user-visible effects.
- [Measurements and fault experiments](RELIABILITY_EVIDENCE.md) includes reproducible local profiles, limits and unexecuted experiments.
- [Directory connection investigation](DIRECTORY_LOAD_TEST.md) explains the 500-client refusals and separate tests of on-demand connections and 10,000 connected users.
- [Recovery and monitoring runbook](RECOVERY_RUNBOOK.md) defines proposed service targets, paging, backup policy, controlled recovery and release gates.

## A. Baseline architecture

The installed tree uses Next.js 16.4.6 and React 19.2.7. The original brief listed 14 and 18. The repository uses TypeScript, Tailwind 3, SWR 2, Zod 4, Prisma 5.22, PostgreSQL, the Firebase web and Admin SDKs, Supabase Storage, Nodemailer and optional Sentry. The starting inventory included 68 page entry points, 115 route handlers, 66 Prisma models and 27 migrations. The candidate adds two GET handlers. These are repository counts, independent of deployed instances.

~~~mermaid
flowchart LR
  Web[Applicant and five role workspaces] --> Next[Next.js App Router]
  Web -->|sign in| Fire[Firebase Authentication]
  Web -->|signed transfers| Store[Private Supabase buckets]
  Next --> Pages[Server layouts and React clients]
  Next --> Routes[Route handlers and services]
  Routes -->|check tokens and cookies| Fire
  Routes -->|sign and verify| Store
  Routes --> Scanner[Configured file scanner]
  Pages --> DB[(PostgreSQL via Prisma)]
  Routes --> DB
  Routes --> Mail[SMTP]
  Cron[Daily maintenance] --> Routes
  Remind[Calendar reminder script] --> DB
  Remind --> Mail
  Next -. optional .-> Sentry
  CI[GitHub Actions] -->|gated release| Vercel[Vercel build and deploy]
  Vercel --> Next
~~~

### Data flow for a submission and subsequent review

~~~mermaid
sequenceDiagram
  participant C as Browser
  participant A as Next.js
  participant S as Private storage
  participant V as Scanner
  participant P as PostgreSQL
  participant F as Firebase
  participant W as Delivery worker
  C->>A: Request draft and upload targets
  A->>P: Limit requests and store capability hash and expected metadata
  A-->>C: Return scoped capability and signed target
  C->>S: Transfer file directly
  C->>A: Verify staged object
  A->>S: Read object for type, length and SHA-256 checks
  A->>V: Check bytes when configured
  A->>P: Record verification
  C->>A: Submit matching draft and files
  A->>P: Claim, write application, version, links, receipt, audit and outbox
  P-->>A: Commit
  A->>W: Attempt immediate delivery after commit
  A-->>C: Reference or recover same receipt on draft reload
  C->>A: Reviewer sends cookie or bearer token and action
  A->>F: Validate and check revocation
  A->>P: Resolve active user, role and assignment
  A->>P: Check transition and commit decision
  W->>P: Claim due messages and record attempts
~~~

Before this candidate some upload claims survived separately from the final record, draft restoration could replace a valid capability after a transient error and submission mail could be lost after commit. The diagram shows the revised boundaries. A provider can still accept a send before the worker records success.

### Component dependencies

~~~mermaid
flowchart TD
  UI[Server pages and SWR clients] --> API[App Router HTTP handlers]
  UI --> Summary[Server dashboard queries]
  API --> Auth[withAuth and trusted cookie mutations]
  API --> Cap[Public capability and rate checks]
  API --> Job[Privileged cron and maintenance]
  Auth --> Identity[Firebase verification and authoritative DB role]
  Auth --> Services[Lifecycle services and Zod contracts]
  Cap --> Services
  Services --> Evidence[Upload verification and guarded claim]
  Evidence --> Objects[Storage and scanner]
  Services --> Tx[Prisma transactions and constraints]
  Tx --> History[Version history and lifecycle audit]
  Tx --> Outbox[PostgreSQL outbox]
  Job --> Outbox
  Job --> Cleanup[Unlinked object cleanup]
  Outbox --> Delivery[Notifications and SMTP]
  Summary --> SQL[(PostgreSQL)]
  History --> SQL
  Outbox --> SQL
  Identity --> SQL
  API --> Metrics[Optional aggregate traffic and Sentry]
  Metrics -. best effort .-> SQL
  API --> Messages[Message changes and long polling]
  Messages -->|optional dedicated LISTEN connection| SQL
~~~

Repository evidence lives in [the Prisma schema](../../prisma/schema.prisma), [authentication](../../src/lib/firebase/with-auth.ts), [upload sessions](../../src/lib/uploads/sessions.ts), [applications](../../src/lib/applications/submission.ts), [outbox](../../src/lib/outbox/service.ts), [maintenance](VERCEL_MAINTENANCE_CRON.md), [traffic monitoring](TRAFFIC_MONITORING.md), [messaging](DIRECT_MESSAGING.md) and [deployment](GATED_SUPABASE_RELEASE.md).

## B–D. Findings and priorities

| Priority | Exposure and impact | Decision and residual risk |
| --- | --- | --- |
| P0 | An interrupted finalizer, conflicting decisions or a lost commit response can strand evidence or cause a second action. | Guard claims and decisions, return stable receipts, retain history and reconcile admissions. Require opposing-writer tests for every remaining high-impact route. |
| P0 | The database is a shared failure domain for identity, academic work, queue and traffic monitoring. A restored database alone does not recover document bytes. | Require independently recoverable database and private object copies, reconciliation and measured recovery. No verified live backup settings or failover inventory. |
| P0 | An upstream outage may look like a rejected identity. A shared cache or diagnostic payload could reveal private records. | Deny unverifiable access, distinguish availability in API paths, restrict caching and sanitize events. Review provider-side logging, sealed links, SSR fallbacks and all non-wrapper routes separately. |
| P1 | Every authenticated request may involve Firebase and a database lookup. Long polls, overlapping dashboard loads and file buffers compete for connections and memory. | Budget pool, listeners, active scans and request time. A dedicated lab listener eliminated observed refusals through 1,000 clients. On established sockets 10,000 directory requests completed with p95 of 6.92–9.93 seconds. Real authenticated capacity remains unknown. |
| P1 | Daily recovery of queued requests cannot deliver a short notification objective. SMTP acknowledgement can be lost. | Preserve attempt history and use bounded delivery. Validate a frequent dedicated drain before assuming prompt recovery. |
| P1 | A healthy build can still serve a broken release, missing credentials, incompatible schema or stale code. | Require restoration, contract checks, exact build identity and role smoke tests. Maintain a compatible prior artifact. |
| P2 | No demonstrated need for a network cache, distributed broker, additional service or index for the measured path. | Avoid introducing another state store. Revisit against measured queue age, connection waits and query plans. |

### Frontend, API and caching

Server layouts resolve protected workspaces and seed dashboard summaries. Static public content, local typefaces, image assets, loading boundaries and client components coexist. Client-side state is concentrated in forms, calendar, messaging, reports and interactive panels. A repository scan found 97 TSX client entry directives. This count cannot measure hydration or bundle cost. Keep privileged projections on the server. Profile report renders, attachment previews, calendar and message lists with a slow-device browser trace before splitting or virtualizing. Preserve keyboard access, search, focus, zoom, reduced motion and current skeletons. Evaluate dynamic imports for infrequently opened export/preview tools only if their initial transfer cost is material.

| Data | Scope and invalidation | Failure behavior |
| --- | --- | --- |
| Public supervisor directory | Only active public fields. Existing HTTP max-age 300 seconds. Overlapping reads share one serialized result per process and release it on settlement. The application form requests a fresh response. | Five-second server wait, ten-second form fetch. A cached name may lag deactivation. Submission checks active status again. A failed fetch currently leaves the selector empty. |
| Protected APIs and summaries | `withAuth` sets private, no-store. Dashboard SWR uses a map per mounted role boundary, server fallback, focus and 30-second refresh. Drop the provider on identity change. Verify remount if adding same-role account switching. | Summary GET waits 12 seconds with at most two SWR error retries for transport or 5xx. Refresh after mutation and read authoritative state on conflict. No shared private response cache. |
| Draft and submission | Session storage holds the tab capability. Server stores the draft and receipt. Discard on confirmed completion or invalid capability. No offline queue of academic mutations. | Saved values can be recovered with a valid capability. Unsaved edits can be lost if the tab closes. A different submitted payload gets a conflict. |
| Signed links and records | Always authorize access server-side. Keep signed URLs out of CDN entries, shared state, logs and reports. Expire and reissue on demand. | A previously signed link can outlive access changes. Inspect provider TTL and revocation behavior. |
| Assets and monitoring | CDN suitable for immutable, content-addressed public assets. Dynamic probes and sensitive responses are not shared. Readiness keeps only a local result for one second. | Release new assets with new names. Check cache headers at the deployed edge and invalidate changed public material. |

Avoid redundant SSR plus SWR fetches only after comparing mount counts and freshness. Calendar refresh and message long polls add traffic outside normal page loads. The messaging listener uses a dedicated session when configured, reconnects and falls back to polling. With 30-second refresh, 100, 1,000 and 10,000 active dashboards alone imply about 3.3, 33 and 333 reads/s on average before focus bursts, login, long polls, uploads or writes. This is demand arithmetic. It says nothing about how many clients the service can sustain.

### Database and backend

- Prisma reuses a client within the runtime. The archive extension defaults `findFirst` and `findMany` on five models. Always specify eligibility on unique lookups and guarded writes. Retain database uniqueness, foreign keys, append-only audit protections and transaction boundaries. A version/status predicate is cheaper than holding a row lock across a user decision. Use explicit row locks only for short, demonstrated contention inside one database transaction.
- Dashboard summaries combine independent counts, other reports expand relationships, and per-document writes are bounded by the file count in relevant workflows. Inspect normalized query frequencies and rows per request on staging for N+1 queries. Review sorts, joins, payload bytes and slowest role-specific projections. Use `EXPLAIN (ANALYZE, BUFFERS)` for approved read-only queries on disposable representative data. The measured tiny directory plan did not justify another index. Require selective predicate, plan and write/storage comparison before adding one.
- The [deployment guide](GATED_SUPABASE_RELEASE.md) prescribes a transaction pooler and one runtime connection per serverless instance. Actual settings are unknown. Count active instance pools, dedicated listeners, jobs and migration/incident reserves separately. For direct access enforce `instances × pool limit + listeners + jobs + reserve ≤ DB connection budget`. With a transaction pooler also cap simultaneous clients at the pooler and size its server pool below the remaining database budget. Do not multiplex session-affine LISTEN or migrations over transaction pooling. Set bounded connect, checkout, lock and statement budgets on staging appropriate to each workload. The two-second lab pool settings are experimental.
- Verification downloads bytes and checks signatures, size, checksum, archive structure and scanner result. Full buffers and ZIP processing consume CPU and memory. Bound simultaneous scans, measure worst-case accepted files and isolate CPU-heavy work only after profiling. Do not keep SQL transactions open across downloads, email or user input.
- Maintenance uses a protected entry point, bounded batches and a daily execution key. Calendar reminders have a separate script. Confirm actual scheduling independently. The outbox has unique event keys, per-message notification upserts and a ten-minute stale lease. The default attempt budget is five. An SMTP send is at least once. Direct legacy notifications, including proposal status updates, still need reconciliation on delivery failure.

## E–G. Improved design and implementation choices

~~~mermaid
flowchart LR
  Users --> Edge[Public assets and request controls]
  Edge --> App[Stateless Next.js handlers]
  App --> Guard[Identity or capability validation]
  Guard --> Verify[Staged object and scanner]
  Guard --> Commit[Guarded short SQL transaction]
  Verify --> Commit
  Commit --> Primary[(Academic data, receipts, audit, outbox)]
  Primary --> Worker[Leased delivery and cleanup]
  Worker --> SMTP
  App --> Probe[Live and ready probes]
  Probe -. proposed .-> Watch[Independent monitors and paging]
  Primary -. proposed .-> Restore[Encrypted isolated recovery copies]
  Verify -. proposed object versions .-> Restore
  Edge -. proposed replica routing .-> Replica[Additional compatible app instances]
  Replica --> Guard
~~~

Solid paths describe the candidate's logical components. Dotted paths need operator provisioning or verification. No second live writer is proposed.

| Change | Benefit and existing behavior | Cost, downside and verification |
| --- | --- | --- |
| Deadline and error classification for identity, database, storage and HTTP callers | A transient dependency failure can return 503 while invalid credentials and forbidden roles remain denied. Renewal preserves the cookie on infrastructure failure. | Fast timeouts can reject slow healthy services. SDK work may continue after the caller stops waiting. Verify session contracts, denial and provider outage with fake timers, then staging. |
| Public draft recovery, atomic rate window and guarded autosave | Recovery returns the committed reference. The form retains a capability on transient failure and exposes partial upload progress. Rate counts stay atomic across instances. | Additional database writes, a 24-hour capability lifetime and possible shared-client rate limits. Check 30 parallel requests, two competing submissions, changed replay and reload in Chromium. |
| Transactional upload claim and expiry-first cleanup | Interrupted verification stays retryable. A successful claim commits with file metadata, record and receipt. A failed delete stays eligible for another sweep. | Repeat verification can repeat downloads. Legacy claims and storage-only objects need reconciliation. Test interruption, abort, competing writes and cleanup. |
| Serializable transitions and conditional updates | Conflicting writers recheck state, eligible SQL callbacks retry only P2034 with bounded jitter, same viva schedule avoids repeat dispatch and proposal writes check status and version. | More aborts under contention and possible 409 or exhausted retries. Use real consent races, version-conflict tests and staging role races. Prisma documents serializable conflict handling. [Transaction guidance](https://www.prisma.io/docs/orm/v6/prisma-client/queries/transactions) |
| Admission compensation and delivery durability | Preserve an identity if commit outcome is uncertain. Application and viva notifications are queued transactionally. Manual requeue preserves attempt numbering. SMTP timeouts limit stalls. | Reconciliation can be manual. Extra rows, sensitive queued payloads and potential duplicate external sends. Test lost acknowledgement, worker contention, SMTP failure, stale lease and restoration. |
| Public read sharing and private isolation | The directory coalesces simultaneous identical reads. Role data remains isolated and protected API responses use private cache headers. | A stalled query affects all overlapping reads on that process. Each new instance has its own query. Verify failure eviction, browser state and repeated load profiles. |
| Health probes, redaction and restore gate | Operators can distinguish dependency loss from process loss. Shared Sentry hooks remove sensitive context. CI exercises a logical dump and restore. | A probe adds bounded SQL demand, redaction reduces debugging detail and CI takes longer. Test lock, restart, synthetic event scrubbing, grants and clean replays. |

## H–K. Release and growth roadmap

1. **Before review** Keep the change on the feature branch. Review local evidence, privacy boundaries and [project checklist](../project-integrity/RELEASE_VERIFICATION_CHECKLIST.md). Preserve intentional removals. No applied migration was rewritten.
2. **Before release** Require independent clean checkout and CI, PostgreSQL 16 replay, live-equivalent staging authentication, real private test objects, mail sink, scanner, all critical role transitions, approved visual review and a measured full restore. Confirm backup ownership, alert destinations, retention, region, budget and quotas. Reconcile historical FINALIZING sessions. Review the existing migration warnings. These tasks remain open.
3. **First operational increment** Put external probes and queue-age alerts into service. Test a dedicated short-interval invocation of the outbox worker with overlap limits rather than rerunning all daily maintenance. This adds scheduler and SQL cost. Compare queue lag, duplicate deliveries, provider rate limits and crash recovery. Keep the database queue while this meets demand.
4. **Scale by observation** Repeat from independent generators against staging. At 100 active users establish role mix, throughput and dependency breakdown. At 1,000 stagger arrival and then synchronize focus events, watching pool waits, cold starts, listener and scanner limits. At 10,000 and beyond validate multi-generator capacity, edge limits, database headroom, fairness and off-site restore duration. Stop at the first unsafe stage. Add replicas only within the connection budget. Validate removal of one replica under traffic. Replica routing and warm capacity add recurring cost.
5. **Conditional investment** Consider managed single-writer standby and automatic failover when the measured restart time breaches RTO. Verify fencing, data lag and reconnection with a planned switchover. Read replicas suit lag-tolerant aggregate reports only. A separate queue, Redis, regional standby, tracing collector or microservice adds independent failure modes and on-call load. Require evidence of a limiting path, ownership, reconciliation and a rollback drill first. Capture approved runtime, backup, DNS, alert and quota settings in reviewed infrastructure code with drift checks before reproducing environments.
