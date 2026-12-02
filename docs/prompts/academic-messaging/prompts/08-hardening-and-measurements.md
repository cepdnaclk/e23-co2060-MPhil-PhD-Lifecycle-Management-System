# Hardening and measurements

**Objective** Strengthen the integrated system and produce reproducible security, responsiveness and performance evidence.

## Starting point

Use stages 01–07, [target validation and performance budgets](../audit/04-architecture-and-validation.md), project test scripts and [CI policy](../../../operations/CI_AND_MIGRATION_GATES.md). Use only synthetic accounts and approved test infrastructure.

## Work

1. Review membership, author policies and live eligibility in every sensitive operation, including nested group and file paths. Verify input limits, session and origin requirements, safe React text rendering, storage isolation, no-store responses, event rate limits and bounded audit metadata. Inspect cache, telemetry and notification payloads for sensitive data.
2. Run denial fixtures for cross-account access, stale roles, deactivation, blocked group changes, wrong viewer IDs, unavailable reply files, invalid session routes and revoked file/stream access. Confirm appropriate denied states in browser and backend. Check race recovery for file publication, reads and duplicate requests.
3. Measure initial loads, history, search, persisted send latency, commit-to-visible latency, reconnection, uploads, scroll and memory under the agreed synthetic workload. Record database query plans, query/connection counts, subscription volume, idle-network usage and per-environment conditions. Fix measured bottlenecks before retesting.
4. Inspect theme, contrast, browser zoom, mobile keyboard, screen reader, reduced motion, denied permissions, empty states and long-content layout. Record reproducible browser/device variants and synthetic screenshots for review.

## Acceptance checks

- Evidence covers security, privacy and failure recovery of all approved capabilities through normal test APIs and scoped fixtures. No real academic records or credentials appear in results or recordings.
- Measurements include sample sizes, p50/p95, network conditions, dataset sizes and clear pass or fail against reviewed budgets. Compare to baseline and document repeatable commands.
- UI checks cover desktop, laptop, tablet, mobile, all required zoom levels, both themes and all interface states. Fix regressions and retest before release validation.
