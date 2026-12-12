# University IT handover

Use this guide to install PGSMS for a department and hand the first account to its PG Coordinator. An existing department upgrading the application should follow the [release guide](GATED_SUPABASE_RELEASE.md). Keep its data and Firebase identities.

## Who owns each task

| Task | Responsible party | Access |
|---|---|---|
| Cloud accounts, credentials, backups, recovery, CI and deployment | University IT | Institution-owned provider accounts and a protected terminal |
| First invitation and troubleshooting before first sign-in | University IT | Installation commands below |
| Invite subsequent users, hand over coordination and deactivate accounts | PG Coordinator | Administrator dashboard, Manage Users |
| Admissions, assignments, scheduling and operational records | PG Coordinator | Administrator dashboard |
| Academic decisions | HOD and assigned academic reviewers | Their respective dashboards |

IT has no additional application role, dashboard or HTTP setup endpoint. Assign an academic role separately only when the person has those duties. Restrict cloud access to named IT staff, enable MFA and keep recovery codes and service credentials in the institution's secret store. Remove departing maintainers from GitHub, Vercel, Firebase, Supabase, SMTP and monitoring. Rotate any credentials they held.

## Prepare a new installation

1. Allocate separate Supabase and Firebase projects for staging and production. Use an empty, dedicated PostgreSQL `public` schema. Keep Supabase's managed schemas intact. Review [Supabase Data API permissions](https://supabase.com/docs/guides/api/securing-your-api) before exposing the project. PGSMS uses server-side Prisma and Firebase. It does not require anonymous SQL table access.
2. Enable Firebase Email/Password sign-in. Register the web app, provision the Admin service account for the same project and authorize the public application domain. Configure [email actions](../AUTH_EMAIL_ACTIONS.md). Reserve the administrator's institutional email without manually creating a Firebase login for it.
3. Provide an authenticated SMTP service with TLS, the public HTTPS application origin and secure random values for the rate-limit and cron secrets. For real document intake, configure the private HTTPS malware scanner before accepting files. See [scanner contract](CI_AND_MIGRATION_GATES.md). Without a scanner keep its URL and token blank, leave bypasses off and expect uploads to be unavailable.
4. On the IT workstation use Node 24.15.0 and the npm version in `package.json`. Check out the reviewed commit. Run the following from the repository root.

```sh
npm ci
npm run prisma:generate
```

Copy `.env.example` to an untracked `.env` **only on a new installation**. The IT commands use the production Next.js environment lookup. Shell variables take precedence over `.env.production.local`, `.env.local`, `.env.production` and `.env`. They do not load `.env.development.local`. Use an isolated terminal and check for inherited overrides.

| Setting | What to supply |
|---|---|
| `DATABASE_URL` | Runtime connection for the same project. Vercel uses the transaction pooler on 6543 with `sslmode=require&pgbouncer=true&connection_limit=1`. |
| `RELEASE_DATABASE_URL` | IT-only direct or session connection to database `postgres`, schema `public`, port 5432 and `sslmode=require`. Required when runtime uses 6543. Use a URL-encoded password. |
| `RELEASE_SUPABASE_PROJECT_REF` | Independently checked project reference from the Supabase dashboard |
| `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` | Matching `https://<project-ref>.supabase.co` origins |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key for this project |
| `RELEASE_FIREBASE_PROJECT_ID` | Independently checked project ID. Match both `FIREBASE_PROJECT_ID` and `NEXT_PUBLIC_FIREBASE_PROJECT_ID`. |
| Firebase settings | Complete the browser SDK settings and server-side client email and private key in the example. Keep the private key off the client. |
| `RELEASE_APP_URL`, `APP_BASE_URL` | Same public HTTPS origin, without a path or credentials |
| `SMTP_*`, `CRON_SECRET`, `PUBLIC_RATE_LIMIT_SECRET` | A TLS-capable mail relay and independent random secrets of at least 32 bytes |
| `FILE_SCAN_MODE`, `ALLOW_UNSCANNED_UPLOADS` | Remove the local structural setting and leave the bypass false. Supply both scanner variables together. |
| `PGLMS_SEED_SAMPLE_DATA`, `PGLMS_SEED_USERS_JSON` | Keep false and empty respectively. Sample seeding is restricted to local development. |

Remove unused placeholders. Keep `RELEASE_*`, `BOOTSTRAP_*` and migration approvals out of the running application. Populate Vercel's environment with the corresponding runtime settings before building. Never commit a completed environment file.

