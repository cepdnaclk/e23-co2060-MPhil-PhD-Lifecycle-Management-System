import { HelpCenter } from "@/components/help/help-center";

export default async function PublicHelpPage({ searchParams }: PageProps<"/help">) {
  const { q } = await searchParams;
  return <HelpCenter viewer={null} query={typeof q === "string" ? q.slice(0, 100).trim() : ""} />;
}
