# Release PGSMS to Supabase and Vercel

University IT releases a tested commit from `main` through **Actions → Gated production release → Run workflow**. Merging code runs CI and CodeQL. Publishing requires a separate, deliberate production run. The [installer](HANDOVER.md) owns the first administrator and bucket creation. Release jobs never bootstrap users, seed fixtures, empty buckets or reset the database.

## Configure once

1. Protect `main`. Require CI quality, database migrations, browser smoke, secret scan, and CodeQL. Restrict workflow edits to reviewed changes. Inspect the [CI workflow](../../.github/workflows/ci.yml) and [release workflow](../../.github/workflows/release-production.yml).
2. Create the GitHub [production environment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments) named exactly `production`. Use the protected-branches deployment policy, protect main and require IT reviewers with self-approval disabled. The workflow accepts main only. Its approval check requires a merged PR with independent approval of the final head, explicit production protection and successful jobs for this exact main SHA. Missing evidence blocks release. Follow the [release checklist](../project-integrity/RELEASE_VERIFICATION_CHECKLIST.md). Keep production credentials in the protected environment, away from pull request jobs.
3. Confirm the Vercel project and team IDs and configure all [runtime settings](HANDOVER.md) in its Production environment. Test the production pull with an authorized operator. If a required sensitive variable cannot be downloaded, preflight stops. Do not publish it as a client variable or paste it into logs.
4. The checked-in [Vercel configuration](../../vercel.json) disables independent Git deployments from `main` and retains daily maintenance. Check for separate hooks or projects that publish the same branch. Give previews isolated resources. Verify [Vercel Git behavior](https://vercel.com/docs/project-configuration/git-configuration) before cutover.
5. Create the three buckets with `npm run storage:setup -- --apply` on the IT workstation for a new installation. Verify that the application uses Firebase and a server-side Prisma connection. The table access migration revokes direct Data API access for PUBLIC, anon and authenticated on the application tables. Review integrations using these roles before the first upgrade. Do not share this project's public schema with another application.

### GitHub production environment

| Kind | Name | Value |
|---|---|---|
| Variable | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | IDs from the reviewed Vercel project |
| Variable | `VERCEL_CLI_VERSION` | Exact tested CLI version, in the form `major.minor.patch` |
| Variable | `RELEASE_SUPABASE_PROJECT_REF` | 20-character Supabase reference |
| Variable | `RELEASE_FIREBASE_PROJECT_ID` | Firebase project ID matching browser and service account |
| Variable | `RELEASE_APP_URL` | Public HTTPS application origin matching `APP_BASE_URL` |
| Secret | `VERCEL_TOKEN` | Token scoped to the deployment team and project |
| Secret | `RELEASE_DATABASE_URL` | Dedicated direct or session-pooler PostgreSQL connection on port 5432 with `sslmode=require` |
| Secret | `PGSMS_MIGRATION_APPROVAL_JSON` | Only for pending blocked migrations on an existing schema. Remove after use. |

Use the project’s transaction pooler on 6543 with `pgbouncer=true` and `connection_limit=1` for the serverless runtime. Use the same database and schema in both URLs. See [Supabase's Prisma connection guide](https://supabase.com/docs/guides/database/prisma). Vercel supplies the server environment at build and runtime. Never add the database migration credential to browser configuration.

## From a local implementation to production

1. Set `DATABASE_URL` to a disposable local PostgreSQL database. Edit `prisma/schema.prisma`. For a model change run `npm run prisma:migrate -- --name describe_the_change`. Review the SQL, access grants and data impact. Use an additive migration first when old and new releases must coexist.
2. Commit the schema, new migration, code, tests and operational changes together. Preserve previously applied migrations. Run `npm run prisma:migrate:check`, `npm run test:operations`, `npm test`, `npm run typecheck`, `npm run lint` and a configured production build. Confirm behavior on a sanitized staging copy, including permission checks, uploads and recovery.
3. Merge through the reviewed workflow. Wait for the push runs of CI and CodeQL to succeed on the exact current `main` SHA. CI uses disposable PostgreSQL. It runs concurrent first-admin attempts with fake Firebase and email, followed by the real database integration suite.
4. Verify a restorable database backup and independent file backup. Record the rehearsal reference. Use `EMPTY` as the backup entry only for a new target with no app tables. For a pending blocked migration, follow the [approval procedure](CI_AND_MIGRATION_GATES.md). Project-specific fingerprints include the Supabase tenant on shared poolers. Regenerate any old approval against the new fingerprint.
5. Dispatch from `main`, enter `RELEASE` and the backup and rehearsal references. Use opaque ticket IDs only. Reviewers verify the evidence and target independently. GitHub stores the input values with the run.
6. The job checks the exact HEAD, installs locked dependencies, reruns operations tests, pulls the intended project settings, verifies targets and bucket privacy, and [builds a prebuilt Vercel artifact](https://vercel.com/kb/guide/how-can-i-use-github-actions-with-vercel). It rechecks HEAD before the guarded migration and again before publishing. It checks migration status, schema drift, application table inventory and direct client grants. A stale commit stops. Only one release runs at a time.
7. After publication, HTTP checks cover the landing page, login, application form and supervisor list API. Chromium checks the public pages. Check the Action result and Vercel deployment, then verify account access, email, file service, [daily maintenance](VERCEL_MAINTENANCE_CRON.md) and [calendar reminders](CALENDAR.md). For a new system complete the [first invitation](HANDOVER.md). Run `npm run system:doctor` from the protected workstation after setup.

## Failure and rollback

A failed preflight or build prevents migration. A migration failure prevents publication. Inspect the target ledger and backup before any retry. If the branch moved after a migration, reconcile the actual database state with the new head. Never reset the hosted database or mark a failed migration as applied without validating its effects.

A failed smoke test occurs **after publication**. Check monitoring and isolate affected workflows. Promote the last known compatible Vercel deployment if safe. Database migrations are independent of application rollback. Use a reviewed forward repair or the tested restore plan for data problems. Reconcile Storage and Firebase separately. Record the incident and subsequent verification.
