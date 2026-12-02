BEGIN;

ALTER TABLE "direct_messages" ADD COLUMN "sendFingerprint" TEXT;
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_send_fingerprint_check"
  CHECK ("sendFingerprint" IS NULL OR "sendFingerprint" ~ '^[a-f0-9]{64}$');

-- PostgreSQL clears the optional reply reference while preserving the required conversation ID.
ALTER TABLE "direct_messages" DROP CONSTRAINT "direct_messages_conversationId_replyToSequence_fkey";
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_conversationId_replyToSequence_fkey"
  FOREIGN KEY ("conversationId", "replyToSequence") REFERENCES "direct_messages"("conversationId", "sequence")
  ON DELETE SET NULL ("replyToSequence") ON UPDATE NO ACTION;

CREATE TABLE "messaging_storage_deletions" (
  "objectKey" TEXT NOT NULL,
  "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "messaging_storage_deletions_pkey" PRIMARY KEY ("objectKey")
);
CREATE INDEX "messaging_storage_deletions_queuedAt_idx" ON "messaging_storage_deletions"("queuedAt");
ALTER TABLE "messaging_storage_deletions" ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION "queue_messaging_object_deletion"() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public."messaging_storage_deletions" ("objectKey") VALUES (OLD."objectKey")
  ON CONFLICT ("objectKey") DO NOTHING;
  RETURN OLD;
END
$$;
CREATE TRIGGER "queue_messaging_object_deletion"
  AFTER DELETE ON "messaging_attachments" FOR EACH ROW EXECUTE FUNCTION "queue_messaging_object_deletion"();

COMMIT;
