import { ApplicationListPanel } from "@/components/admin/application-list-panel";

export default function AdminApplicationsPage() {
  return (
    <div className="flex-1 space-y-4">
      <div className="flex items-center justify-between space-y-2">
        <h1 className="dashboard-page-title">Review Applications</h1>
      </div>
      <ApplicationListPanel />
    </div>
  );
}
