import { notFound } from "next/navigation";

import { HelpArticleView } from "@/components/help/help-center";
import { findHelpArticle } from "@/lib/help/search";
import { requireHelpSession } from "@/lib/help/session";

export default async function DashboardHelpArticlePage({ params }: PageProps<"/dashboard/help/[article]">) {
  const [{ role }, { article: id }] = await Promise.all([requireHelpSession(), params]);
  const article = findHelpArticle(role, id);
  if (!article) notFound();
  return <HelpArticleView article={article} viewer={role} />;
}
