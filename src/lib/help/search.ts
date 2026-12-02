import "server-only";

import { type AppUserRole } from "@/types/auth";
import { helpArticles, type HelpArticle } from "./articles";
import { DASHBOARD_HELP_PATH, PUBLIC_HELP_PATH, type HelpCitation } from "./contract";

export type HelpViewer = AppUserRole | null;

export function helpIndexHref(viewer: HelpViewer) {
  return viewer ? DASHBOARD_HELP_PATH : PUBLIC_HELP_PATH;
}

export function visibleHelpArticles(viewer: HelpViewer) {
  return helpArticles.filter(({ audience }) =>
    audience === "public" || (viewer !== null && (audience === "signed-in" || audience === viewer)),
  );
}

export function findHelpArticle(viewer: HelpViewer, id: string) {
  return visibleHelpArticles(viewer).find((article) => article.id === id);
}

export function helpCitation(viewer: HelpViewer, id: string): HelpCitation | undefined {
  const article = findHelpArticle(viewer, id);
  return article && { title: article.title, href: `${helpIndexHref(viewer)}/${article.id}` };
}

const stopWords = new Set(
  "a about an and are as at be can could do does for from get had has have how i in into is it me my of on or our please should the their them there these they this to use using was we what when where which who will with would you your".split(" "),
);

function terms(text: string) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return [...new Set(words.filter((word) => word.length > 1 && !stopWords.has(word)).map((word) =>
    word.length > 4 ? word.replace(/ies$/, "y").replace(/(?<!s)s$/, "") : word,
  ))];
}

const index = new Map(helpArticles.map((article) => [
  article,
  {
    title: new Set(terms(article.title)),
    keywords: new Set(terms(article.keywords)),
    summary: new Set(terms(article.summary)),
    body: new Set(terms(article.steps.join(" "))),
  },
]));

export type HelpSearchMatch = { article: HelpArticle; matchedTerms: string[]; score: number };

export function searchHelp(viewer: HelpViewer, query: string): HelpSearchMatch[] {
  const queryTerms = terms(query);
  return visibleHelpArticles(viewer)
    .map((article) => {
      const entry = index.get(article)!;
      const matchedTerms = queryTerms.filter((word) => entry.title.has(word) || entry.keywords.has(word) || entry.summary.has(word));
      const score = queryTerms.reduce((total, word) =>
        total + (entry.title.has(word) ? 6 : 0) + (entry.keywords.has(word) ? 4 : 0) +
        (entry.summary.has(word) ? 2 : 0) + (entry.body.has(word) ? 1 : 0),
      0);
      return { article, matchedTerms, score: score + matchedTerms.length * 2 };
    })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score);
}
