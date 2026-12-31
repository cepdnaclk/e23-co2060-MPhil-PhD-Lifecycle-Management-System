import { createHmac, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma/client";
import { recordProposedSupervisorConsent } from "@/lib/applications/department-workflow";
import { createApplicationSubmission, deleteUploadedApplicationDocument, executeApprovedAdmission } from "@/lib/applications/submission";
import { createFirebaseAuthUser } from "@/lib/firebase/admin";
import { claimUpload } from "@/lib/uploads/claim";
import { assertPublicDraftCreationRateLimit, createPublicApplicationDraft, loadPublicApplicationDraft } from "@/lib/uploads/capabilities";
import { processOutboxMessage, retryOutboxMessage } from "@/lib/outbox/service";

vi.mock("@/lib/email", async (original) => ({
  ...await original<typeof import("@/lib/email")>(),
  sendEmail: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/lib/storage", async (original) => ({
  ...await original<typeof import("@/lib/storage")>(),
  deleteFile: vi.fn(), downloadStorageObject: vi.fn(),
}));
vi.mock("@/lib/firebase/admin", () => ({
  createFirebaseAuthUser: vi.fn(async () => ({ uid: randomUUID() })),
  deleteFirebaseAuthUser: vi.fn(),
  setCustomClaimsForUser: vi.fn(),
  generateFirebasePasswordSetupLink: vi.fn(async () => "https://identity.example.test/setup"),
}));

const url = process.env.TEST_DATABASE_URL;
const enabled = url && url === process.env.DATABASE_URL && new URL(url).hostname === "127.0.0.1"
  && new URL(url).pathname === "/pglms_ci";
const key = randomUUID();
const email = key + "@example.test";
const limitKey = createHmac("sha256", key).update("unknown|" + key).digest("hex");

describe.skipIf(!enabled)("isolated PostgreSQL reliability", () => {
  afterAll(async () => {
    // Audit rows are append-only. Preserve their synthetic foreign keys until the CI database is discarded.
    await prisma.publicRequestRateLimit.deleteMany({ where: { keyHash: limitKey } });
    vi.unstubAllEnvs();
  });

  it("rolls back an interrupted claim and commits only one competing submission and one consent", async () => {
    const draft = await createPublicApplicationDraft();
    const id = draft.draftId;
    await expect(prisma.$transaction(async tx => {
      await claimUpload(tx as never, id, new Error("lost"));
      throw new Error("interrupted");
    })).rejects.toThrow("interrupted");
    expect((await prisma.uploadSession.findUniqueOrThrow({ where: { id } })).status).toBe("OPEN");

    await prisma.user.create({ data: {
      id: key, email, displayName: "Synthetic supervisor", role: "SUPERVISOR",
      supervisor: { create: { id: key } },
    } });
    const storagePath = "applications/" + id + "/staged/" + key + "/proposal.pdf";
    await prisma.stagedUploadFile.create({ data: {
      uploadSessionId: id, ordinal: 0, storagePath, fileName: "proposal.pdf",
      expectedSizeBytes: 100, actualSizeBytes: 100, expectedMimeType: "application/pdf",
      actualMimeType: "application/pdf", actualSha256: "a".repeat(64), status: "VERIFIED", malwareScanStatus: "CLEAN",
    } });
    const submit = (title = "Synthetic proposal") => createApplicationSubmission({
      ...draft, applicantName: "Test Applicant", applicantEmail: email, applicantPhone: "0000000000",
      programType: "MPHIL", studyMode: "FULL_TIME", proposalTitle: title,
      proposalAbstract: "An isolated database submission rehearsal.", researchArea: "Engineering",
      statementOfPurpose: "Test concurrency", proposedSupervisorId: key,
      supportingDocuments: [{ fileName: "proposal.pdf", mimeType: "application/pdf", storagePath, sizeBytes: 100 }],
    });
    const results = await Promise.allSettled([submit(), submit()]);
    expect(results.some(r => r.status === "fulfilled")).toBe(true);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toMatchObject({ status: 409 });
    const receipt = await submit();
    await expect(submit("A different proposal")).rejects.toMatchObject({ status: 409 });
    expect(await prisma.application.count({ where: { applicantEmail: email } })).toBe(1);
    expect(receipt.documents).toHaveLength(1);
    expect(await loadPublicApplicationDraft(draft)).toMatchObject({ submitted: { id: receipt.id } });
    await expect(deleteUploadedApplicationDocument({ ...draft, storagePath })).rejects.toMatchObject({ status: 409 });

    const decide = (decision: "CONSENTED" | "DECLINED") => recordProposedSupervisorConsent(
      receipt.id, decision, { uid: key, firebaseUid: key, userId: key, role: "SUPERVISOR" },
    );
    const votes = await Promise.allSettled([decide("CONSENTED"), decide("DECLINED")]);
    expect(votes.filter(v => v.status === "fulfilled")).toHaveLength(1);
    expect(votes.find(v => v.status === "rejected")?.reason).toMatchObject({ status: 409 });
    expect(await prisma.lifecycleAuditEvent.count({ where: { aggregateId: receipt.id } })).toBe(2);
  });

  it("recovers a committed admission with exactly one student, registration and welcome attempt", async () => {
    const admin = await prisma.user.create({ data: {
      email: "admin-" + email, displayName: "Synthetic coordinator", role: "ADMINISTRATOR",
      administrator: { create: {} },
    } });
    // Isolate the execution boundary by seeding an already approved decision.
    const application = await prisma.application.create({ data: {
      applicantName: "Synthetic admission", applicantEmail: "admit-" + email, programType: "MPHIL",
      departmentDecision: "APPROVED", status: "UNDER_REVIEW", supervisorConsentStatus: "CONSENTED",
    } });
    const auth = { uid: admin.id, firebaseUid: admin.id, userId: admin.id, role: "ADMINISTRATOR" as const };
    const first = await executeApprovedAdmission(application.id, auth);
    const replay = await executeApprovedAdmission(application.id, auth);
    expect(first.studentId).toBeTruthy();
    expect(replay.studentId).toEqual(first.studentId);
    expect(createFirebaseAuthUser).toHaveBeenCalledOnce();
    const execution = await prisma.admissionExecution.findUniqueOrThrow({
      where: { applicationId: application.id }, include: { registration: true, student: { include: { milestones: true } } },
    });
    expect(execution.studentId).toEqual(first.studentId);
    expect(execution.registration.studentId).toEqual(first.studentId);
    expect(execution.student.milestones.length).toBeGreaterThan(0);
    const welcome = await prisma.outboxMessage.findUniqueOrThrow({
      where: { eventKey: "application:" + application.id + ":admission-executed:welcome" },
      include: { deliveryAttempts: true },
    });
    expect(welcome.deliveryAttempts).toHaveLength(1);
    expect(welcome.status).toEqual("DELIVERED");
    await prisma.user.update({ where: { id: admin.id }, data: { isActive: false } });
  });

  it("requeues without reusing attempt numbers, even with two workers", async () => {
    const message = await prisma.outboxMessage.create({ data: {
      eventKey: key, topic: "user.notification", payload: {}, attempts: 1, maxAttempts: 1,
      status: "DEAD_LETTER", deliveryAttempts: { create: { attempt: 1, succeeded: false } },
    } });
    expect(await retryOutboxMessage(message.id)).toBe(true);
    const results = await Promise.all(["first", "second"].map(workerId => processOutboxMessage({ id: message.id, workerId })));
    expect(results.filter(result => result.status === "DELIVERED")).toHaveLength(1);
    expect(await prisma.outboxDeliveryAttempt.count({ where: { outboxId: message.id } })).toBe(2);
  });

  it("admits exactly 20 requests in a racing new public rate window", async () => {
    vi.stubEnv("PUBLIC_RATE_LIMIT_SECRET", key);
    const request = new Request("http://localhost/apply", { headers: { "user-agent": key } });
    const responses = await Promise.allSettled(Array.from({ length: 30 }, () => assertPublicDraftCreationRateLimit(request)));
    expect(responses.filter(r => r.status === "fulfilled")).toHaveLength(20);
    for (const response of responses) if (response.status === "rejected") expect(response.reason.status).toBe(429);
  });
});
