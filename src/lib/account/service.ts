import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma/client";
import type { AuthenticatedUserContext } from "@/types/auth";
import {
  DEFAULT_ACCOUNT_PREFERENCES, resolveLandingPage, type AccountIdentity,
  type AccountInstitution, type AccountPreferences, type AccountSnapshot,
} from "./model";

export class AccountError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

class AccountStorageUnavailable extends AccountError {
  constructor() {
    super("Account settings are unavailable until the database update is applied.", 503);
  }
}

async function withAccountStorage<T>(operation: () => PromiseLike<T>): Promise<T> {
  // A dev server may still have a Prisma client generated before the account migration.
  if (!prisma.accountSettings) throw new AccountStorageUnavailable();
  try {
    return await operation();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2021" || error.code === "P2022")) {
      throw new AccountStorageUnavailable();
    }
    throw error;
  }
}

const preferenceSelect = {
  theme: true, motion: true, landingPage: true, sidebarExpanded: true,
} as const;

function projectPreferences(settings: AccountPreferences | null, role: AuthenticatedUserContext["role"]) {
  if (!settings) return DEFAULT_ACCOUNT_PREFERENCES;
  const landingPage = settings.landingPage;
  return {
    theme: settings.theme,
    motion: settings.motion,
    sidebarExpanded: settings.sidebarExpanded,
    landingPage: landingPage === resolveLandingPage(role, landingPage) ? landingPage : null,
  };
}

export function avatarStorageConfigured() {
  const bucket = process.env.SUPABASE_PROFILE_STORAGE_BUCKET?.trim();
  const academicBucket = process.env.SUPABASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET;
  return Boolean(bucket && bucket !== academicBucket?.trim() &&
    (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function getAccountRecord(auth: AuthenticatedUserContext) {
  const where = { id: auth.userId, role: auth.role, isActive: true };
  try {
    const user = await withAccountStorage(() => prisma.user.findFirst({
      where,
      select: {
        displayName: true,
        email: true,
        accountSettings: { select: { preferredName: true, ...preferenceSelect } },
        accountAvatars: { where: { state: "ACTIVE" }, take: 1, select: { id: true } },
      },
    }));
    if (!user) throw new AccountError("This account is unavailable.", 401);
    return { ...user, settingsAvailable: true };
  } catch (error) {
    if (!(error instanceof AccountStorageUnavailable)) throw error;
    const user = await prisma.user.findFirst({ where, select: { displayName: true, email: true } });
    if (!user) throw new AccountError("This account is unavailable.", 401);
    return { ...user, accountSettings: null, accountAvatars: [], settingsAvailable: false };
  }
}

function projectIdentity(user: Awaited<ReturnType<typeof getAccountRecord>>, role: AccountIdentity["role"]): AccountIdentity {
  const avatar = avatarStorageConfigured() ? user.accountAvatars[0] : undefined;
  return {
    officialName: user.displayName,
    preferredName: user.accountSettings?.preferredName ?? null,
    email: user.email,
    role,
    avatarUrl: avatar ? `/api/account/avatar?v=${createHash("sha256").update(avatar.id).digest("base64url").slice(0, 16)}` : null,
  };
}

export async function getAccountIdentity(auth: AuthenticatedUserContext) {
  return projectIdentity(await getAccountRecord(auth), auth.role);
}

export async function getAccountPreferences(userId: string, role: AccountIdentity["role"]) {
  const settings = await withAccountStorage(() => prisma.accountSettings.findUnique({
    where: { userId }, select: preferenceSelect,
  }));
  return projectPreferences(settings, role);
}

export async function saveAccountPreferences(auth: AuthenticatedUserContext, changes: Partial<AccountPreferences>) {
  if (changes.landingPage != null && changes.landingPage !== resolveLandingPage(auth.role, changes.landingPage)) {
    throw new AccountError("Choose a dashboard destination available to your role.", 400);
  }
  const settings = await withAccountStorage(() => prisma.accountSettings.upsert({
    where: { userId: auth.userId },
    create: { userId: auth.userId, ...changes },
    update: changes,
    select: preferenceSelect,
  }));
  return projectPreferences(settings, auth.role);
}

export async function savePreferredName(auth: AuthenticatedUserContext, preferredName: string | null) {
  await withAccountStorage(() => prisma.accountSettings.upsert({
    where: { userId: auth.userId },
    create: { userId: auth.userId, preferredName },
    update: { preferredName },
  }));
  return getAccountIdentity(auth);
}

export async function getAccountInstitution(auth: AuthenticatedUserContext): Promise<AccountInstitution | null> {
  const where = { userId: auth.userId };
  switch (auth.role) {
    case "ADMINISTRATOR":
      return prisma.administrator.findUnique({ where, select: { department: true } });
    case "STUDENT": {
      const now = new Date();
      const student = await prisma.student.findFirst({
        where: { ...where, isArchived: false, academicStatus: { not: "ARCHIVED" } },
        select: {
          programType: true, studyMode: true, enrollmentDate: true,
          expectedCompletionDate: true, academicStatus: true,
          registrations: {
            take: 1, orderBy: { createdAt: "desc" },
            select: { status: true, expectedCompletionDate: true },
          },
          supervisorAssignments: {
            where: { effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
            orderBy: [{ isPrimary: "desc" }, { effectiveFrom: "desc" }],
            select: { isPrimary: true, supervisor: { select: { user: { select: { displayName: true } } } } },
          },
        },
      });
      if (!student) return null;
      const registration = student.registrations[0];
      return {
        programme: student.programType === "MPHIL" ? "MPhil" : "PhD",
        studyMode: student.studyMode === "FULL_TIME" ? "Full-time" : "Part-time",
        enrolledOn: student.enrollmentDate.toISOString(),
        expectedCompletion: (registration?.expectedCompletionDate ?? student.expectedCompletionDate)?.toISOString() ?? null,
        academicStatus: student.academicStatus,
        registrationStatus: registration?.status ?? null,
        supervisors: student.supervisorAssignments.map(({ isPrimary, supervisor }) => ({
          name: supervisor.user.displayName, primary: isPrimary,
        })),
      };
    }
    case "SUPERVISOR":
      return prisma.supervisor.findUnique({ where, select: { department: true, specialization: true } });
    case "EXAMINER":
      return prisma.examiner.findUnique({ where, select: { department: true, specialization: true } });
    case "HOD":
      return prisma.hod.findUnique({ where, select: { department: true } });
  }
}

export async function getAccountSnapshot(auth: AuthenticatedUserContext): Promise<AccountSnapshot> {
  const [user, institution] = await Promise.all([getAccountRecord(auth), getAccountInstitution(auth)]);
  return {
    identity: projectIdentity(user, auth.role),
    preferences: projectPreferences(user.accountSettings, auth.role),
    institution,
    settingsAvailable: user.settingsAvailable,
    avatarEnabled: user.settingsAvailable && avatarStorageConfigured(),
    passwordChangeEnabled: process.env.ACCOUNT_PASSWORD_CHANGE_ENABLED === "true",
  };
}
