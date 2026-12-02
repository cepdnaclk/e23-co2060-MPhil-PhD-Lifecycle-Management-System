import { NextResponse } from "next/server";
import { z } from "zod";

import { accountRoute, readAccountJson } from "@/lib/account/http";
import { answerHelpQuestion } from "@/lib/help/assistant";
import { HELP_QUESTION_LIMIT } from "@/lib/help/contract";
import { configuredHelpProvider } from "@/lib/help/provider";
import { reserveHelpCompletion } from "@/lib/help/quota";

const requestSchema = z.strictObject({ question: z.string().trim().min(2).max(HELP_QUESTION_LIMIT) });

export const POST = accountRoute(async (request, auth) => {
  const { question } = requestSchema.parse(await readAccountJson(request, HELP_QUESTION_LIMIT * 6 + 64));
  const reply = await answerHelpQuestion(auth.role, question, {
    provider: configuredHelpProvider(),
    reserve: () => reserveHelpCompletion(auth.userId),
    signal: request.signal,
  });
  const status = reply.kind === "related" && reply.reason === "limited" ? 429 : 200;
  return NextResponse.json(reply, { status });
});
