# Supervisor directory connection failure investigation

**Outcome** The original 36 failures in 1,000 requests at 500 concurrency were TCP connection refusals before the HTTP handler. After isolating socket acceptance and request generation, all three repeated stress runs finished without a refusal or HTTP error. Three tests on established sockets served 10,000 simultaneous virtual users each. At that size p95 ranged from 6.92 to 9.93 seconds. The final test had only 3 MiB of margin against the lab's memory threshold. Do not use this result as a production capacity target.

The fix is confined to [the isolated benchmark](../../scripts/reliability-benchmark.mjs). No production routing, database configuration, Windows networking setting, dependency or application response was changed. The lab used the candidate based on `aa1b221704ec18daee788a68f78cf77ac14fc3f0`. The [44 stage records](DIRECTORY_LOAD_RESULTS.csv) include the failures and the repeated successes.

## Diagnosis

The old generator issued asynchronous fetches on the same Node.js event loop that had to accept them. The client could spend the listener's available time opening more connections. It also counted promises as active before determining which requests reached the server. The following controls separate those effects.

1. **Observe the unchanged workload.** In a fresh isolated production build with 100 synthetic supervisors, count client connection attempts and refusals using Node's Undici diagnostic channels. Count accepted sockets and HTTP requests on the server. At the 500 stage the client opened 286 connections, the listener accepted 250, and 36 failed with `ECONNREFUSED`. It received 964 HTTP requests out of 1,000 attempts. Existing connections were reused. No HTTP error or PostgreSQL error accounted for these 36 losses.
2. **Remove the application.** A temporary loopback TCP server immediately wrote a small response. Sharing one event loop, it accepted all 200 new sockets, then 232 of 250 and 232 of 500 in separate bursts. A requested backlog of 2,048 still accepted only 232 of 500. With a separate client process the same trivial listener accepted 500 of 500 in one burst and 500 of 500 in groups of 64. The observed 232 is specific to this host and experiment.
3. **Separate the generator and Next.js.** The two direct runs now received all 1,000 requests at 500 concurrency. At 1,000 concurrency, 1,164 of 2,000 and 496 of 2,000 attempts were refused while the application process also serviced the listener. That is a second limit. The raw control remains available as `direct`. A direct server with a larger backlog is available as `ramp`.
4. **Separate acceptance from handler work.** The `stress` profile uses a [Node cluster primary](../../scripts/lib/reliability-listener.mjs) to accept connections and hand sockets to exactly one [Next.js worker](../../scripts/lib/reliability-server.mjs). The client is a third process. There are no HTTP retries, response caches in the listener or additional application replicas. The same on-demand burst succeeded in three fresh invocations. This evidence points to delayed acceptance under event-loop contention on this machine. It does not identify an exact Windows kernel setting or establish a hosted defect.

## On-demand connection test

The client used fetch and the same closed-loop stages as the original experiment. Each worker sends its next request when the previous one finishes. Client latency includes connection establishment when required, HTTP and JSON parsing. The deadline was ten seconds. Results below are ranges across three independent runs. Throughput is attempted requests per second. No higher stage was attempted after a failed gate in the same run.

| Concurrent clients | Attempts per run | Total failed / attempts | p95 range ms | p99 range ms | Requests/s |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 1,000 | 0 / 3,000 | 1,035–1,207 | 1,103–1,275 | 715–745 |
| 1,000 | 2,000 | 0 / 6,000 | 2,239–2,367 | 2,394–2,509 | 688–734 |

Including the 100 and 250 stages, these three runs completed 12,750 of 12,750 requests. The dedicated listener added 49–54 MiB sampled RSS at the two largest stages and adds socket handoff work. A managed host may already isolate ingress. Evaluate the actual deployment with independent generators before changing that infrastructure.

## Simultaneous connected users

For the `concurrent` profile, [the cohort client](../../scripts/lib/reliability-cohort.mjs) opens up to 64 TCP handshakes per batch and confirms the server has accepted each batch. It retains a dedicated HTTP/1.1 connection per virtual user. A wave sends one directory read per user, without a cap of 64 on HTTP work. Every read shares a start time and a ten-second deadline. Timing includes the cost of issuing the batch and reading the full body. Setup is reported separately. The client compares each successful body with the known directory returned at warmup. There is no retry or HTTP pipelining. This profile uses the direct single Next.js process on established connections, with a 60-second server keep-alive to preserve idle sockets between waves.

Two complete progressions each exercised 20,500 requests. The first 10,000 stage had no errors, p95 6,916 ms, p99 6,934 ms and 1,441 requests/s. The second progression added a client request-write counter to distinguish actual writes from pending promises. The measurements below are from that second run.

| Users | Added sockets | Setup ms | Failures | p50 ms | p95 ms | p99 ms | Requests/s | Peak open HTTP requests at server | Server / client MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 500 | 109 | 0 | 641 | 658 | 659 | 755 | 347 | 241 / 87 |
| 500 | 0 | 0 | 0 | 442 | 454 | 454 | 1,100 | 311 | 298 / 101 |
| 1,000 | 500 | 112 | 0 | 752 | 780 | 782 | 1,278 | 759 | 344 / 124 |
| 1,000 | 0 | 0 | 0 | 694 | 713 | 714 | 1,400 | 782 | 393 / 138 |
| 2,500 | 1,500 | 335 | 0 | 1,824 | 1,885 | 1,891 | 1,321 | 2,298 | 514 / 208 |
| 5,000 | 2,500 | 707 | 0 | 1,909 | 3,722 | 3,730 | 1,340 | 2,471 | 718 / 320 |
| 10,000 | 5,000 | 1,695 | 0 | 6,714 | 6,970 | 6,987 | 1,430 | 6,043 | 1,064 / 400 |

