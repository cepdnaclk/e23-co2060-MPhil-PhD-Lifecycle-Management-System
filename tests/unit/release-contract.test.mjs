import { test } from 'vitest';
import assert from 'node:assert/strict';
import { validateReleaseTarget, requiredBuckets, verifyPrivateBucket, compareTables } from '../../scripts/lib/release-contract.mjs';

const ref = 'abcdefghijklmnopqrst';
const env = {
  RELEASE_SUPABASE_PROJECT_REF: ref,
  SUPABASE_URL: `https://${ref}.supabase.co`,
  DATABASE_URL: `postgresql://postgres.${ref}:secret@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?schema=public&sslmode=require`,
  SUPABASE_SERVICE_ROLE_KEY: 'test-only',
  SUPABASE_STORAGE_BUCKET: 'PGMS',
  SUPABASE_PROFILE_STORAGE_BUCKET: 'avatars',
  SUPABASE_MESSAGING_STORAGE_BUCKET: 'messages',
};

test('accepts direct and session pooler URLs', () => {
  assert.equal(validateReleaseTarget(env).ref, ref);
  assert.equal(validateReleaseTarget({ ...env, DATABASE_URL: `postgresql://postgres:secret@db.${ref}.supabase.co:5432/postgres?sslmode=require` }).ref, ref);
});
test('rejects wrong project, schema, and transaction pooler for migrations', () => {
  for (const DATABASE_URL of [env.DATABASE_URL.replace(ref, 'differentproject0000'), env.DATABASE_URL.replace('schema=public', 'schema=private'), env.DATABASE_URL.replace('5432', '6543')]) {
    assert.throws(() => validateReleaseTarget({ ...env, DATABASE_URL }));
  }
  assert.throws(() => validateReleaseTarget({ ...env, SUPABASE_URL: 'https://wrong.supabase.co' }));
  assert.throws(() => validateReleaseTarget({ ...env, NEXT_PUBLIC_SUPABASE_URL: 'https://wrong.supabase.co' }));
});
test('allows runtime transaction pooler only with matching dedicated migration URL', () => {
  assert.equal(validateReleaseTarget({ ...env, DATABASE_URL: env.DATABASE_URL.replace('5432', '6543') + '&pgbouncer=true', RELEASE_DATABASE_URL: env.DATABASE_URL }).ref, ref);
});
test('requires three distinct configured buckets', () => {
  assert.equal(requiredBuckets(env).length, 3);
  assert.throws(() => requiredBuckets({ ...env, SUPABASE_PROFILE_STORAGE_BUCKET: '' }));
  assert.throws(() => requiredBuckets({ ...env, SUPABASE_MESSAGING_STORAGE_BUCKET: 'PGMS' }));
});
test('rejects missing/public/mismatched buckets', () => {
  const expected = requiredBuckets(env)[0];
  assert.doesNotThrow(() => verifyPrivateBucket({ id: 'PGMS', public: false }, expected));
  for (const bucket of [null, { id: 'PGMS', public: true }, { id: 'other', public: false }]) assert.throws(() => verifyPrivateBucket(bucket, expected));
});
test('uses mapped table names and catches missing and extra tables', () => {
  assert.deepEqual(compareTables([{ name: 'User', dbName: 'users' }, { name: 'Calendar' }], ['users', 'unexpected']), { expected: 2, actual: 2, missing: ['Calendar'], extra: ['unexpected'] });
});
