import type { AppUserRole } from "@/types/auth";
import { mapAppRoleToDashboardRole } from "@/types/dashboard";

export const ACCOUNT_ROOT = "/dashboard/account";

export const ACCOUNT_SECTIONS = [
  ["overview", "Overview"],
  ["profile", "Personal profile"],
  ["institution", "Institutional information"],
  ["appearance", "Appearance"],
  ["preferences", "Application preferences"],
  ["notifications", "Notifications"],
  ["security", "Security and privacy"],
] as const;

export type AccountSection = (typeof ACCOUNT_SECTIONS)[number][0];

export const ACCOUNT_ROLE_LABELS = {
  ADMINISTRATOR: "Administrator",
  STUDENT: "Student",
  SUPERVISOR: "Supervisor",
  EXAMINER: "Examiner",
  HOD: "Head of Department",
} satisfies Record<AppUserRole, string>;

export const ACCOUNT_ROLE_CONTEXT = {
  ADMINISTRATOR: "PG Coordinator for admissions and postgraduate operations.",
  STUDENT: "Postgraduate candidate in the Faculty of Engineering.",
  SUPERVISOR: "Supervision and academic review of assigned candidates.",
  EXAMINER: "Independent examination and review of assigned work.",
  HOD: "Departmental authority for postgraduate academic decisions.",
} satisfies Record<AppUserRole, string>;

export const ACCOUNT_THEMES = ["LIGHT", "DARK", "SYSTEM"] as const;
export const ACCOUNT_MOTIONS = ["ON", "OFF", "SYSTEM"] as const;
export type AccountTheme = (typeof ACCOUNT_THEMES)[number];
export type AccountMotion = (typeof ACCOUNT_MOTIONS)[number];

export type AccountPreferences = {
  theme: AccountTheme | null;
  motion: AccountMotion | null;
  landingPage: string | null;
  sidebarExpanded: boolean | null;
};

export const DEFAULT_ACCOUNT_PREFERENCES: AccountPreferences = {
  theme: null,
  motion: null,
  landingPage: null,
  sidebarExpanded: null,
};

export type AccountIdentity = {
  officialName: string;
  preferredName: string | null;
  email: string;
  role: AppUserRole;
  avatarUrl: string | null;
};

export type AccountInstitution = {
  department?: string | null;
  specialization?: string | null;
  programme?: string;
  studyMode?: string;
  enrolledOn?: string;
  expectedCompletion?: string | null;
  academicStatus?: string;
  registrationStatus?: string | null;
  supervisors?: { name: string; primary: boolean }[];
};

export type AccountSnapshot = {
  identity: AccountIdentity;
  preferences: AccountPreferences;
  institution: AccountInstitution | null;
  settingsAvailable: boolean;
  avatarEnabled: boolean;
  passwordChangeEnabled: boolean;
};

const ROLE_DESTINATIONS = {
  ADMINISTRATOR: [
    ["users", "Manage Users"], ["applications", "Applications"], ["progress", "Department progress"],
  ],
  STUDENT: [
    ["progress", "Academic progress"], ["progress-reports", "Progress reports"], ["documents", "Documents"],
  ],
  SUPERVISOR: [
    ["students", "Assigned students"], ["progress-reports", "Progress reports"], ["readiness", "Thesis readiness"],
  ],
  EXAMINER: [
    ["proposals", "Assigned proposals"], ["vivas", "Assigned vivas"], ["corrections", "Correction reviews"],
  ],
  HOD: [
    ["applications", "Admission decisions"], ["progress", "Department progress"], ["examinations", "Examination decisions"],
  ],
} as const satisfies Record<AppUserRole, readonly (readonly [string, string])[]>;

export function accountSectionHref(section: AccountSection) {
  return section === "overview" ? ACCOUNT_ROOT : `${ACCOUNT_ROOT}/${section}`;
}

export function getAccountSection(section: string[] | undefined) {
  if (!section?.length) return "overview";
  if (section.length !== 1) return null;
  return ACCOUNT_SECTIONS.find(([key]) => key !== "overview" && key === section[0])?.[0] ?? null;
}

export function isAccountReturnPath(path: unknown): path is string {
  return ACCOUNT_SECTIONS.some(([section]) => path === accountSectionHref(section));
}

export function getLandingOptions(role: AppUserRole) {
  const root = `/dashboard/${mapAppRoleToDashboardRole(role)}`;
  return [
    { path: root, label: "Dashboard overview" },
    ...ROLE_DESTINATIONS[role].map(([suffix, label]) => ({ path: `${root}/${suffix}`, label })),
  ];
}

export function resolveLandingPage(role: AppUserRole, saved: unknown) {
  const options = getLandingOptions(role);
  return options.find(({ path }) => path === saved)?.path ?? options[0].path;
}

export function accountDisplayName(identity: AccountIdentity) {
  return identity.preferredName || identity.officialName;
}

export function accountInitials(name: string) {
  return name.trim().split(/\s+/u).slice(0, 2)
    .map((part) => Array.from(part)[0]?.toLocaleUpperCase() ?? "").join("") || "U";
}
