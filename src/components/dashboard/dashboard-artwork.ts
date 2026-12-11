// Crop coordinates are percentages of the source canvas, with room for the artwork's edges.
type ArtworkCrop = readonly [
  sourceAspectRatio: number,
  left: number,
  top: number,
  width: number,
  height: number,
];

function illustration(
  path: string,
  opacity: readonly [light: number, dark: number],
  light: ArtworkCrop,
  dark = light,
) {
  return { path, light, dark, opacity: { light: opacity[0], dark: opacity[1] } };
}

export const dashboardArtwork = {
  applications: illustration(
    "Admin/Applications/applications",
    [0.82, 0.87],
    [1312 / 800, 8, 13, 84, 76],
    [1195 / 896, 9, 12, 87, 76],
  ),
  completionRecords: illustration(
    "Admin/Completion Records/completion-records",
    [0.82, 0.87],
    [1312 / 816, 20, 10, 56, 79],
  ),
  adminDepartmentProgress: illustration(
    "Admin/Department Progress/department-progress",
    [0.95, 0.78],
    [1408 / 752, 20, 16, 59, 76],
    [1408 / 752, 17, 16, 63, 70],
  ),
  adminDocuments: illustration("Admin/Documents/documents", [0.93, 0.87], [1232 / 864, 12, 8, 77, 78]),
  ethicsDocuments: illustration("Admin/Ethics Documents/ethics-documents", [0.90, 0.76], [1200 / 896, 13, 19, 74, 64]),
  examinerAssignments: illustration(
    "Admin/Examiner Assignments/examiner-assignments",
    [0.81, 0.94],
    [1296 / 816, 25, 15, 51, 76],
  ),
  finalizeTheses: illustration("Admin/Finalize Theses/finalize-theses", [0.91, 0.72], [1328 / 800, 19, 10, 65, 84]),
  manageUsers: illustration("Admin/Manage Users/manage-users", [0.85, 0.86], [1200 / 896, 21, 17, 58, 64]),
  notificationLog: illustration("Admin/Notification Log/notification-log", [0.90, 0.75], [1264 / 848, 11, 15, 79, 75]),
  // The message baked into the recovery image sits outside this crop.
  notificationRecovery: illustration(
    "Admin/Notification Recovery/notification-recovery",
    [0.84, 0.92],
    [1296 / 816, 7, 22, 46, 56],
  ),
  proposalApproval: illustration(
    "Admin/Proposal Approval/proposal-approval",
    [0.89, 0.94],
    [1264 / 848, 8, 11, 85, 81],
  ),
  scheduleVivas: illustration("Admin/Schedule Vivas/schedule-vivas", [0.94, 0.91], [1296 / 816, 31, 18, 40, 68]),
  supervisorAssignments: illustration(
    "Admin/Supervisor Assignments/supervisor-assignments",
    [0.91, 0.85],
    [1344 / 784, 13, 7, 79, 85],
  ),
  assignedProposals: illustration(
    "Examiner/Assigned Proposals/assigned-proposals",
    [0.83, 0.87],
    [1344 / 784, 12, 19, 77, 69],
  ),
  assignedVivas: illustration(
    "Examiner/Assigned Vivas/assigned-vivas",
    [0.93, 0.86],
    [1328 / 800, 13, 14, 74, 79],
    [1328 / 800, 4, 16, 93, 83],
  ),
  admissionDecisions: illustration(
    "HOD/Admission Decisions/admission-decisions",
    [0.90, 0.79],
    [1344 / 784, 8, 8, 88, 83],
  ),
  academicCompletion: illustration(
    "HOD/Completion Decisions/academic-completion",
    [0.96, 0.96],
    [1312 / 816, 14, 18, 72, 67],
  ),
  correctionCompletion: illustration(
    "HOD/Completion Decisions/correction-completion",
    [0.94, 0.79],
    [1264 / 848, 23, 20, 52, 65],
  ),
  examinationReadiness: illustration(
    "HOD/Examination Decisions/examination-decisions-examination-readiness",
    [0.90, 0.94],
    [1296 / 816, 14, 11, 76, 79],
  ),
  examinerConfirmations: illustration(
    "HOD/Examination Decisions/examination-decisions-examiner-confirmations",
    [0.90, 0.81],
    [1296 / 816, 6, 10, 91, 83],
  ),
  orderCorrections: illustration(
    "HOD/Examination Decisions/examination-decisions-order-corrections",
    [0.87, 0.78],
    [1296 / 816, 6, 13, 88, 77],
  ),
  vivaOutcomes: illustration(
    "HOD/Examination Decisions/examination-decisions-viva-outcomes",
    [0.93, 0.79],
    [1296 / 816, 15, 11, 69, 76],
  ),
  correctionReviews: illustration(
    "Shared/Correction Reviews/correction-reviews",
    [0.85, 0.85],
    [1312 / 816, 10, 20, 81, 67],
  ),
  departmentProgress: illustration(
    "Shared/Department Progress/department-progress",
    [0.92, 0.75],
    [1408 / 752, 9, 13, 81, 77],
  ),
  documents: illustration("Shared/Documents/documents", [0.94, 0.93], [1232 / 864, 14, 11, 74, 81]),
  ethicsRecords: illustration("Shared/Ethics Records/ethics-records", [0.90, 0.84], [1312 / 816, 13, 10, 76, 86]),
  notifications: illustration(
    "Shared/Notifications/notifications",
    [0.92, 0.89],
    [1200 / 896, 25, 29, 50, 45],
    [1200 / 896, 14, 30, 72, 52],
  ),
  overview: illustration("Shared/Overview/overview", [0.89, 0.94], [1264 / 848, 29, 18, 44, 70]),
  correctionPackage: illustration(
    "Student/Corrections/corrections-capped-pen",
    [0.87, 0.92],
    [1328 / 800, 6, 13, 88, 73],
  ),
  correctionOrder: illustration(
    "Student/Corrections/corrections-empty-mailer",
    [0.89, 0.85],
    [1296 / 816, 14, 14, 72, 74],
  ),
  ethicsApproval: illustration("Student/Ethics Approval/ethics-approval", [0.92, 0.78], [1328 / 800, 21, 9, 55, 84]),
  progressReports: illustration(
    "Student/Progress Reports/progress-reports",
    [0.95, 0.93],
    [1200 / 896, 34, 21, 34, 59],
  ),
  proposals: illustration("Student/Proposals/proposals", [0.93, 0.76], [1312 / 816, 8, 18, 85, 71]),
  thesisSubmission: illustration(
    "Student/Thesis Submission/thesis-submission",
    [0.88, 0.74],
    [1312 / 816, 0, 8, 100, 92],
  ),
  consentRequests: illustration(
    "Supervisor/Application Work/application-work-consent-requests",
    [0.86, 0.84],
    [1280 / 832, 16, 11, 71, 78],
  ),
  researchProposals: illustration(
    "Supervisor/Application Work/application-work-research-proposals",
    [0.93, 0.95],
    [1344 / 784, 7, 22, 86, 57],
  ),
  monitorProposals: illustration(
    "Supervisor/Monitor Proposals/monitor-proposals",
    [0.94, 0.95],
    [1328 / 800, 21, 15, 59, 73],
  ),
  monitorReports: illustration(
    "Supervisor/Monitor Reports/monitor-reports",
    [0.92, 0.94],
    [1344 / 784, 16, 23, 69, 61],
  ),
  studentRoster: illustration("Supervisor/Student Roster/student-roster", [0.89, 0.74], [1344 / 784, 4, 12, 92, 77]),
  thesisReadiness: illustration(
    "Supervisor/Thesis Readiness/thesis-readiness",
    [0.85, 0.80],
    [1328 / 800, 10, 12, 84, 76],
  ),
};
