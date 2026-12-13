import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DashboardRoleLayout } from "@/components/dashboard/dashboard-role-layout";
import { Planner } from "@/components/calendar/planner";
import { readAppearanceMarker } from "@/lib/account/appearance";
import { getAccountIdentity, getAccountPreferences } from "@/lib/account/service";
import { getCurrentUser } from "@/lib/firebase/auth";
import { mapAppRoleToDashboardRole } from "@/types/dashboard";
import { calendarDate, calendarHref } from "@/lib/calendar/navigation";

export const metadata = { title: "Calendar | PGSMS" };

export default async function CalendarPage({ searchParams }: PageProps<"/dashboard/calendar">) {
  const cookie = (await cookies()).toString();
  const auth = await getCurrentUser({ headers: new Headers({ cookie }) });
  const session = readAppearanceMarker(cookie);
  const date = calendarDate((await searchParams).date);
  if (!auth || !session) redirect("/login?next=" + encodeURIComponent(calendarHref(date)));

  const [identity, preferences] = await Promise.all([
    getAccountIdentity(auth), getAccountPreferences(auth.userId, auth.role),
  ]);
  return (
    <DashboardRoleLayout role={mapAppRoleToDashboardRole(auth.role)} accountIdentity={identity} sidebarExpanded={preferences.sidebarExpanded}>
      <Planner key={`${auth.userId}/${session}/${date}`} viewer={{ userId: auth.userId, role: auth.role }}
        session={session} initial={date} />
    </DashboardRoleLayout>
  );
}
