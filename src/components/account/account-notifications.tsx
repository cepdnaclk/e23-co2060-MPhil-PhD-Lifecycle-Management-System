import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { AppUserRole } from "@/types/auth";

const roleNotices: Record<AppUserRole, string> = {
  ADMINISTRATOR: "Admissions, work awaiting coordination, academic deadlines and delivery operations.",
  STUDENT: "Programme milestones, academic decisions, viva scheduling and required actions.",
  SUPERVISOR: "Assigned candidate activity, review requests, progress and corrections.",
  EXAMINER: "Review assignments, viva scheduling and examination follow-up.",
  HOD: "Departmental decisions and academic work awaiting approval.",
};

export function AccountNotifications({ role }: { role: AppUserRole }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>Open the bell in the dashboard header to read your in-app notifications.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p>{roleNotices[role]}</p>
        <p className="text-muted-foreground">Required academic, operational and account notices stay enabled. PGSMS currently manages delivery for your role.</p>
      </CardContent>
    </Card>
  );
}
