import { secureFetch } from "@/lib/security/client-request";

import { HELP_QUESTION_LIMIT, type HelpReply } from "./contract";
import {
  ASSISTANT_RESPONSE_BYTE_LIMIT,
  ASSISTANT_STREAM_TYPE,
  assistantFrameSchema,
  assistantReplySchema,
} from "./assistant-protocol";

type RequestErrorKind = "session" | "network" | "timeout" | "invalid" | "unavailable";

const messages: Record<RequestErrorKind, string> = {
  session: "Your session could not be verified. Sign in again to continue.",
  network: "I couldn’t connect. Check your connection and try again.",
  timeout: "The response took too long. Try again or open the Help Center.",
  invalid: "The response was incomplete or could not be read. Please try again.",
  unavailable: "I couldn’t complete that request. Try again or open the Help Center.",
};

export class AssistantRequestError extends Error {
  constructor(readonly kind: RequestErrorKind) {
    super(messages[kind]);
    this.name = "AssistantRequestError";
  }
}

type AssistantRequest = {
  question: string;
  previousQuestion?: string;
  signal: AbortSignal;
  onReply: (reply: HelpReply) => void;
};

function checkedReply(value: unknown): HelpReply {
  const parsed = assistantReplySchema.safeParse(value);
  if (!parsed.success) throw new AssistantRequestError("invalid");
  const citations = parsed.data.kind === "answer"
    ? parsed.data.sections.map(({ citation }) => citation.href)
    : parsed.data.articles.map(({ href }) => href);
  if (new Set(citations).size !== citations.length) throw new AssistantRequestError("invalid");
  return parsed.data;
}

/** Buffer complete authorized sections; never interpret provider tokens or HTML. */
export async function requestAssistant({ question, previousQuestion, signal, onReply }: AssistantRequest): Promise<HelpReply> {
  const timeout = AbortSignal.timeout(15_000);
  const activeSignal = AbortSignal.any([signal, timeout]);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const cancelReader = () => { void reader?.cancel().catch(() => undefined); };
  try {
    activeSignal.throwIfAborted();
    if (question.trim().length < 2 || question.length > HELP_QUESTION_LIMIT ||
        (previousQuestion !== undefined && (previousQuestion.trim().length < 2 || previousQuestion.length > HELP_QUESTION_LIMIT))) {
      throw new AssistantRequestError("invalid");
    }
    const response = await secureFetch("/api/help/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: ASSISTANT_STREAM_TYPE },
      body: JSON.stringify({ question: question.trim(), previousQuestion: previousQuestion?.trim() }),
      signal: activeSignal,
      cache: "no-store",
    });
    activeSignal.throwIfAborted();
    if (response.status === 401 || response.status === 403) {
      void response.body?.cancel().catch(() => undefined);
      throw new AssistantRequestError("session");
    }
    if (!response.ok && response.status !== 429) {
      void response.body?.cancel().catch(() => undefined);
      throw new AssistantRequestError("unavailable");
    }
    const contentType = response.headers.get("content-type")?.split(";")[0].trim();
    const streaming = contentType === ASSISTANT_STREAM_TYPE;
    if ((!streaming && contentType !== "application/json") || !response.body ||
        Number(response.headers.get("content-length")) > ASSISTANT_RESPONSE_BYTE_LIMIT) {
      void response.body?.cancel().catch(() => undefined);
      throw new AssistantRequestError("invalid");
    }

    reader = response.body.getReader();
    activeSignal.addEventListener("abort", cancelReader, { once: true });
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let buffer = "";
    let bytes = 0;
    let reply: HelpReply | undefined;
    let completed = false;

    const readFrame = (line: string) => {
      if (!line.trim()) return;
      activeSignal.throwIfAborted();
      if (completed) throw new AssistantRequestError("invalid");
      const parsed = assistantFrameSchema.safeParse(JSON.parse(line));
      if (!parsed.success) throw new AssistantRequestError("invalid");
      const frame = parsed.data;
      if (frame.type === "done") {
        if (!reply) throw new AssistantRequestError("invalid");
        completed = true;
      } else if (frame.type === "related") {
        if (reply) throw new AssistantRequestError("invalid");
        reply = checkedReply(frame.reply);
        onReply(reply);
      } else {
        if (reply?.kind === "related") throw new AssistantRequestError("invalid");
        reply = checkedReply({ kind: "answer", sections: [...(reply?.sections ?? []), frame.section] });
        onReply(reply);
      }
    };

    while (true) {
      const part = await reader.read();
      activeSignal.throwIfAborted();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > ASSISTANT_RESPONSE_BYTE_LIMIT) throw new AssistantRequestError("invalid");
      buffer += decoder.decode(part.value, { stream: true });
      if (streaming) {
        let newline: number;
        while ((newline = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          readFrame(line);
        }
      }
    }
    buffer += decoder.decode();
    if (streaming) {
      if (buffer.trim()) readFrame(buffer);
      if (!completed || !reply) throw new AssistantRequestError("invalid");
    } else {
      reply = checkedReply(JSON.parse(buffer));
    }
    if (!reply || (response.status === 429 && (reply.kind !== "related" || reply.reason !== "limited"))) {
      throw new AssistantRequestError("invalid");
    }
    activeSignal.throwIfAborted();
    onReply(reply);
    return reply;
  } catch (error) {
    if (signal.aborted) throw new DOMException("The request was cancelled.", "AbortError");
    if (timeout.aborted) throw new AssistantRequestError("timeout");
    if (error instanceof AssistantRequestError) throw error;
    if (error instanceof SyntaxError || error instanceof TypeError && reader) throw new AssistantRequestError("invalid");
    throw new AssistantRequestError("network");
  } finally {
    activeSignal.removeEventListener("abort", cancelReader);
    if (reader) {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }
}
