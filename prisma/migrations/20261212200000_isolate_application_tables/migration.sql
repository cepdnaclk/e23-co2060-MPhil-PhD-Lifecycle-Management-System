-- Only the application server accesses these tables. Supabase Data API clients
-- must not be able to insert a role or read academic records directly.
-- Keep the migration usable on ordinary PostgreSQL and Prisma shadow databases.
DO $$
DECLARE
  schema_name text := current_schema();
  table_list text;
  client_role text;
BEGIN
  SELECT string_agg(format('%I.%I', schema_name, tablename), ', ')
    INTO table_list
    FROM pg_catalog.pg_tables
    WHERE schemaname = schema_name AND tablename IN (
      '_prisma_migrations',
      'account_avatars',
      'account_settings',
      'administrators',
      'admission_executions',
      'application_proposal_versions',
      'applications',
      'calendar_items',
      'calendar_progress',
      'calendar_watches',
      'correction_documents',
      'correction_orders',
      'correction_reviews',
      'correction_submissions',
      'direct_conversations',
      'direct_messages',
      'document_access_events',
      'document_migration_issues',
      'documents',
      'ethics_approvals',
      'ethics_workflow_decisions',
      'evaluation_forms',
      'examiners',
      'graduation_records',
      'hods',
      'lifecycle_audit_events',
      'maintenance_runs',
      'messaging_attachments',
      'messaging_changes',
      'messaging_feeds',
      'messaging_groups',
      'messaging_hidden_messages',
      'messaging_memberships',
      'messaging_preferences',
      'messaging_presence',
      'messaging_reactions',
      'messaging_storage_deletions',
      'notification_logs',
      'notifications',
      'outbox_delivery_attempts',
      'outbox_messages',
      'programme_completions',
      'programme_rules',
      'progress_report_versions',
      'progress_reports',
      'proposal_reviewer_assignments',
      'proposal_reviews',
      'proposal_versions',
      'public_request_rate_limits',
      'registrations',
      'research_proposals',
      'staged_upload_files',
      'student_archive_records',
      'student_milestones',
      'students',
      'supervisor_assignments',
      'supervisors',
      'theses',
      'thesis_examiner_assignments',
      'thesis_examiner_reports',
      'thesis_readiness_certifications',
      'thesis_versions',
      'traffic_minutes',
      'upload_sessions',
      'users',
      'viva_recommendations',
      'vivas'
    );
  EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC', table_list);
  FOR client_role IN SELECT rolname FROM pg_catalog.pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE %s FROM %I', table_list, client_role);
  END LOOP;
END $$;
