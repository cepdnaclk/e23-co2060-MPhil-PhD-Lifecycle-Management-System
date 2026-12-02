# Foundation and migration

**Objective** Add a compatible messaging model and one server policy without losing existing direct conversations.

## Starting point

Start from the approved [scope](../audit/03-scope-and-permissions.md) and [architecture](../audit/04-architecture-and-validation.md). Inspect `prisma/schema.prisma`, `prisma/migrations/20261202130000_direct_messaging/`, `src/lib/messages/`, `src/lib/firebase/auth.ts`, `src/lib/firebase/with-auth.ts` and the migration policy. Read the installed Next.js Route Handler and caching guides. Confirm stage 00 evidence in [progress.md](../progress.md).

## Work

1. Implement additive thread, member, message, preference, event and approved dependent structures in dependency order. Bind canonical IDs, canonical unordered direct pairs, member intervals, message sequence, retry identity, original-message references and ownership by database constraints where possible. Index actual list, search, history and delta paths. Keep public database access restricted.
2. Extract the shared policy for active users, direct discovery, thread membership, committee or Department group eligibility, author operations, protected assets and personal state. Reuse server auth, CSRF, bounded Zod contracts, status responses, private caching rules and database-backed limits.
3. Write and rehearse the additive backfill and cutover. Preserve direct pair IDs, order, timestamps, message text and retry keys, empty pairs and monotonic viewer read watermarks. Decide one writer and document the rollback boundary.
4. Seed synthetic roles and complete the focused real PostgreSQL tests before adding dependent UI. Update the actual data diagram and [progress.md](../progress.md).

## Acceptance checks

- Empty and populated fixture migrations preserve row counts, identifiers, unread counts, canonical pair uniqueness, retry behavior and protected role permissions. Record schema drift and restore or rollback evidence.
- Parallel creates resolve to one pair. Duplicate sends retain one message. Concurrent read updates retain the maximum eligible sequence.
- Invalid or inactive sessions, unauthorized viewers and unintended database roles receive denied responses, without protected records in results.
- Run Prisma generation, validation and migration-policy checks on the exact migration bytes. Document any existing Windows line-ending or deploy-wrapper limitations using the migration policy.
