import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { Prisma, PrismaClient } from "@prisma/client";
import { compareTables, validateIdentityTarget, validateReleaseTarget } from "./lib/release-contract.mjs";
import { provisionStorage, SetupError } from "./lib/installation.mjs";
import { validateEnvironment } from "./validate-environment.mjs";

const cli = "node_modules/prisma/build/index.js";

export function run(command, args, env) {
  // No database URL or invitation token in process arguments.
  const result = spawnSync(process.execPath, [command, ...args], { env, stdio: "inherit" });
  if (result.error || result.status !== 0) throw new SetupError("Command failed: " + [command, ...args].join(" "));
}

export function checkConfiguration(env) {
  const target = validateReleaseTarget(env);
  validateIdentityTarget(env);
  const { errors, warnings } = validateEnvironment(env, { validateHostedServer: true });
  if (errors.length) throw new SetupError(errors.join("\n"));
  for (const warning of warnings) console.warn(warning);
  return target;
}

export function storageClient(target, env) {
  return createClient(target.storageUrl, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage;
}

export function checkPolicy(env) {
  run(cli, ["validate"], env);
  run("scripts/check-migration-policy.mjs", [], env);
}

// Service-side access and signed URLs are the storage contract. Additional permissive
// policies require review even when a bucket is marked private.
export async function verifyStoragePolicies(prisma) {
  const [row] = await prisma.$queryRaw`
    SELECT
      (SELECT count(*)::int FROM pg_class
       WHERE relnamespace = 'storage'::regnamespace AND relname IN ('objects','buckets')
         AND relkind IN ('r','p') AND relrowsecurity) AS protected_tables,
      (SELECT count(*)::int FROM pg_policies
       WHERE schemaname = 'storage' AND tablename IN ('objects','buckets')
         AND permissive = 'PERMISSIVE') AS permissive_policies`;
  if (row?.protected_tables !== 2 || row.permissive_policies !== 0) {
    throw new SetupError("Review storage RLS and permissive policies before release.");
  }
}

export async function verifyDatabase(prisma, env) {
  run(cli, ["migrate", "status"], env);
  run(cli, ["migrate", "diff", "--from-schema-datasource", "prisma/schema.prisma",
    "--to-schema-datamodel", "prisma/schema.prisma", "--exit-code"], env);
  const [identity] = await prisma.$queryRaw`SELECT current_database() AS db, current_schema() AS schema`;
  if (identity?.db !== "postgres" || identity?.schema !== "public") throw new SetupError("Unexpected database or schema.");
  const tables = await prisma.$queryRaw`SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`;
  const result = compareTables(Prisma.dmmf.datamodel.models, tables.map((r) => r.table_name));
  if (result.missing.length || result.extra.length) throw new SetupError("Public tables differ from the expected application tables.");
  const exposed = await prisma.$queryRaw`SELECT 1 AS exposed
    FROM pg_tables t JOIN pg_roles r ON r.rolname IN ('anon', 'authenticated')
    WHERE t.schemaname = 'public' AND has_table_privilege(
      r.rolname, format('%I.%I', t.schemaname, t.tablename), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'
    ) LIMIT 1`;
  if (exposed.length) throw new SetupError("Review anonymous or authenticated Data API grants on the application tables.");
  console.log("Database verified, " + result.expected + " application tables.");
}

async function main() {
  const mode = process.argv[2] || "--verify";
  if (!["--preflight", "--verify", "--apply"].includes(mode) || process.argv.length > 3) {
    throw new SetupError("Usage: node scripts/release-backend.mjs [--preflight|--verify|--apply]");
  }
  const target = checkConfiguration(process.env);
  const env = { ...process.env, DATABASE_URL: target.databaseUrl };
  const storage = storageClient(target, env);
  console.log("Reviewed project", target.ref);
  await provisionStorage(storage, env);
  checkPolicy(env);
  const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
  try {
    await verifyStoragePolicies(prisma);
    if (mode !== "--verify") {
      if (!env.RELEASE_BACKUP?.trim() || !env.RELEASE_REHEARSAL?.trim()) {
        throw new SetupError("Record the backup and staging rehearsal before release.");
      }
      const [status] = await prisma.$queryRaw`SELECT EXISTS (
        SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
      ) AS populated`;
      if (status.populated && env.RELEASE_BACKUP.trim().toUpperCase() === "EMPTY") {
        throw new SetupError("A database with application tables needs a verified backup.");
      }
    }
    if (mode === "--preflight") return;
    if (mode === "--apply") run("scripts/deploy-migrations.mjs", [], env);
    await verifyDatabase(prisma, env);
    await verifyStoragePolicies(prisma);
    await provisionStorage(storage, env);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("Release blocked.", error instanceof SetupError ? error.message : "Verify project identifiers, URLs and credentials.");
    process.exitCode = 1;
  });
}
