import Link from "next/link";
import { BookOpen, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HELP_LAST_VERIFIED, type HelpArticle, type HelpAudience } from "@/lib/help/articles";
import { DASHBOARD_HELP_PATH, PUBLIC_HELP_PATH } from "@/lib/help/contract";
import { helpIndexHref, searchHelp, visibleHelpArticles, type HelpViewer } from "@/lib/help/search";

const audienceLabels: Record<HelpAudience, string> = {
  public: "Applications and sign-in",
  "signed-in": "Using your workspace",
  STUDENT: "Student guides",
  SUPERVISOR: "Supervisor guides",
  EXAMINER: "Examiner guides",
  ADMINISTRATOR: "PG Coordinator guides",
  HOD: "Head of Department guides",
};

const checkedDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" })
  .format(new Date(HELP_LAST_VERIFIED));

export function HelpCenter({ viewer, query }: { viewer: HelpViewer; query: string }) {
  const base = helpIndexHref(viewer);
  const articles = visibleHelpArticles(viewer);
  const groups = [...new Set(articles.map(({ audience }) => audience))];
  const matches = query ? searchHelp(viewer, query).map(({ article }) => article) : [];

  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-6 sm:py-10">
      <header className="mb-8 max-w-2xl">
        <BookOpen aria-hidden="true" className="mb-3 size-7 text-primary" />
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Help Center</h1>
        <p className="mt-2 text-muted-foreground">
          {viewer
            ? "Find guides for your dashboard and postgraduate workflows."
            : "Find guidance on applying to the Department and signing in."}
        </p>
      </header>
      <form method="get" action={base} role="search" className="mb-8 max-w-2xl">
        <label htmlFor="help-search" className="mb-2 block text-sm font-medium">Search help articles</label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="help-search"
            name="q"
            type="search"
            defaultValue={query}
            maxLength={100}
            autoComplete="off"
            className="min-w-0 flex-1 bg-background"
            placeholder="Task or topic"
          />
          <Button type="submit" className="gap-2">
            <Search aria-hidden="true" className="size-4" /> Search
          </Button>
        </div>
      </form>
      {query ? (
        <section aria-labelledby="help-results">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 id="help-results" className="text-xl font-semibold">Search results</h2>
            <Link href={base} prefetch={false} className="text-sm text-primary underline underline-offset-4">Clear search</Link>
          </div>
          {matches.length ? (
            <ArticleList articles={matches} base={base} />
          ) : (
            <p className="rounded-lg border bg-card p-4 text-muted-foreground">
              No articles match your search. Try a shorter search or clear it to browse the guides.
            </p>
          )}
        </section>
      ) : (
        <div className="space-y-8">
          {groups.map((group) => (
            <section key={group} aria-labelledby={`help-group-${group}`}>
              <h2 id={`help-group-${group}`} className="mb-3 text-xl font-semibold">{audienceLabels[group]}</h2>
              <ArticleList articles={articles.filter(({ audience }) => audience === group)} base={base} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function ArticleList({ articles, base }: { articles: readonly HelpArticle[]; base: string }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {articles.map(({ id, title, summary }) => (
        <li key={id} className="rounded-lg border bg-card px-4 py-3">
          <Link href={`${base}/${id}`} prefetch={false} className="font-semibold text-primary underline underline-offset-4">
            {title}
          </Link>
          <p className="mt-1 text-sm text-muted-foreground">{summary}</p>
        </li>
      ))}
    </ul>
  );
}

export function HelpArticleView({ article, viewer }: { article: HelpArticle; viewer: HelpViewer }) {
  return (
    <article className="mx-auto w-full max-w-3xl break-words px-3 py-6 sm:px-6 sm:py-10">
      <Link href={helpIndexHref(viewer)} prefetch={false} className="text-sm text-primary underline underline-offset-4">
        Back to Help Center
      </Link>
      <header className="mb-6 mt-5">
        <p className="mb-2 text-sm font-medium text-muted-foreground">{audienceLabels[article.audience]}</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{article.title}</h1>
        <p className="mt-3 text-muted-foreground">{article.summary}</p>
      </header>
      <ol className="list-decimal space-y-3 pl-6">
        {article.steps.map((step) => <li key={step}>{step}</li>)}
      </ol>
      <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-3" aria-label="Related pages">
        {article.links.map(({ href, label }) => (
          <li key={href}>
            <Link href={href} prefetch={false} className="font-medium text-primary underline underline-offset-4">{label}</Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 border-t pt-4 text-sm text-muted-foreground">
        Last checked <time dateTime={HELP_LAST_VERIFIED}>{checkedDate}</time>
      </p>
    </article>
  );
}

export function HelpArticleMissing({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-semibold">Help article unavailable</h1>
      <p className="mb-5 mt-3 text-muted-foreground">Check the address or browse the articles available to you.</p>
      <Link
        href={signedIn ? DASHBOARD_HELP_PATH : PUBLIC_HELP_PATH}
        prefetch={false}
        className="font-medium text-primary underline underline-offset-4"
      >
        Back to Help Center
      </Link>
    </div>
  );
}
