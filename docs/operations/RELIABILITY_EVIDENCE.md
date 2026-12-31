# Reliability evidence and reproducible tests

**Scope** Local Windows rehearsal from `aa1b221704ec18daee788a68f78cf77ac14fc3f0` and its working-tree candidate. A clean archive, fresh lockfile installation and overlaid candidate sources were used for production builds. Worktree checks used the installed project tooling. No production credentials, records, storage, deployments, traffic experiments or provider notifications were required for the lab. Retain only aggregate evidence. See the [assessment](RELIABILITY.md) and [runbook](RECOVERY_RUNBOOK.md).

## Release evidence

| Check | Result and boundary |
| --- | --- |
| Repository and dependencies | Baseline main and remote main matched when inspected. Feature branch created from that commit. Local assets check passed. Node 24.15.0, npm 12.2.3 locally, package manager pin 11.12.1. Fresh `npm ci --no-audit --no-fund` installed 998 packages and reported seven blocked install scripts. Prisma generation explicitly ran in the production build. |
| Migration replay | Two disposable PostgreSQL 18.4 instances on loopback. Simulated public API grants on a fresh database, 27 migrations, status current, Prisma diff clean. Validate passed with an existing SetNull warning. Catalog inspection identified required `direct_messages.conversationId` on a SET NULL relationship. Review intended retention and foreign-key scope separately. Policy check retained 12 known historical migration risks. No schema or migration edits. |
| Fast checks | `npm test` passed 635 tests. Gated database and installation cases run separately. Type generation, TypeScript and ESLint with zero permitted warnings passed. |
| Real PostgreSQL | All 25 cases across student linkage, direct messages, both calendar suites and reliability passed. The separate first-administrator installation case passed on an empty user fixture. Authentication, signed object reads and email in these suites use doubles as applicable. |
| Build and browser | Baseline and candidate production builds succeeded in isolation. Final compiled in 24.6 s, TypeScript in 10.8 s on this host. 44 of 44 non-external Chromium tests passed, including temporary draft failure then receipt recovery, liveness, public accessibility and zoom. No visual baseline updates. |
| Dependency review | High/critical audit gates passed. 10 moderate production advisories and 28 moderate across the full graph remained at audit time. No forced upgrades. Review affected paths separately. |
| CI | Workflow YAML parsed locally. The database job now dumps and restores its synthetic PostgreSQL database and compares `scripts/check-recovery.sql` results. Local equivalent exercised on PostgreSQL 18.4. Hosted PostgreSQL 16.4, full Actions jobs, independent clone, review, deployment and production smoke remain unexecuted. |

Early runs exposed a reused nonempty installation fixture, attempted cleanup of append-only audit data, stale authentication mocks, interleaving of rate consumption and finalization, and stale test responses. The lab separated fresh installation, preserved synthetic audit parents until teardown and retested corrected paths. A build invocation in the normal checkout also stopped at environment validation because the configured scanner URL did not satisfy the HTTPS requirement. The clean builds used synthetic public build settings. No private configuration was edited. Validate the real server contract separately before release.

### Critical cases

- [Database races](../../tests/integration/reliability-database.test.ts) roll back an interrupted claim, race two submissions for one capability, verify one application and document, reject changed input, protect linked evidence and race opposing supervisor decisions. One decision wins. Thirty parallel requests open one rate window with exactly 20 accepted and 10 refused.
- A separately seeded approved application executes a real student, milestone, registration, execution, audit and welcome-outbox transaction. A second execution resolves the same student and sends no second welcome attempt. Provider calls are mocked. This fixture skips real HOD approval and identity issuance.
- Competing workers claim one eligible message. A dead-letter retry retains attempt history. [Unit boundaries](../../tests/unit/reliability.test.ts) cover known transaction conflicts, unique violations, deadline expiration, health recovery, directory coalescing, failure eviction and diagnostic scrubbing.
- Upload, admission, proposal, thesis, schedule and email tests exercise storage interruption, cleanup failure, conflicting idempotency keys, uncertain commit acknowledgement, version conflicts, readiness consumption, replayed receipts and bounded SMTP transport. [Browser recovery](../../tests/e2e/recovery.spec.ts) intercepts draft reads to simulate failure and recovery. It does not cause a real cloud outage.

