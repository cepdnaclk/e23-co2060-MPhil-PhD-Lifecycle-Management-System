import { HelpCenter } from "@/components/help/help-center";
import { requireHelpSession } from "@/lib/help/session";

export default async function DashboardHelpPage({ searchParams }: PageProps<"/dashboard/help">) {
  const [{ role }, { q }] = await Promise.all([requireHelpSession(), searchParams]);
  return <HelpCenter viewer={role} query={typeof q === "string" ? q.slice(0, 100).trim() : ""} />;
}
