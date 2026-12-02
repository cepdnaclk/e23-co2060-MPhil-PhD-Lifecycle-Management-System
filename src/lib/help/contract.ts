export const PUBLIC_HELP_PATH = "/help";
export const DASHBOARD_HELP_PATH = "/dashboard/help";
export const HELP_QUESTION_LIMIT = 300;

export type HelpCitation = { title: string; href: string };

export type HelpReply =
  | {
      kind: "answer";
      sections: { citation: HelpCitation; steps: string[] }[];
    }
  | {
      kind: "related";
      reason: "unsupported" | "unavailable" | "timeout" | "limited" | "invalid";
      articles: HelpCitation[];
    };
