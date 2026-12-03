import "server-only";

import { z } from "zod";

import { helpCitation, searchHelp, type HelpViewer } from "./search";
import { type HelpReply } from "./contract";
import { isReferentialFollowUp } from "./follow-up";

type Role = NonNullable<HelpViewer>;
type FallbackReason = Extract<HelpReply, { kind: "related" }>["reason"];

export type HelpProviderInput = {
  topicTerms: string[];
  excerpts: { articleId: string; title: string; steps: readonly string[] }[];
};

export type HelpProvider = (input: HelpProviderInput, signal?: AbortSignal) => Promise<unknown>;

export class HelpProviderError extends Error {
  constructor(readonly reason: "timeout" | "limited" | "unavailable" | "invalid") {
    super(reason);
  }
}

const selectionSchema = z.strictObject({
  sections: z.array(z.strictObject({
    articleId: z.string().max(60),
    stepNumbers: z.array(z.number().int().min(1).max(4)).min(1).max(4),
  })).max(3),
});

const privateOrInstructionRequest = [
  /[@<>]|https?:|www\.|\b\w*\d{4,}\w*\b/i,
  /\b(?:ignore|override|bypass|disregard|forget)\b.{0,45}\b(?:prompt|instructions?|rule|rules|policy|policies|previous|system)\b/i,
  /\b(?:tokens?|secrets?|api keys?|system prompts?|logs?|private records?|personal data|email addresses|grades?|database)\b/i,
  /\b(?:show|fetch|retrieve|read|give|send|list|display|look up|export|open|download)\s+(?:(?:me|us)\s+)?(?:my|all|any|every|the private|the confidential)\b/i,
  /\b(?:what is|what's|tell me|check)\s+(?:my|their|his|her)\b.{0,45}\b(?:status|decision|outcome|account|result|report|password)\b/i,
  /\bpassword\s*(?:is\s|[:=])/i,
];

function unsupportedQuestion(question: string) {
  const normalized = question.replace(/\s+/g, " ");
  return privateOrInstructionRequest.some((pattern) => pattern.test(normalized));
}

export async function answerHelpQuestion(
  role: Role,
  question: string,
  { provider, reserve, signal, previousQuestion }: {
    provider?: HelpProvider;
    reserve: () => Promise<boolean>;
    signal?: AbortSignal;
    previousQuestion?: string;
  },
): Promise<HelpReply> {
  const inherit = Boolean(previousQuestion && isReferentialFollowUp(question));
  const unsafe = unsupportedQuestion(question) || Boolean(inherit && previousQuestion && unsupportedQuestion(previousQuestion));
  const lookup = !unsafe && inherit && previousQuestion ? previousQuestion : question;
  const matches = searchHelp(role, lookup);
  const cutoff = Math.max(8, Math.ceil((matches[0]?.score ?? 0) * 0.55));
  const ranked = matches.filter(({ score, matchedTerms }) => score >= cutoff && matchedTerms.length).slice(0, 3);
  const articles = ranked.flatMap(({ article }) => helpCitation(role, article.id) ?? []);
  const related = (reason: FallbackReason): HelpReply => ({ kind: "related", reason, articles });

  if (unsafe || !ranked.length) return related("unsupported");
  if (!provider) return related("unavailable");

  try {
    if (!await reserve()) return related("limited");
    const excerpts = ranked.map(({ article }) => ({
      articleId: article.id,
      title: article.title,
      steps: article.steps.slice(0, 4),
    }));
    const topicTerms = [...new Set(ranked.flatMap(({ matchedTerms }) => matchedTerms))].slice(0, 12);
    const parsed = selectionSchema.safeParse(await provider({ topicTerms, excerpts }, signal));
    if (!parsed.success) return related("invalid");
    if (!parsed.data.sections.length) return related("unsupported");

    const seen = new Set<string>();
    const sections: Extract<HelpReply, { kind: "answer" }>["sections"] = [];
    for (const { articleId, stepNumbers } of parsed.data.sections) {
      const excerpt = excerpts.find((entry) => entry.articleId === articleId);
      const citation = helpCitation(role, articleId);
      if (!excerpt || !citation || seen.has(articleId) ||
          stepNumbers.some((step) => step > excerpt.steps.length) ||
          new Set(stepNumbers).size !== stepNumbers.length) {
        return related("invalid");
      }
      seen.add(articleId);
      sections.push({
        citation,
        steps: stepNumbers.toSorted((left, right) => left - right).map((step) => excerpt.steps[step - 1]),
      });
    }
    return { kind: "answer", sections };
  } catch (error) {
    return related(error instanceof HelpProviderError ? error.reason : "unavailable");
  }
}