## Measurements before and after

The original results below are retained for comparison. The [follow-up investigation](DIRECTORY_LOAD_TEST.md) isolates the connection failures, repeats the burst with an independent listener and measures three 10,000-user waves. The follow-up suite passed 640 tests including five additional benchmark regressions. The 26 database and installation tests remain gated and were not rerun during that benchmark-only change.

A single loopback Node process ran the production Next.js request handler and HTTP generator. PostgreSQL used six Prisma connections with two-second pool and connect budgets. Traffic observation was disabled. Each HTTP sample includes body parsing. Errors count toward latency and attempted throughput. CPU is process CPU time divided by elapsed time, in core equivalents. Sampled RSS is that process's resident memory, sampled every 25 completions. Neither figure isolates server utilization or includes PostgreSQL memory. No network proxy, TLS, real users, CDN or authentication in this load path.

**GET /api/public/supervisors** returned 100 active synthetic supervisors in all paired runs. The candidate reuses concurrent directory queries and serialized bytes in one process. The final filter also requires the supervisor role. Fixtures at the end included extra inactive or unrelated users. Separate builds, machine activity, warmup and client scheduling contribute variance. A small number of local runs cannot establish causal speedup or production capacity.

| Build and simultaneous requests | Attempts | p50 ms | p95 ms | p99 ms | Attempts/s | Failures | CPU cores | Peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline 10 | 200 | 57.16 | 80.01 | 166.22 | 166 | 0 | 2.09 | 238 |
| Candidate 10 | 200 | 27.76 | 54.76 | 59.04 | 342 | 0 | 1.39 | 242 |
| Baseline 100 | 500 | 391.91 | 581.30 | 586.48 | 250 | 0 | 2.08 | 337 |
| Candidate 100 | 500 | 172.76 | 229.57 | 232.45 | 575 | 0 | 1.56 | 326 |

The earlier candidate at 100 had p95 368.69 ms and 523 attempts/s in isolation, or 417.30 ms and 314 attempts/s with concurrent browser work. The final stress profile at the same concurrency recorded 349.87 ms. Use repeated randomized A/B runs on comparable staging hosts before budgeting for a specific gain.

A separate `pg` client executed 100 sequential equivalent directory joins before each profile. Baseline p50/p95/p99 was 0.96/1.48/2.27 ms. Final role-filtered candidate was 0.70/1.72/2.03 ms. This probe excludes Prisma checkout and HTTP time and does not establish a database latency improvement. The initial query plan took 1.061 ms. Final `EXPLAIN (ANALYZE, BUFFERS)` showed two small sequential scans, a hash join, 32 kB in-memory quicksort, seven shared hits at the sort and 0.440 ms execution for 100 rows. There is no evidence here for a new index. Query the real role workload in authorized staging before changing indexes or isolation.

### Load boundaries

| Original stress stage | Attempts | p50 / p95 / p99 ms | Attempts/s | Failures | CPU cores | Peak MiB |
| --- | ---: | --- | ---: | --- | ---: | ---: |
| 100 | 500 | 179.22 / 349.87 / 354.29 | 453 | 0 | 1.37 | 300 |
| 250 | 750 | 390.93 / 590.35 / 594.35 | 645 | 0 | 1.76 | 372 |
| 500 | 1,000 | 619.37 / 1,268.57 / 1,290.94 | 699 | 36 ECONNREFUSED, 3.6% | 1.64 | 453 |

**Original failed stress gate.** The generator stopped above 1% errors before 1,000 concurrency. An earlier run recorded 36 refusals at 500 and p95 1,924.28 ms. Repeating with a requested listener backlog of 2,048 also had 36 refusals and p95 1,056.05 ms. The [instrumented reproduction and fix](DIRECTORY_LOAD_TEST.md) confirmed 964 HTTP arrivals and 36 connection refusals. Three runs with a dedicated listener completed 3,000 of 3,000 requests at 500 and 6,000 of 6,000 at 1,000.

Additional profiles ran during candidate development on the matching 100-row public workload.

