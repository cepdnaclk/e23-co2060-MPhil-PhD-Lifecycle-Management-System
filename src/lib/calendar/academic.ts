import type { Prisma } from "@prisma/client";
import type { Entry, Viewer } from "./contract";
import { wall } from "./time";

type Window = { from: Date; before: Date } | { keys: string[] };
type Student = { id: string; user: { displayName: string } };
const student = { select: { id: true, user: { select: { displayName: true } } } } as const;
const paths = {
  STUDENT: ["progress", "progress-reports", "ethics", "theses/submit", "progress", "theses/corrections", "proposals"],
  SUPERVISOR: ["students", "progress-reports", "ethics", "readiness", "students", "corrections", "applications"],
  ADMINISTRATOR: ["completions", "progress", "ethics", "theses", "vivas/schedule", "theses", "proposals/evaluate"],
  HOD: ["completions", "progress", "ethics", "examinations", "examinations", "examinations", "applications"],
  EXAMINER: ["", "", "", "vivas", "vivas", "corrections", "proposals"],
};
enum Section { Programme, Progress, Ethics, Thesis, Viva, Corrections, Proposal }

// Keys are also used by the reminder worker. A key never grants access by itself.
export async function academicEntries(db: Prisma.TransactionClient, viewer: Viewer, window: Window, zone: string, now: Date) {
  const { userId, role } = viewer;
  const entries: Entry[] = [];
  const dept = role === "ADMINISTRATOR" || role === "HOD";
  const exam = role === "EXAMINER";
  const scope: Prisma.StudentWhereInput = {
    isArchived: false,
    ...(dept ? {} : role === "SUPERVISOR" ? { supervisorAssignments: { some: {
      supervisorUserId: userId, effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
    } } } : { userId }),
  };
  const accepted = { examinerUserId: userId, status: "ACCEPTED", endedAt: null } as const;
  const thesisScope: Prisma.ThesisWhereInput = {
    isArchived: false, student: exam ? { isArchived: false } : scope,
    ...(exam && { examinerAssignments: { some: accepted } }),
  };
  const range = "keys" in window ? undefined : { gte: window.from, lt: window.before };
  function dated(field: string, prefix: string) {
    return "keys" in window
      ? { id: { in: window.keys.filter((key) => key.startsWith(prefix + ":")).map((key) => key.slice(prefix.length + 1)) } }
      : { [field]: range };
  }
  function add(key: string, title: string, at: Date | null, section: Section, who: Student | string,
    status: Entry["status"] = "Completed", category = "Milestone", location = "") {
    if (!at || (range && (at < range.gte || at >= range.lt)) || ("keys" in window && !window.keys.includes(key))) return;
    const day = wall(at, zone).slice(0, 10);
    const path = paths[role][section];
    const route = role === "ADMINISTRATOR" ? "admin" : role.toLowerCase();
    const link = role === "SUPERVISOR" && path === "students" && typeof who !== "string"
      ? `students/${encodeURIComponent(who.id)}` : path;
    entries.push({
      id: key, title, day, lastDay: day, start: at.toISOString(), end: null, occurrence: day, category, location,
      description: "", priority: category === "Deadline" ? "High" : "Normal", source: "Academic",
      attribution: typeof who === "string" ? who : role === "STUDENT" ? "My programme" : who.user.displayName,
      status: category === "Deadline" && status === "Open" && at < now ? "Overdue" : status,
      allDay: false, link: `/dashboard/${route}/${link}`, reminder: null, repeat: "NONE",
    });
  }

  if (!exam) {
    const milestones = await db.studentMilestone.findMany({
      where: { student: scope, ...dated("dueDate", "progress") },
      select: { id: true, student, sequenceNumber: true, dueDate: true, status: true, completedAt: true },
    });
    for (const m of milestones) {
      const state = m.status === "WAIVED" ? "Waived" : m.status === "APPROVED" || m.completedAt ? "Completed"
        : m.status === "SUBMITTED" ? "Submitted" : m.status === "RETURNED" && m.dueDate >= now ? "Returned" : "Open";
      add("progress:" + m.id, `Progress report ${m.sequenceNumber}`, m.dueDate, Section.Progress, m.student, state, "Deadline");
    }
    const ethics = await db.ethicsApproval.findMany({
      where: { student: scope, isArchived: false, status: { in: ["APPROVED", "EXPIRED"] }, ...dated("validUntil", "ethics") },
      select: { student, id: true, validUntil: true },
    });
    for (const e of ethics) add("ethics:" + e.id, "Ethics approval expires", e.validUntil, Section.Ethics, e.student, "Open", "Deadline");
    const registrations = await db.registration.findMany({
      where: { student: scope, status: { not: "ARCHIVED" }, OR: [dated("startDate", "registration"), dated("expectedCompletionDate", "expected")] },
      select: { id: true, student, status: true, startDate: true, expectedCompletionDate: true },
    });
    for (const r of registrations) {
      add("registration:" + r.id, "Registration started", r.startDate, Section.Programme, r.student);
      if (r.status === "ACTIVE") add("expected:" + r.id, "Expected programme completion", r.expectedCompletionDate, Section.Programme, r.student, "Open", "Target");
    }
    // Some students have enrolment dates without a Registration.
    const enrolments = await db.student.findMany({
        where: { AND: [scope, { registrations: { none: {} }, OR: [dated("enrollmentDate", "enrolment"), dated("expectedCompletionDate", "target")] }] },
        select: { ...student.select, enrollmentDate: true, expectedCompletionDate: true, academicStatus: true },
      });
    for (const s of enrolments) {
        add("enrolment:" + s.id, "Enrolled", s.enrollmentDate, Section.Programme, s);
        if (["ACTIVE", "UNDER_REVIEW"].includes(s.academicStatus)) {
          add("target:" + s.id, "Expected programme completion", s.expectedCompletionDate, Section.Programme, s, "Open", "Target");
        }
    }
    if (range) {
      const reports = await db.progressReport.findMany({
        where: { student: scope, isArchived: false, OR: [{ submittedAt: range }, { approvedAt: range },
          { returnedAt: range }, { versions: { some: { submittedAt: range } } }] },
        select: { id: true, student, periodLabel: true, submittedAt: true, approvedAt: true, returnedAt: true,
          currentVersion: true, versions: { where: { submittedAt: range }, select: { id: true, submittedAt: true, versionNumber: true } } },
      });
      for (const r of reports) {
        if (!r.versions.some((version) => version.versionNumber === r.currentVersion)) {
          add("report:" + r.id, r.periodLabel + " submitted", r.submittedAt, Section.Progress, r.student);
        }
        for (const version of r.versions) {
          add("report-version:" + version.id, `${r.periodLabel} v${version.versionNumber} submitted`, version.submittedAt, Section.Progress, r.student);
        }
        add("approved:" + r.id, r.periodLabel + " approved", r.approvedAt, Section.Progress, r.student);
        add("returned:" + r.id, r.periodLabel + " returned", r.returnedAt, Section.Progress, r.student);
      }
      const ethicsHistory = await db.ethicsApproval.findMany({
        where: { student: scope, isArchived: false, OR: [{ studentDeclaredAt: range }, { hodConfirmedAt: range }] },
        select: { id: true, student, studentDeclaredAt: true, hodConfirmedAt: true },
      });
      for (const record of ethicsHistory) {
        add("declaration:" + record.id, "Ethics declaration submitted", record.studentDeclaredAt, Section.Ethics, record.student);
        add("confirmation:" + record.id, "Ethics record confirmed", record.hodConfirmedAt, Section.Ethics, record.student);
      }
      const readiness = await db.thesisReadinessCertification.findMany({
        where: { student: scope, OR: [{ certifiedAt: range }, { hodApprovedAt: range }] },
        select: { id: true, student, certifiedAt: true, hodApprovedAt: true },
      });
      for (const record of readiness) {
        add("certified:" + record.id, "Thesis readiness certified", record.certifiedAt, Section.Thesis, record.student);
        add("ready:" + record.id, "Examination approved", record.hodApprovedAt, Section.Thesis, record.student);
      }
      const proposals = await db.proposalVersion.findMany({
        where: { submittedAt: range, researchProposal: { student: scope, isArchived: false } },
        select: { id: true, versionNumber: true, submittedAt: true, researchProposal: { select: { student } } },
      });
      for (const p of proposals) add("proposal:" + p.id, `Proposal v${p.versionNumber} submitted`, p.submittedAt, Section.Proposal, p.researchProposal.student);
      const versions = await db.thesisVersion.findMany({
        where: { submittedAt: range, thesis: thesisScope },
        select: { id: true, versionNumber: true, submittedAt: true, thesis: { select: { student } } },
      });
      for (const t of versions) add("thesis:" + t.id, `Thesis v${t.versionNumber} submitted`, t.submittedAt, Section.Thesis, t.thesis.student);
      const completions = await db.programmeCompletion.findMany({
        where: { student: scope, completedAt: range, status: "COMPLETED" }, select: { id: true, student, completedAt: true },
      });
      for (const c of completions) add("completion:" + c.id, "Programme completed", c.completedAt, Section.Programme, c.student);
      const graduations = await db.graduationRecord.findMany({
        where: { student: scope, graduationDate: range, status: "GRADUATED" }, select: { id: true, student, graduationDate: true },
      });
      for (const g of graduations) add("graduation:" + g.id, "Graduation", g.graduationDate, Section.Programme, g.student);
    }
  }
  const vivas = await db.viva.findMany({
    where: { thesis: thesisScope, ...dated("scheduledDate", "viva") },
    select: { id: true, scheduledDate: true, venue: true, outcome: true, hodOutcome: true, thesis: { select: { student } } },
  });
  for (const v of vivas) add("viva:" + v.id, "Viva voce", v.scheduledDate, Section.Viva, v.thesis.student,
    v.outcome || v.hodOutcome ? "Completed" : "Open", "Examination", v.venue);
  const orders = await db.correctionOrder.findMany({
    where: { thesis: thesisScope, ...dated("dueDate", "correction"),
      ...(exam && { requiresExaminerReview: true, originatingThesisVersion: { examinerAssignments: { some: accepted } } }) },
    select: { id: true, dueDate: true, status: true, thesis: { select: { student } } },
  });
  for (const o of orders) add("correction:" + o.id, "Thesis corrections", o.dueDate, Section.Corrections, o.thesis.student,
    o.status === "COMPLETION_APPROVED" ? "Completed" : ["ORDERED", "RETURNED"].includes(o.status) ? "Open" : "Submitted", "Deadline");
  if (range && (dept || role === "SUPERVISOR")) {
    const applications = await db.applicationProposalVersion.findMany({
      where: { submittedAt: range, application: { isArchived: false, ...(dept ? {} :
        { proposedSupervisorUserId: userId, supervisorConsentStatus: "PENDING" }) } },
      select: { id: true, versionNumber: true, submittedAt: true, applicationId: true, application: { select: { applicantName: true } } },
    });
    for (const p of applications) {
      add("admission:" + p.id, "Application proposal v" + p.versionNumber + " submitted", p.submittedAt, Section.Proposal, p.application.applicantName);
      if (role === "ADMINISTRATOR") entries[entries.length - 1].link = "/dashboard/admin/applications/" + encodeURIComponent(p.applicationId);
    }
  }
  if (exam && range) {
    const assignments = await db.thesisExaminerAssignment.findMany({
      where: { ...accepted, thesis: thesisScope, OR: [{ confirmedAt: range }, { submittedAt: range }, { report: { submittedAt: range } }] },
      select: { id: true, confirmedAt: true, submittedAt: true, report: { select: { submittedAt: true } }, student },
    });
    for (const assignment of assignments) {
      add("examination:" + assignment.id, "Thesis examination assigned", assignment.confirmedAt, Section.Thesis, assignment.student);
      add("exam-report:" + assignment.id, "Examiner report submitted", assignment.report?.submittedAt ?? assignment.submittedAt, Section.Thesis, assignment.student);
    }
    const proposals = await db.proposalReviewerAssignment.findMany({
      where: { reviewerUserId: userId, assignedAt: range, status: { in: ["PENDING", "COMPLETED"] }, application: { isArchived: false } },
      select: { id: true, assignedAt: true, status: true, application: { select: { applicantName: true } } },
    });
    for (const p of proposals) add("review:" + p.id, "Proposal review assigned", p.assignedAt, Section.Proposal, p.application.applicantName,
      p.status === "PENDING" ? "Open" : "Completed");
  }
  return entries;
}
