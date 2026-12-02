import type { AppUserRole } from "@/types/auth";

export const helpQuestions: {
  role: AppUserRole | null;
  question: string;
  article: string;
  essential: RegExp;
  route: string;
}[] = [
  { role: null, question: "How do I submit an application?", article: "submit-application", essential: /PDF or ZIP files/, route: "/apply" },
  { role: null, question: "How do I reset my password or recover sign-in access?", article: "sign-in", essential: /assigned email address/, route: "/login" },
  { role: "STUDENT", question: "How do I submit a progress milestone report?", article: "student-progress", essential: /choose the available milestone/, route: "/dashboard/student/progress-reports" },
  { role: "SUPERVISOR", question: "How do I approve or return a submitted progress report?", article: "supervisor-progress", essential: /active primary supervisor/, route: "/dashboard/supervisor/progress-reports" },
  { role: "EXAMINER", question: "Where do I submit my independent thesis report and viva recommendation?", article: "examiner-viva", essential: /assigned thesis version/, route: "/dashboard/examiner/vivas" },
  { role: "ADMINISTRATOR", question: "How do I schedule a viva and check the examiner assignments?", article: "coordinator-viva", essential: /Head of Department confirms the assignment/, route: "/dashboard/admin/vivas/schedule" },
  { role: "HOD", question: "How do I record an admission decision after the proposal reviews?", article: "hod-admission", essential: /Approve, Request revision, or Reject/, route: "/dashboard/hod/applications" },
];
