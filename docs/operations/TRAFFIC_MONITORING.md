# Administrator traffic monitoring

The coordinator can inspect service status and the notification queue. University IT owns infrastructure maintenance, credentials and [deployment](GATED_SUPABASE_RELEASE.md). The dashboard check is independent of the protected `system:doctor` command.

Open **Traffic Monitoring** from the administrator dashboard or visit `/dashboard/admin/monitoring`. The page and `GET /api/admin/monitoring/traffic` require the `ADMINISTRATOR` role. The API serves private, non-cacheable responses. Filters accept `range=1h|6h|24h` and `group=all|APPLICATIONS|AUTHENTICATION|DASHBOARD|LIFECYCLE`. The default is one hour across all covered routes.

Choose a metric card to switch the main chart. Select an interval to see its requests, 5xx rate, p95 duration and HTTP 429 count together. The chart supports arrow keys, Home and End, and the interval table exposes the same values. A disabled collector opens a labeled sample view, which uses a fixed fictional period and the same filters. With collection enabled, use **View sample data** and **Back to live** to switch modes.

## Operations tools

- **Run system check** reads PostgreSQL on demand, shows the collector configuration and whether its table exists, and reports the latest daily maintenance run and recoverable notification counts. The reported database duration is for the storage check query. The result reflects the time of the check.
- **Export live CSV** downloads the current route group and range, including UTC interval and read timestamps. Missing values appear as blank fields. The 5xx rate is a ratio. The p95 limit and overflow flag preserve the chart's latency bucket semantics. The export is available when the live view has observations.
- **Notification Recovery** opens the existing queue where administrators can requeue failed or dead-letter deliveries. The status counts from the system check open the matching queue filters. **Notification Log** opens delivery history.

## Coverage

| Route group | Methods and handlers measured |
| --- | --- |
| Public applications | POST `/api/applications`, GET `/api/public/supervisors` |
| Authentication | GET `/api/auth/me`, POST/PATCH/DELETE `/api/auth/session` |
| Dashboard summaries | GET `/api/dashboard/[role]/summary` |
| Lifecycle | GET/POST `/api/proposals`, GET/POST `/api/student/progress-reports` |

Collection observes these Next.js handlers when they return HTTP responses, including rejected authentication and rate-limited responses. It also counts HEAD requests that Next.js delegates to a covered GET handler. Page rendering, monitoring refreshes, cache hits that bypass handlers, direct Firebase and Supabase Storage traffic, framework-generated OPTIONS and 405 responses, exceptions that escape the handler, and host-generated timeouts are outside the coverage. Application-returned 504s contribute to the 5xx metric.

The counters use successfully persisted observations. Collection applies no intentional sampling or extrapolation. Failed and capacity-limited writes can lower recorded counts and skew rates or latency. Sentry still captures exceptions separately. Its runtime DSNs are optional and its configured trace sample rates default to zero.

## Metric definitions

| Signal | Definition |
| --- | --- |
| Requests and requests per minute | Recorded responses and recorded responses divided by minutes in the window. |
| 5xx count and rate | Responses with status 500–599, divided by recorded responses from the same routes and time window for the rate. Zero recorded requests yields an unavailable rate. |
| HTTP 429 | Recorded responses with exact status 429. |
| p95 duration | Nearest-rank bucket after merging histogram counts across selected minutes and routes. Requires 20 observations per displayed window or interval. Upper bounds in milliseconds are 25, 50, 100, 200, 350, 500, 750, 1,000, 2,000, 5,000 and 10,000, followed by an overflow bucket. Timing starts at handler entry and ends when the handler returns a response. It excludes response transmission and background collection. |

Requests are grouped by their UTC completion minute. The window ends at the start of the current minute. Charts use 5-, 15- or 60-minute intervals for the 1-, 6- or 24-hour window. An interval with zero recorded activity across all covered routes is missing. A selected group can show zero recorded responses when another group has observations in the interval. The read time and latest recorded observation are displayed separately. Observations older than five minutes are marked stale. Quiet periods and collection interruptions can both produce stale or missing readings. The page polls every minute while visible and supports manual refresh and retry.

Network throughput and congestion are unavailable in this dashboard. [Vercel Observability](https://vercel.com/docs/observability) documents CDN request counts, function events and data transfer. Integration would require verified project access and a feed with documented coverage, units, cache treatment and any sampling. To show network congestion, obtain authorized measurements of link utilization, queueing or packet loss for the relevant network boundary.

## Enablement and retention

1. Apply the migration under the [repository database gates](./CI_AND_MIGRATION_GATES.md). Use environment-specific databases for deployments that collect traffic.
2. Set the server-only `TRAFFIC_MONITORING_ENABLED=true` on the intended environment. The default is disabled.
3. Confirm that the existing daily `/api/cron/maintenance` run succeeds and that its result records `trafficRetention.removed`. A `retryRequired` result is retried on the next scheduled day. Cleanup runs even when collection is disabled. The nominal retention is seven days, with up to one day of normal scheduling lag.
4. On an authorized isolated staging deployment, make a few requests to the covered routes and compare the expected counts, statuses and durations after the minute closes. Confirm the deployment's Vercel background work completes and check the outcome alongside PostgreSQL connection usage. Measure deployed coverage and drops before relying on rates for operational decisions.

Collection writes a single atomic update per recorded response after the handler returns. Each process runs at most two concurrent writes and queues up to eight additional observations for short bursts. Pool acquisition has a 150 ms limit, transactions an 800 ms limit and SQL statements a 500 ms limit. The maximum read is 5,760 minute/group rows for 24 hours across all groups. A healthy daily cleanup keeps storage to roughly 40,320 minute/group rows plus scheduling lag. The data contains group, aggregate counts, histogram bins and timestamps. It has no request URL, query, identifiers, credentials, payloads or academic records.

If reads fail, check migration status and PostgreSQL availability. If the collector drops observations, the server emits a rate-limited warning. Disable collection with the environment flag if it competes for database resources. A stale status by itself indicates the age of the data.
