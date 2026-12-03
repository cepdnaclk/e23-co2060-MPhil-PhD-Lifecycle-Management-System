import type { DashboardRole } from "@/types/dashboard";

export type AssistantContext = {
  label: string;
  greeting: string;
  suggestions: { label: string; question: string }[];
};

const roleContexts: Record<DashboardRole, AssistantContext> = {
  student: {
    label: "Student workspace",
    greeting: "Hello! What are we working on today? I can help you find your way through your postgraduate tasks.",
    suggestions: [
      { label: "Progress reports", question: "How do I submit a progress milestone report?" },
      { label: "Proposal steps", question: "How do I submit or revise a student proposal?" },
      { label: "Thesis readiness", question: "How do I request readiness and submit a thesis?" },
    ],
  },
  supervisor: {
    label: "Supervisor workspace",
    greeting: "Hello! What are we working on today? I can guide you through the supervision workflows.",
    suggestions: [
      { label: "Review progress", question: "How do I review assigned students and progress reports?" },
      { label: "Application consent", question: "How do I record proposed-supervisor consent?" },
      { label: "Certify readiness", question: "How do I certify thesis readiness or corrections?" },
    ],
  },
  examiner: {
    label: "Examiner workspace",
    greeting: "Hello! What are we working on today? I can explain the steps for your examination responsibilities.",
    suggestions: [
      { label: "Proposal review", question: "How do I review an assigned application proposal?" },
      { label: "Thesis reports", question: "How do I submit a thesis report and viva recommendation?" },
      { label: "Correction review", question: "How do I review required thesis corrections?" },
    ],
  },
  admin: {
    label: "Administrator workspace",
    greeting: "Hello! What are we working on today? I can help with the steps for coordinating postgraduate work.",
    suggestions: [
      { label: "Application review", question: "How do I coordinate application review and admission?" },
      { label: "Schedule a viva", question: "How do I arrange examiner assignments and schedule a viva?" },
      { label: "Completion records", question: "How do I record completion graduation and archive?" },
    ],
  },
  hod: {
    label: "Head of Department workspace",
    greeting: "Hello! What are we working on today? I can guide you through the Department decision workflows.",
    suggestions: [
      { label: "Admission decisions", question: "How do I record an admission decision?" },
      { label: "Examination decisions", question: "How do I decide readiness examination and viva outcomes?" },
      { label: "Academic completion", question: "How do I approve academic completion?" },
    ],
  },
};

type PageTopic = { label: string; question: string };

// This is intentionally an exact static allowlist. Record IDs, query parameters,
// account names and dashboard content are never copied into suggestions/prompts.
const pageTopics: Record<DashboardRole, Record<string, PageTopic>> = {
  student: {
    "/dashboard/student/progress-reports": { label: "Progress Reports", question: "How do I submit a progress milestone report?" },
    "/dashboard/student/progress": { label: "Milestones", question: "How do I submit a progress milestone report?" },
    "/dashboard/student/proposals": { label: "Proposals", question: "How do I submit or revise a student proposal?" },
    "/dashboard/student/ethics": { label: "Ethics Approval", question: "How do I submit an ethics declaration?" },
    "/dashboard/student/theses/submit": { label: "Thesis Submission", question: "How do I request readiness and submit a thesis?" },
    "/dashboard/student/theses/corrections": { label: "Corrections", question: "How do I submit ordered thesis corrections?" },
  },
  supervisor: {
    "/dashboard/supervisor/students": { label: "Student Roster", question: "How do I review assigned students and progress reports?" },
    "/dashboard/supervisor/applications": { label: "Application Work", question: "How do I record proposed-supervisor consent?" },
    "/dashboard/supervisor/proposals/evaluate": { label: "Monitor Proposals", question: "How do I review a proposal or ethics declaration?" },
    "/dashboard/supervisor/ethics": { label: "Ethics Recommendations", question: "How do I review a proposal or ethics declaration?" },
    "/dashboard/supervisor/progress-reports": { label: "Monitor Reports", question: "How do I review assigned students and progress reports?" },
    "/dashboard/supervisor/readiness": { label: "Thesis Readiness", question: "How do I certify thesis readiness or corrections?" },
    "/dashboard/supervisor/corrections": { label: "Correction Reviews", question: "How do I certify thesis readiness or corrections?" },
  },
  examiner: {
    "/dashboard/examiner/proposals": { label: "Assigned Proposals", question: "How do I review an assigned application proposal?" },
    "/dashboard/examiner/vivas": { label: "Assigned Vivas", question: "How do I submit a thesis report and viva recommendation?" },
    "/dashboard/examiner/corrections": { label: "Correction Reviews", question: "How do I review required thesis corrections?" },
  },
  admin: {
    "/dashboard/admin/applications": { label: "Applications", question: "How do I coordinate application review and admission?" },
    "/dashboard/admin/proposals/evaluate": { label: "Proposal Approvals", question: "How do I coordinate application review and admission?" },
    "/dashboard/admin/ethics": { label: "Ethics Documents", question: "How do I record ethics and monitor department progress?" },
    "/dashboard/admin/progress": { label: "Department Progress", question: "How do I record ethics and monitor department progress?" },
    "/dashboard/admin/assignments/examiners": { label: "Examiner Assignments", question: "How do I arrange examiner assignments and schedule a viva?" },
    "/dashboard/admin/vivas/schedule": { label: "Schedule Vivas", question: "How do I arrange examiner assignments and schedule a viva?" },
    "/dashboard/admin/completions": { label: "Completion Records", question: "How do I record completion graduation and archive?" },
  },
  hod: {
    "/dashboard/hod/applications": { label: "Admission Decisions", question: "How do I record an admission decision?" },
    "/dashboard/hod/ethics": { label: "Ethics Confirmations", question: "How do I decide a department ethics record?" },
    "/dashboard/hod/examinations": { label: "Examination Decisions", question: "How do I decide readiness examination and viva outcomes?" },
    "/dashboard/hod/completions": { label: "Completion Decisions", question: "How do I approve academic completion?" },
  },
};

export function getAssistantContext(role: DashboardRole, pathname: string): AssistantContext {
  const base = roleContexts[role];
  const topic = Object.hasOwn(pageTopics[role], pathname) ? pageTopics[role][pathname] : undefined;
  if (!topic) return base;
  return {
    label: topic.label,
    greeting: `Hello! Working on ${topic.label.toLowerCase()}? I can walk you through the documented steps.`,
    suggestions: [
      { label: "Guide me through this", question: topic.question },
      ...base.suggestions.filter(({ question }) => question !== topic.question).slice(0, 2),
    ],
  };
}