| Profile | Observation | Limitation |
| --- | --- | --- |
| Spike | 5 → 100 → 5 concurrent, 50 / 500 / 50 attempts. p95 55.48 → 532.69 → 21.75 ms, no failures. | Single short burst. |
| Short soak | 30 rounds of 500 at 10 concurrent, 15,000 requests, no failures. Batch p95 20.37–83.53 ms, 205–632/s, 1.17–2.51 CPU cores, sampled peak 410 MiB. | Insufficient to establish leak-free operation. Repeat for 8–24 h with garbage collection and connection metrics. |
| Paced population | 10,000 one-request arrivals in 30 s, maximum 250 workers, observed peak 53 active. p50/p95/p99 7.10/25.20/92.51 ms, 333/s, no errors, 1.31 cores, peak 420 MiB. | This represents staggered arrivals. Neither 1,000 nor 10,000 simultaneous users was demonstrated. |

### Browser cost

A local production Chromium pass used fresh 390 × 844 contexts, blocked non-loopback traffic, and tallied successful script bodies through 1.5 s after load. Estimated gzip is the sum of per-file local compression. It differs from negotiated network transfer. The landing page requested 27 scripts, 1,183,010 decoded bytes and 378,938 estimated gzip bytes. Login and application each requested 29 scripts, 1,211,749 decoded bytes and 390,003 estimated gzip bytes. This includes scripts fetched within the observation window, potentially prefetches. No before/after frontend speed claim. Investigate common chunks, route prefetch, render commits and hydration with real low-power devices and throttled cold/warm traces. Collect LCP, INP, CLS, long tasks, script coverage and SWR requests separately for each role before refactoring.

## Controlled failures

| Experiment | Detection and impact | Recovery and evidence limits |
| --- | --- | --- |
| Lock and one-connection pool exhaustion | One synthetic transaction held an exclusive table lock on upload_sessions. Liveness returned 200 in 22 ms. Readiness returned 503 in 1,559 ms. Directory returned 503 in 2,023 ms. | After rollback and a 1.2 s wait readiness was 200 in 8 ms and directory 200 in 11 ms. No application restart. |
| Database unavailable | Stopped the disposable database. After 1.1 s readiness returned 503 in 9 ms, liveness 200 in 6 ms, directory 503 in 2,020 ms. | Started the same cluster and waited 1.2 s. Readiness returned 200 in 92 ms and directory 200 in 22 ms. These are sampled response times, excluding operator action. |
| Application termination | Stopped the dedicated test process. That listener was unavailable. | Manual restart reached liveness in 2,925 ms, then readiness 200 in 147 ms. Hosted replacement, in-flight process death and replica failover remain unverified. |
| Latency and intermittent failures | Fake timers held identity verification for 8 s, overlapping readiness probes shared one pending SQL promise, a mocked directory DNS error returned 503 and a browser draft read failed. | Verification denied access during outage. Later directory read and receipt reload succeeded. No physical packet-loss injection. |
| Storage outage and interrupted upload | Mocked download failed then returned test PDF bytes on the same open session. Mocked delete failed and remained eligible. A real SQL claim was interrupted inside a transaction. | No durable claim after rollback. Retry verified the file and later cleanup succeeded. Real signed upload interruption, external scanning and deleted-object recovery remain untested. |
| Failed background work | Mocked SMTP failure, worker contention and manual requeue. Simulated admission commit acknowledgement loss. | Recorded failed attempt without raw provider text, preserved delivery history and retained identity on ambiguous commit. Provider delivery and time-to-drain remain unknown. |
| Deployment interruption | Release guards and rollback procedures inspected. No real interrupted deployment. | Rehearse in an isolated preview by halting after preflight, after a compatible migration and before alias promotion. Verify current artifact, ledger, blocked retries and successful prior-version smoke after each step. |

### Recovery drill

Used `pg_dump -Fc` then a fresh database and `pg_restore -e --single-transaction` in the same isolated cluster. The initial quiescent fixture took 779 ms to dump and 2,534 ms to restore. It had no registrations. The expanded fixture took 702 ms to dump and 2,952 ms to restore, excluding destination creation, schema comparison, application restart and verification. Prisma schema diff passed. Both sides of the expanded restore produced the following identical aggregate values.

| Completed migrations | Applications | Registrations | Documents | Audit events | Delivery attempts | Finalized sessions | Linked files |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 27 | 6 | 1 | 5 | 31 | 16 | 5 | 5 |

