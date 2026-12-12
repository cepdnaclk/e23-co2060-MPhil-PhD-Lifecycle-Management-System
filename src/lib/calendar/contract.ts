import type { CalendarAudience, CalendarRepeat } from "@prisma/client";
import type { MessageRecipient } from "@/lib/messages/contract";
import type { AppUserRole } from "@/types/auth";

export const categories = ["Event", "Meeting", "Study", "Research", "Appointment", "Deadline", "Reminder", "Daily plan", "Task", "Workshop", "Seminar", "Holiday", "Assessment"] as const;
export const taskCategories = ["General", "Study", "Research", "Writing", "Administration", "Personal"] as const;
export const priorities = ["Normal", "High", "Low"] as const;
export const repeats = ["NONE", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
export const audiences = ["PRIVATE", "INVITED", "GROUP", "ALL", "ROLES", "PROGRAMME", "USERS"] as const;
export const sources = ["Academic", "Faculty", "Programme", "Group", "Shared", "Personal"] as const;
export const official = (audience: CalendarAudience) => ["ALL", "ROLES", "USERS", "PROGRAMME"].includes(audience);
export type Viewer = { userId: string; role: AppUserRole };
export type Group = { id: string; name: string; manage: boolean };
export type Draft = {
  title: string; description: string; taskCategory?: string; category: typeof categories[number]; priority: typeof priorities[number];
  audience: CalendarAudience; groupId: string | null; targets: string[];
  location: string; link: string; cancelled: boolean; allDay: boolean;
  start: string | null; end: string | null; zone: string; repeat: CalendarRepeat; until: string | null;
  reminder: number | null; subtasks: { id: string; title: string }[];
};
export type Entry = {
  id: string; day: string; lastDay: string; occurrence: string; start: string | null; end: string | null;
  title: string; description: string; taskCategory?: string; category: string; priority: string;
  location: string; link: string; source: typeof sources[number]; attribution: string;
  allDay: boolean; status: "Open" | "Completed" | "Cancelled" | "Submitted" | "Waived" | "Returned" | "Overdue";
  edit?: Draft; revision?: number; people?: MessageRecipient[]; checked?: string[];
  reminder: number | null; repeat: CalendarRepeat; override?: number; watchKey?: string;
};
export type CalendarPage = { entries: Entry[]; groups: Group[] };
export type Period = { from: string; to: string; zone: string };
