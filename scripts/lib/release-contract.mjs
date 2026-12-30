import { trustedAuthOrigin } from "../../src/lib/auth/email-actions.ts";

// Fail closed if a release targets a different Supabase project.
function parsed(value, label) {
  try { return new URL(value); }
  catch { throw new Error(`${label} must be a valid URL.`); }
}

export function validateReleaseTarget(env) {
  const ref = env.RELEASE_SUPABASE_PROJECT_REF?.trim();
  if (!ref || !/^[a-z0-9]{20}$/.test(ref)) throw new Error('Set RELEASE_SUPABASE_PROJECT_REF to the reviewed project reference.');
  const storage = parsed(env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL, 'Supabase URL');
  if (storage.protocol !== 'https:' || storage.hostname !== `${ref}.supabase.co` || storage.username || storage.password || storage.port) {
    throw new Error('Storage URL does not match the reviewed Supabase project.');
  }
  if (env.NEXT_PUBLIC_SUPABASE_URL && parsed(env.NEXT_PUBLIC_SUPABASE_URL, 'Public Supabase URL').origin !== storage.origin) {
    throw new Error('Public and server Supabase URLs disagree.');
  }
  if (storage.pathname !== '/' || storage.search || storage.hash) throw new Error('Use a clean Supabase origin.');
  const runtime = parsed(env.DATABASE_URL, 'DATABASE_URL');
  const migration = parsed(env.RELEASE_DATABASE_URL || env.DATABASE_URL, 'Migration database URL');
  for (const db of [runtime, migration]) {
    const direct = db.hostname === `db.${ref}.supabase.co`;
    const pool = db.hostname.endsWith('.pooler.supabase.com') && db.username.endsWith(`.${ref}`);
    const allowed = ['schema', 'sslmode', 'sslaccept', 'sslcert', 'pgbouncer', 'connection_limit', 'connect_timeout', 'pool_timeout', 'socket_timeout', 'application_name'];
    for (const key of db.searchParams.keys()) {
      if (!allowed.includes(key) || db.searchParams.getAll(key).length !== 1) throw new Error('Unexpected or repeated database connection parameter.');
    }
    if (!db.username || !db.password || db.hash || db.searchParams.get('sslmode') !== 'require') {
      throw new Error('Use a password-authenticated connection with sslmode=require.');
    }
    if (!['postgresql:', 'postgres:'].includes(db.protocol) || !(direct || pool) || db.pathname !== '/postgres' || (db.searchParams.get('schema') || 'public') !== 'public') {
      throw new Error('Database URL does not match the reviewed Supabase project and postgres/public schema.');
    }
  }
  if (!['5432','6543'].includes(runtime.port || '5432') ||
      (runtime.port === '6543' && runtime.searchParams.get('pgbouncer') !== 'true')) {
    throw new Error('Use session mode or transaction mode on 6543 with pgbouncer=true.');
  }
  if ((migration.port || '5432') !== '5432' || migration.searchParams.get('pgbouncer') === 'true') {
    throw new Error('Use a direct or session-pooler migration connection on port 5432, not transaction pooling.');
  }
  if (!env.SUPABASE_SERVICE_ROLE_KEY?.trim()) throw new Error('SUPABASE_SERVICE_ROLE_KEY is required.');
  return { ref, storageUrl: storage.origin, databaseUrl: migration.href };
}

export function requiredBuckets(env) {
  const academic = env.SUPABASE_STORAGE_BUCKET?.trim() || env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET?.trim();
  const buckets = [
    { purpose: 'Academic documents', name: academic },
    { purpose: 'Profile pictures', name: env.SUPABASE_PROFILE_STORAGE_BUCKET?.trim() },
    { purpose: 'Messaging attachments', name: env.SUPABASE_MESSAGING_STORAGE_BUCKET?.trim() },
  ];
  if (buckets.some(({ name }) => !/^[a-z0-9][a-z0-9._-]{0,99}$/i.test(name || '') || /replace[-_ ]?me|placeholder/i.test(name))) throw new Error('Configure three valid Supabase bucket names.');
  if (env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET?.trim() && env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET.trim() !== academic) throw new Error('Academic bucket aliases disagree.');
  if (new Set(buckets.map(({ name }) => name)).size !== buckets.length) throw new Error('Storage buckets must be distinct.');
  return buckets;
}

export function verifyPrivateBucket(bucket, expected) {
  if (!bucket || bucket.id !== expected.name || bucket.public !== false) throw new Error(`${expected.purpose}: missing, mismatched, or public bucket.`);
}

export function validateIdentityTarget(env) {
  const id = env.RELEASE_FIREBASE_PROJECT_ID;
  if (!id || env.FIREBASE_PROJECT_ID !== id || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID !== id ||
      !env.FIREBASE_CLIENT_EMAIL?.endsWith(`@${id}.iam.gserviceaccount.com`) || env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error('Check the reviewed Firebase project, service account and client project ID. Emulators are excluded.');
  }
  const origin = parsed(env.APP_BASE_URL, 'APP_BASE_URL');
  if (origin.href !== trustedAuthOrigin(origin.href) + '/' ||
      origin.href !== parsed(env.RELEASE_APP_URL, 'RELEASE_APP_URL').href) {
    throw new Error('Use the reviewed public HTTPS application origin for both app URLs.');
  }
  if (env.PGLMS_SEED_SAMPLE_DATA === 'true' || env.PGLMS_SEED_USERS_JSON?.trim() ||
      env.ALLOW_UNSCANNED_UPLOADS === 'true' || env.FILE_SCAN_MODE === 'structural') {
    throw new Error('Remove sample users and development-only upload settings from the hosted environment.');
  }
  return origin.origin;
}

export function compareTables(models, actual) {
  const expected = new Set(models.map((m) => m.dbName || m.name));
  const found = new Set(actual);
  return {
    expected: expected.size,
    actual: found.size,
    missing: [...expected].filter((name) => !found.has(name)).sort(),
    extra: [...found].filter((name) => !expected.has(name)).sort(),
  };
}
