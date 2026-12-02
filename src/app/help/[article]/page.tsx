import { notFound } from "next/navigation";

import { HelpArticleView } from "@/components/help/help-center";
import { findHelpArticle, visibleHelpArticles } from "@/lib/help/search";

export const dynamicParams = false;

export function generateStaticParams() {
  return visibleHelpArticles(null).map(({ id }) => ({ article: id }));
}

export default async function PublicHelpArticlePage({ params }: PageProps<"/help/[article]">) {
  const article = findHelpArticle(null, (await params).article);
  if (!article) notFound();
  return <HelpArticleView article={article} viewer={null} />;
}