The last wave had 10,000 distinct client ports, 10,000 requests written and outstanding at the client, 10,000 received and 10,000 finished on the server. The final client write completed at 620 ms. The server processed requests as they arrived, with at most 6,043 simultaneously open HTTP requests. Connection preparation added 1,695 ms for the final 5,000 sockets. This measures users on established sessions. A simultaneous cold start of 10,000 TCP connections was not tested.

**Capacity caution** The server recorded 1,174 ms of maximum event-loop delay at 10,000. The sum of the two sampled RSS peaks was 1,464 MiB, leaving 72 MiB below the benchmark stop threshold. This excludes PostgreSQL and OS memory. Throughput increased only about 7% from 5,000 to 10,000 while p95 increased about 87%. Further single-worker load is a poor trade until response time and resource headroom improve. Test replicated ingress and any authorized public directory cache against a real freshness requirement. Keep protected data out of shared caches. No authenticated user, document write, mixed workflow, cross-region, TLS, live provider or production capacity claim follows from this test.

### Connected users with the dedicated listener

The third progression used the same dedicated acceptor and single Next.js worker as the corrected on-demand stress test. All 20,500 requests completed with matching bodies. The warm connections were established before each measured wave. For 500 and 1,000 the table shows both waves. The memory column sums the sampled client, listener and worker peaks.

| Connected users | Requests | Errors | p95 ms | p99 ms | Peak sum MiB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 500 × 2 | 0 | 762 / 579 | 765 / 581 | 380 / 449 |
| 1,000 | 1,000 × 2 | 0 | 1,031 / 996 | 1,034 / 1,001 | 520 / 582 |
| 2,500 | 2,500 | 0 | 2,671 | 2,676 | 718 |
| 5,000 | 5,000 | 0 | 5,204 | 5,236 | 1,018 |
| 10,000 | 10,000 | 0 | 9,931 | 9,951 | 1,533 |

At 10,000 users the final 5,000 handshakes took 2,346 ms. After release, the client finished writing all 10,000 requests on 10,000 distinct sockets in 931 ms before receiving the first complete response. The worker received and finished all 10,000, with 6,022 open HTTP requests at peak. Throughput reached 1,005 requests/s. The worker's maximum event-loop delay reached 1,444 ms. The 1,533 MiB sum comprised 1,103 MiB for Next.js, 52 MiB for the listener and 378 MiB for the generator. At the stage boundary 1,766 MiB of system RAM was free.

**Operational limit** The p99 margin to the ten-second deadline was only 49 ms. This comparison ran later on the same host with different available resources. The observed latency difference cannot be attributed to the listener alone. The listener addresses socket acceptance. It does not create additional application processing capacity. No larger run was attempted.

## Reproduce and interpret

Use [the isolated lab instructions and fixture](RELIABILITY_EVIDENCE.md#repeat-the-lab-safely). This run used Windows, Node 24.15.0, Next.js 16.4.6, Prisma 5.22, a clean offline dependency installation and a newly migrated local PostgreSQL database. The generator only starts its own loopback listener. The target is `GET /api/public/supervisors` with the same 100 active synthetic users, six Prisma connections, two-second connect and pool budgets and traffic metrics disabled. After testing, the consistency query returned 27 migrations and zero academic records, the 100 active users and 100 supervisor profiles remained, and no benchmark database connection remained open.

Run separately from the disposable build directory after setting the synthetic environment. Avoid overlapping runs or background tests.

~~~bash
node scripts/reliability-benchmark.mjs stress
node scripts/reliability-benchmark.mjs concurrent
node scripts/reliability-benchmark.mjs concurrent-listener
~~~

- The optional `direct` and `ramp` diagnostic controls can fail. Run them separately and retain the failure counts. `population` remains a paced arrival test with at most 250 workers.
- Every stage checks failure counts, refusals, server received and completed totals, pending requests, sum of sampled process RSS peaks ≤1,536 MiB and available system memory ≥1 GiB. A cohort also requires the expected distinct sockets and outstanding writes, with no additional accept during the timed wave. A failed check returns nonzero and stops escalation. These are lab stop thresholds, separate from service objectives.
- CSV p50, p95, p99, setup, last write and lag are milliseconds. CPU is process core equivalents. RSS is sampled in MiB. Blank fields were not measured or do not apply. `opened` and `refused` are client diagnostics. `accepted` is the worker's new sockets during the measured interval. `peakHandlers` is the highest number of HTTP requests between receipt and response close. `peakIssued` counts finished client writes with an outstanding response in the second and third progressions. The first progression only tracked assignment, so that field is blank. Rows with errors include failed attempt times in their latency distributions.
- [Regression tests](../../tests/unit/reliability-benchmark.test.mjs) hold responses until 70 simultaneous requests arrive, verify reuse of the same distinct sockets, reject altered and failed responses without retries, enforce a common deadline and reject cohorts above the ceiling.
