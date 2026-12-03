import { NextResponse } from "next/server";
import { z } from "zod";

import { accountRoute, readAccountJson } from "@/lib/account/http";
import { answerHelpQuestion } from "@/lib/help/assistant";
import { assistantFrames, ASSISTANT_STREAM_TYPE } from "@/lib/help/assistant-protocol";
import { HELP_QUESTION_LIMIT } from "@/lib/help/contract";
import { configuredHelpProvider } from "@/lib/help/provider";
import { reserveHelpCompletion } from "@/lib/help/quota";

const questionSchema = z.string().trim().min(2).max(HELP_QUESTION_LIMIT);
const requestSchema = z.strictObject({ question: questionSchema, previousQuestion: questionSchema.optional() });

export const POST = accountRoute(async (request, auth) => {
  const { question, previousQuestion } = requestSchema.parse(await readAccountJson(request, HELP_QUESTION_LIMIT * 12 + 128));
  const reply = await answerHelpQuestion(auth.role, question, {
    provider: configuredHelpProvider(),
    reserve: () => reserveHelpCompletion(auth.userId),
    signal: request.signal,
    previousQuestion,
  });
  const status = reply.kind === "related" && reply.reason === "limited" ? 429 : 200;
  if (request.headers.get("accept")?.split(",").some((value) => value.trim().split(";")[0] === ASSISTANT_STREAM_TYPE)) {
    const frames = assistantFrames(reply);
    const encoder = new TextEncoder();
    let cursor = 0;
    // The provider result is fully authorized before any section is exposed.
    // Transport chunks and visual dialogue pages have independent lifecycles.
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (request.signal.aborted) {
          controller.error(request.signal.reason);
        } else if (cursor < frames.length) {
          controller.enqueue(encoder.encode(`${JSON.stringify(frames[cursor++])}\n`));
        } else {
          controller.close();
        }
      },
    });
    return new Response(stream, { status, headers: {
      "Content-Type": `${ASSISTANT_STREAM_TYPE}; charset=utf-8`,
      "X-Content-Type-Options": "nosniff",
    } });
  }
  return NextResponse.json(reply, { status });
});
