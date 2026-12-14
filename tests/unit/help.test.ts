import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { helpArticles } from "@/lib/help/articles";
import { findHelpArticle, searchHelp, visibleHelpArticles } from "@/lib/help/search";
import { APP_USER_ROLES } from "@/types/auth";
import { helpQuestions } from "../support/help-questions";

describe("role-aware help", () => {
  it.each(helpQuestions)("ranks the expected how-to first for $role — $question", ({ role, question, article, essential, route }) => {
    const [match] = searchHelp(role, question);
    expect(match.id).toBe(article);
    expect(match.steps.join(" ")).toMatch(essential);
    expect(match.links.some(({ href }) => href === route)).toBe(true);
  });

  it("uses explicit audience rules for browsing, direct reads, and search", () => {
    expect(new Set(helpArticles.map(({ id }) => id)).size).toBe(helpArticles.length);
    for (const role of [null, ...APP_USER_ROLES]) {
      expect(visibleHelpArticles(role)).toEqual(helpArticles.filter(({ audience }) =>
        audience === "public" || (role && (audience === "signed-in" || audience === role)),
      ));
      for (const article of helpArticles) {
        const visible = visibleHelpArticles(role).includes(article);
        expect(findHelpArticle(role, article.id) === article).toBe(visible);
        expect(searchHelp(role, article.title).some(({ id }) => id === article.id)).toBe(visible);
      }
    }
  });

  it("keeps the handover guide restricted to administrators", () => {
    expect(findHelpArticle("ADMINISTRATOR", "coordinator-accounts")).toBeDefined();
    expect(findHelpArticle("STUDENT", "coordinator-accounts")).toBeUndefined();
    expect(findHelpArticle(null, "coordinator-accounts")).toBeUndefined();
  });

  it("returns no matches for an unrelated query", () => {
    expect(searchHelp(null, "sourdough")).toEqual([]);
    expect(findHelpArticle("STUDENT", "../hod-admission")).toBeUndefined();
  });
});
