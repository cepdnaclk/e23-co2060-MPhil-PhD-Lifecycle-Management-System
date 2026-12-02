export const MAINTENANCE_JOB_NAME = "department-maintenance";

export type OperationsSnapshot = {
  checkedAt: string;
  databaseQueryMs: number;
  collector: "disabled" | "storage-ready" | "storage-missing";
  maintenance: {
    status: "RUNNING" | "COMPLETED" | "FAILED";
    startedAt: string;
    finishedAt: string | null;
  } | null;
  notificationRecovery: {
    failed: number;
    deadLetter: number;
  };
};