## Install and invite the first administrator

Check the destination mailbox with the department. The sign-in page and password setup page should be reachable before the recipient follows the invitation. When the application URL already serves this release, run the combined installer.

```sh
npm run system:setup -- --apply
npm run system:doctor
```

For the **very first Vercel deployment**, provision storage first, run [the production release](GATED_SUPABASE_RELEASE.md) against the empty database, then run the combined installer. The release verifies buckets and applies migrations without sending an invitation. The installer can reuse the empty migrated schema.

| Command | Effect |
|---|---|
| `npm run storage:setup -- --apply` | Create missing private buckets, verify names, privacy and restrictions. Keep existing objects and settings. |
| `npm run system:setup -- --apply` | Check targets, policy, Firebase and SMTP. Verify or create storage, apply guarded migrations, validate schema, insert missing programme rules and invite one administrator. |
| `npm run admin:bootstrap -- --apply` | Invite the first administrator on an already migrated database. Check the four programme rules and fill missing defaults. Does not provision storage. |
| `npm run admin:resend -- --apply` | Send a fresh password setup link to the same active, linked administrator before first sign-in. |
| `npm run system:doctor` | Verify configuration, Firebase, SMTP connectivity, bucket metadata, schema and migration status, rules and a linked administrator. No writes or test emails. |

Write commands without `--apply` display usage. The installer prompts for the full name, institutional email, optional department and a second entry of the email. For an isolated noninteractive job supply `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME` and optionally `BOOTSTRAP_ADMIN_DEPARTMENT` for that invocation. Resend needs only the email. Do not pass passwords or tokens on the command line.

The installer creates a new Firebase identity without a password, assigns the `ADMINISTRATOR` claim and creates the matching active user and administrator profile in one database transaction. The link goes directly to the recipient. If **any** app user already exists, first-admin creation stops. An existing Firebase address is never taken over. Contact the identity owner for review if a previous installation used that address.

### Private storage

| Setting | Default name | Limit per file | Contents |
|---|---|---|---|
| `SUPABASE_STORAGE_BUCKET` | `PGMS` | 50 MiB | PDF and ZIP academic documents. Application attachments have a separate 10 MiB limit. |
| `SUPABASE_PROFILE_STORAGE_BUCKET` | `pgsms-profile-avatars` | 4 MiB | WebP profile images encoded by the server |
| `SUPABASE_MESSAGING_STORAGE_BUCKET` | `pgsms-messaging` | 4 MiB | Scanned documents, images and optional voice notes |

If set, `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET` must match the academic bucket. The three buckets must be distinct and private. Check the project's global size limit. Review conflicts manually before changing an existing bucket. Do not empty a bucket as a repair. Voice requires a verified scanner and a separate rollout decision. See [messaging](DIRECT_MESSAGING.md).

## Accept the handover

1. Have the first PG Coordinator open the latest invitation, choose a password, sign in and verify **Manage Users**. Confirm that an ordinary account cannot use the admin routes.
2. Ask the coordinator to invite another authorized coordinator with **Create User → Administrator**. Check the second person's sign-in and role before they deactivate any departing administrator. Self-deactivation and removal of the last active linked administrator are blocked. Deactivation retains academic history.
3. In staging, verify real SMTP delivery, recovery, private upload and authorized download, access denial for an unrelated user, file scanning and scheduled maintenance. The doctor checks configuration and metadata. It cannot prove mailbox delivery, browser sign-in or scanner behavior.
4. Record the release SHA, environment owners, approved support contacts, backup location, last restore test and monitoring responsibilities. Keep the actual secrets and links out of the handover report.

## Recovery

- **SMTP failed after account creation.** The account remains linked. Check the relay and authorized domain, then use `admin:resend`. After first sign-in use **Forgot password**.
- **Interrupted installation.** Completed migrations and buckets remain. If the directory is empty, resolve the reported problem and rerun setup. If an identity exists without a matching record, compare the exact UID and email under change control. No automatic reassignment or deletion occurs on retry.
- **No administrator can sign in.** Verify the original mailbox owner, Firebase UID, enabled state, role claim, active database account and administrator profile. Recover the same identity through university account recovery or a reviewed restore. Never clear the users table to reopen setup.
- **Blocked deployment.** Check the release logs and [approval procedure](CI_AND_MIGRATION_GATES.md). Retain the last compatible artifact and recover the database and files from verified backups when necessary.
