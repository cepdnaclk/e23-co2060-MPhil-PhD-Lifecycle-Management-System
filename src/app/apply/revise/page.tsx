import { ProposalRevisionForm } from "@/components/applications/proposal-revision-form";
import { PublicPageShell } from "@/components/layout/public-page-shell";

export default async function ProposalRevisionPage({
  searchParams,
}: {
  searchParams: Promise<{
    applicationId?: string;
    token?: string;
  }>;
}) {
  const params = await searchParams;

  return (
    <PublicPageShell primaryHref="/login" primaryLabel="Sign in">
      <main className="flex-1 bg-muted/20 px-3 py-6 sm:px-4 sm:py-12 dark:bg-surface-inset">
        <ProposalRevisionForm
          applicationId={params.applicationId ?? ""}
          revisionToken={params.token ?? ""}
        />
      </main>
    </PublicPageShell>
  );
}
