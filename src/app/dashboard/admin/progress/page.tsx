import Form from "next/form";
import Link from "next/link";

import { DepartmentProgressTables } from "@/components/progress/department-progress-tables";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getServerDashboardContext } from "@/lib/dashboard/server";
import {
  getProgressGroupSearchParams,
  parseProgressGroupPageFilters,
  PROGRESS_ACADEMIC_STATUS_LABELS,
  PROGRESS_LIFECYCLE_STAGE_LABELS,
  PROGRESS_OVERDUE_LABELS,
  PROGRESS_TABLE_QUERY_MAX_LENGTH,
} from "@/lib/progress/department-table-filters";
import { listDepartmentProgressTables } from "@/lib/progress/department-tables";

const PROGRESS_PAGE = "/dashboard/admin/progress";
const groupSelects = [
  { name: "academicStatus", label: "Academic status", empty: "Any status", options: PROGRESS_ACADEMIC_STATUS_LABELS },
  { name: "lifecycleStage", label: "Lifecycle stage", empty: "Any stage", options: PROGRESS_LIFECYCLE_STAGE_LABELS },
  { name: "overdue", label: "Milestone progress", empty: "Any milestone progress", options: PROGRESS_OVERDUE_LABELS },
] as const;

export default async function AdminProgressPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { auth } = await getServerDashboardContext("admin");
  const filters = parseProgressGroupPageFilters(await searchParams);
  const filterKey = getProgressGroupSearchParams(filters).toString();
  const tables = await listDepartmentProgressTables(filters, auth);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="dashboard-page-title">Department progress</h1>
        <p className="mt-2 text-muted-foreground">
          Track student milestones by programme and study mode.
        </p>
      </div>
      <Form
        key={filterKey}
        action={PROGRESS_PAGE}
        prefetch={false}
        scroll={false}
        role="search"
        aria-label="Department progress"
        className="space-y-3 rounded-xl border bg-card p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="block min-w-0 space-y-1.5 text-sm font-medium">
            <span>Student name or ID</span>
            <Input name="query" type="search" defaultValue={filters.query} maxLength={PROGRESS_TABLE_QUERY_MAX_LENGTH} />
          </label>
          <label className="block min-w-0 space-y-1.5 text-sm font-medium">
            <span>Enrolment year</span>
            <Input
              name="enrollmentYear"
              inputMode="numeric"
              pattern="[1-9][0-9]{3}"
              maxLength={4}
              placeholder="Any year"
              defaultValue={filters.enrollmentYear}
            />
          </label>
          {groupSelects.map(({ name, label, empty, options }) => (
            <label key={name} className="block min-w-0 space-y-1.5 text-sm font-medium">
              <span>{label}</span>
              <select
                name={name}
                defaultValue={filters[name] ?? ""}
                className="h-10 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:bg-field-surface md:text-sm"
              >
                <option value="">{empty}</option>
                {Object.entries(options).map(([value, text]) => (
                  <option key={value} value={value}>{text}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Apply filters</Button>
          {filterKey && (
            <Button asChild variant="outline">
              <Link href={PROGRESS_PAGE} prefetch={false} scroll={false}>
                Clear filters
              </Link>
            </Button>
          )}
        </div>
      </Form>
      <DepartmentProgressTables
        tables={tables}
        filters={filters}
        tabbed
        emptyArtwork="adminDepartmentProgress"
      />
    </div>
  );
}
