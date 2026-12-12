ALTER TABLE "calendar_items" ADD COLUMN "taskCategory" TEXT;
CREATE INDEX "student_milestones_dueDate_idx" ON "student_milestones"("dueDate");
CREATE INDEX "vivas_scheduledDate_idx" ON "vivas"("scheduledDate");
CREATE INDEX "correction_orders_dueDate_idx" ON "correction_orders"("dueDate");
