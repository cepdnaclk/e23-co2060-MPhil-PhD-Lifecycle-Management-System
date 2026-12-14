# Database and storage validation

**No schema change is required by these repairs.** The Prisma schema, all applied-history SQL files, storage libraries, business records and deployment guard were left intact. No migration or configuration was sent to a hosted target. Existing assistant-related quota history has no active handler and was left untouched.

## Executed in isolation

| Check | Observed result |
| --- | --- |
| Prisma client generation and validation | Passed. The existing composite SetNull warning remains. The reply reference uses column-specific nulling in the SQL migration. Preserve that detail. |
| Migration policy | Passed with 12 known production review flags. These require release review even though replay succeeds. |
| Fresh PostgreSQL 18 | Separate password-protected loopback cluster per run, empty test database, anonymous and authenticated client roles with simulated initial grants. All 27 migrations deployed in sequence. Status current and Prisma model diff empty. |
| First administrator | Independent installation test passed on an empty directory. Concurrent attempts resulted in one verified administrator, one mocked invitation, four programme rules and no sampled client table grants. |
| Database suites | 21 passed across student linkage, direct and group messaging, academic projection and planner HTTP behavior. Includes concurrent updates, assignment changes, reminders and media handling with simulated storage. |
| Populated behavior | A separate disposable database used the repository’s synthetic student and staff scenarios after migration. Verified planner, user directory, academic entry, and the dedicated lifecycle journey from milestones through archived graduation. Some records were inserted directly by the fixture. |
| Document integrity | The original lifecycle fixture received HTTP 400 without the required report upload. The revised fixture obtains a signed target, PUTs synthetic PDF bytes locally, finalizes via the report endpoint, checks a verified document linked to the assignment with the matching SHA-256, and supplies evidence metadata for the second examiner. |
| Profile and messaging media | Playwright exercised avatar crop, replacement, retirement and privacy, photo upload, simulated scanner rejection, preview, voice recording with synthetic audio, interruption and retry. The messaging-only microphone rule remains. |
| Isolation boundary | All browser identities, object storage and scanner responses were test doubles. Storage was a process-local in-memory service implementing the exercised Supabase calls. Objects, grants and fixture memberships have no production effect. All test servers and clusters reported shutdown. |

## Release hold

The prior read-only inspection of the configured PostgreSQL 17 project showed 26 matching migration entries and zero storage buckets. It did not establish the deployed target. The absent `20261212200000_isolate_application_tables` concerns grants. The earlier structural projections compared columns, constraints, foreign keys, index definitions, enums, functions, triggers and RLS. Their agreement with a clean replay cannot establish migration history or populated compatibility. This phase used no live credentials or hosted data to recheck those observations.

1. Identify the application build, database and all three private storage purposes. Establish custody of older documents before provisioning. Take target-specific backups and verify an independent recovery rehearsal.
2. Compare migration identifiers, checksums, grants, schema definitions and policies against the intended target. Test an approved sanitized populated copy, including message replies, examiner evidence, archived records and current versions. A clean seed after migration does not test an upgrade of existing records.
3. Resolve the 12 policy flags through the existing release process. If the isolation migration is still pending, review its exact grant impact and deployment order separately. Never fabricate a ledger row.
4. Verify historical object references, bucket privacy, scanner behavior, scoped downloads, retention and rollback with the actual staging providers. Check that sends, files and avatars stay private after membership or role changes.
5. Require separate authorization for production actions. Do not rely on the local fixture as evidence of real malware scanning, successful hosted transport or policy enforcement.
