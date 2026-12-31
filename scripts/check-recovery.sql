-- Aggregate-only consistency check. Run on an isolated, quiescent restore with psql -X -v ON_ERROR_STOP=1.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';

SELECT
  (SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS migrations,
  (SELECT count(*) FROM applications) AS applications,
  (SELECT count(*) FROM registrations) AS registrations,
  (SELECT count(*) FROM documents) AS documents,
  (SELECT count(*) FROM lifecycle_audit_events) AS audit_records,
  (SELECT count(*) FROM outbox_delivery_attempts) AS delivery_attempts,
  (SELECT count(*) FROM upload_sessions WHERE status = 'FINALIZED') AS receipts,
  (SELECT count(*) FROM staged_upload_files WHERE "documentId" IS NOT NULL) AS linked_files;

DO $$
BEGIN
  IF EXISTS (SELECT FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL) THEN
    RAISE EXCEPTION 'Unresolved migration';
  END IF;
  IF EXISTS (SELECT FROM upload_sessions WHERE status = 'FINALIZING'
             OR (status = 'FINALIZED' AND ("finalizedAt" IS NULL OR "finalizedEntityId" IS NULL))) THEN
    RAISE EXCEPTION 'Unresolved upload claim or incomplete receipt';
  END IF;
  IF EXISTS (
    SELECT FROM staged_upload_files f
    JOIN upload_sessions s ON s.id = f."uploadSessionId"
    LEFT JOIN documents d ON d.id = f."documentId"
    WHERE (s.status = 'FINALIZED' AND f.status <> 'REJECTED' AND d.id IS NULL)
       OR (f."documentId" IS NOT NULL AND (
         s.status <> 'FINALIZED' OR f.status <> 'VERIFIED' OR d.id IS NULL
         OR d."storagePath" IS DISTINCT FROM f."storagePath"
         OR d."checksumSha256" IS NULL OR d."checksumSha256" IS DISTINCT FROM f."actualSha256"
         OR d."sizeBytes" IS DISTINCT FROM f."actualSizeBytes"))
  ) THEN RAISE EXCEPTION 'Staged evidence does not match its document'; END IF;
  IF EXISTS (
    SELECT FROM admission_executions x
    LEFT JOIN applications a ON a.id = x."applicationId"
    LEFT JOIN registrations r ON r.id = x."registrationId"
    WHERE a."studentId" IS DISTINCT FROM x."studentId" OR r."studentId" IS DISTINCT FROM x."studentId"
  ) THEN RAISE EXCEPTION 'Admission and registration disagree'; END IF;
  IF EXISTS (
    SELECT FROM proposal_versions GROUP BY "researchProposalId" HAVING count(*) FILTER (WHERE "isCurrent") <> 1
  ) OR EXISTS (
    SELECT FROM thesis_versions GROUP BY "thesisId" HAVING count(*) FILTER (WHERE "isCurrent") <> 1
  ) THEN RAISE EXCEPTION 'Version history has an ambiguous current version'; END IF;
  IF EXISTS (
    SELECT FROM outbox_messages m JOIN outbox_delivery_attempts a ON a."outboxId" = m.id
    WHERE a.attempt > m.attempts
  ) THEN RAISE EXCEPTION 'Outbox attempt counter is behind its history'; END IF;
  IF EXISTS (
    SELECT FROM pg_tables t CROSS JOIN pg_roles r
    WHERE t.schemaname = 'public' AND r.rolname IN ('anon', 'authenticated')
    AND has_table_privilege(r.rolname, format('%I.%I', t.schemaname, t.tablename),
                            'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
  ) THEN RAISE EXCEPTION 'Unexpected direct grants on restored application tables'; END IF;
END $$;
COMMIT;
