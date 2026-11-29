import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountFrame, AccountInstitutionInfo, AccountOverview } from "@/components/account/account-frame";
import { PersonalProfile } from "@/components/account/personal-profile";
import { AccountAppearance, ApplicationPreferences } from "@/components/account/account-preferences";
import { AccountSecurity } from "@/components/account/account-security";
import { AccountNotifications } from "@/components/account/account-notifications";
import { DashboardRoleLayout } from "@/components/dashboard/dashboard-role-layout";
import { accountSectionHref, getAccountSection } from "@/lib/account/model";
import { readAppearanceMarker } from "@/lib/account/appearance";
import { getAccountSnapshot } from "@/lib/account/service";
import { getCurrentUser } from "@/lib/firebase/auth";
import { mapAppRoleToDashboardRole } from "@/types/dashboard";

export const metadata = { title: "My Account | PGSMS" };

export default async function AccountPage({ params }: { params: Promise<{ section?: string[] }> }) {
  const section = getAccountSection((await params).section);
  if (!section) notFound();
  const cookie = (await cookies()).toString();
  const auth = await getCurrentUser({ headers: new Headers({ cookie }) });
  if (!auth || !readAppearanceMarker(cookie)) redirect(`/login?next=${encodeURIComponent(accountSectionHref(section))}`);
  const account = await getAccountSnapshot(auth);

  return (
    <DashboardRoleLayout role={mapAppRoleToDashboardRole(auth.role)} accountIdentity={account.identity}
      sidebarExpanded={account.preferences.sidebarExpanded}>
      <AccountFrame section={section}>
        {!account.settingsAvailable && (section === "profile" || section === "preferences") && (
          <p role="status" className="rounded-md border bg-card p-4 text-sm text-muted-foreground">
            Account editing will be available after the database update. You can still view your official information.
          </p>
        )}
        {section === "institution" && <AccountInstitutionInfo account={account} />}
        {section === "profile" && <PersonalProfile identity={account.identity} avatarEnabled={account.avatarEnabled}
          settingsAvailable={account.settingsAvailable} />}
        {section === "appearance" && <AccountAppearance initial={account.preferences} settingsAvailable={account.settingsAvailable} />}
        {section === "preferences" && account.settingsAvailable && <ApplicationPreferences role={auth.role} initial={account.preferences} />}
        {section === "security" && <AccountSecurity email={account.identity.email} passwordChangeEnabled={account.passwordChangeEnabled} />}
        {section === "notifications" && <AccountNotifications role={auth.role} />}
        {section === "overview" && <AccountOverview account={account} />}
      </AccountFrame>
    </DashboardRoleLayout>
  );
}