The synthetic audit parents include previous test runs. The check passed on source and restore. Injecting a checksum mismatch into one linked document in a rollback-only transaction on the disposable restore caused the expected failure. The clean check passed after disconnection rolled it back. This verifies a metadata guard. File bytes, full row equality, independent accounts, PITR, cross-region cutover, recovery credentials and live RPO/RTO were outside this drill.

## Repeat the lab safely

1. Use an independent, clean disposable copy with no private environment files or production credentials. Install locked dependencies, use synthetic public build settings from [CI](../../.github/workflows/ci.yml) and generate Prisma Client. Run the database job setup on an empty loopback PostgreSQL instance with dedicated `pglms_ci`, including simulated grants, approved fresh replay, status and drift checks. Run first-admin installation before any users exist. Require `TEST_DATABASE_URL` to equal the loopback `DATABASE_URL` for the reliability tests. Use the separate unparameterized installation URL from CI.
2. Run `npm run test:database` then the [restore gate](RECOVERY_RUNBOOK.md). The test database retains append-only synthetic audit parents. Dispose of the entire synthetic environment at the end. Never delete academic audit rows to clean tests.
3. Use a separate clean synthetic benchmark cluster with the same database name, an explicit loopback port, `schema=public`, `connection_limit=6`, `pool_timeout=2` and `connect_timeout=2`. Set credentials through the environment. Use the following fixture once on the empty migrated benchmark database.

~~~sql
INSERT INTO users(id,email,"displayName",role,"updatedAt")
SELECT 'lab-u-'||i, 'lab-'||i||'@example.test', 'Research Supervisor '||i, 'SUPERVISOR', now()
FROM generate_series(1,100) i;
INSERT INTO supervisors(id,"userId",specialization,"updatedAt")
SELECT 'lab-s-'||i, 'lab-u-'||i, 'Engineering field '||(i%8), now()
FROM generate_series(1,100) i;
ANALYZE supervisors;
ANALYZE users;
~~~

4. Build each version with `npm run build`. To measure a baseline without the [harness](../../scripts/reliability-benchmark.mjs), copy the launcher and the three `scripts/lib/reliability-*.mjs` modules into that disposable copy. Invoke `node scripts/reliability-benchmark.mjs baseline`. Select `spike`, `soak`, `population`, `stress`, `concurrent`, `concurrent-listener`, `direct` or `ramp` separately. The current harness stops escalation on any failure or count mismatch, sampled RSS sum over 1,536 MiB or less than 1 GiB free memory. It accepts only loopback PostgreSQL and starts its own local HTTP listener. Record build, data volume, host and competing workloads. Use the [profile definitions](DIRECTORY_LOAD_TEST.md) when comparing results.
5. For the outage drills, start a dedicated loopback candidate with one connection and two-second pool and connect limits. Check both probes and directory first. Use only a disposable cluster where the data directory and port have been independently verified. Hold a short exclusive table lock in one isolated session with an automatic idle-in-transaction timeout, sample probes, roll back and repeat. Stop only that test cluster, start it again and sample recovery. Restart only the dedicated app process. Stop immediately on unexpected traffic, any non-synthetic target, integrity drift or resource exhaustion.
6. For staging, obtain a dedicated tenant and approved recovery plan. Use Vitest for contract and race checks and Playwright for role flows. Prefer k6 or Artillery on independent hosts for mixed open-arrival and closed-session tests. Start with a proposed mix of 45% dashboard reads, 20% messaging/calendar, 15% directory, 10% authorized downloads, 5% staged uploads and 5% guarded workflow actions. Refine from aggregate telemetry. Use unique synthetic users, per-operation keys, valid roles, small and maximum permitted files, deliberate duplicates and opposing actions. Disable real mail. Measure application, generator and database independently. Repeat at 100, then 1,000 and 10,000 only after the preceding stage meets budget.
7. Inject latency, packet loss, temporary DNS failure, scanner outage, throttled storage, connection starvation, process death and interrupted deploy one at a time. Capture first fault, first detection, last failed operation, first successful read/write and full reconciliation in UTC. Abort on integrity or authorization anomalies, >1% unexpected errors, sustained resource saturation or unbounded backlog. Remove the injection, reconcile receipts and external effects, then verify the next workflow. Never run destructive experiments against production without explicit approval and an approved recovery plan.
