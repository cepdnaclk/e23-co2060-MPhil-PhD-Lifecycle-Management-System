import { requireServerDashboardRole } from "@/lib/dashboard/server";
import { UserManagementPanel } from "@/components/admin/user-management-panel";

export default async function AdminUserManagementPage() {
  await requireServerDashboardRole("admin");

  return (
    <div className="space-y-8">
      <UserManagementPanel />
    </div>
  );
}
