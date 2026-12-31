import type { ErrorEvent, TransactionEvent } from "@sentry/core";

// The SDK may attach full URL queries, signed links, raw provider errors or SQL values.
export function redactEvent<T extends ErrorEvent | TransactionEvent>(event: T): T {
  delete event.request;
  delete event.user;
  delete event.extra;
  delete event.breadcrumbs;
  delete event.message;
  delete event.logentry;
  if (event.transaction && event.transaction_info?.source !== "route") {
    event.transaction = "application";
  }
  if (event.tags) {
    event.tags = Object.fromEntries(Object.entries(event.tags)
      .filter(([key]) => ["method", "role", "status", "runtime"].includes(key)));
  }
  if (event.contexts) {
    const trace = event.contexts.trace;
    event.contexts = trace ? { trace: {
      trace_id: trace.trace_id, span_id: trace.span_id, op: trace.op, status: trace.status,
    } } : {};
  }
  for (const exception of event.exception?.values ?? []) {
    exception.value = "Application error";
    delete exception.mechanism?.data;
    for (const frame of exception.stacktrace?.frames ?? []) {
      delete frame.vars;
      delete frame.context_line;
      delete frame.pre_context;
      delete frame.post_context;
      if (frame.filename) frame.filename = frame.filename.split(/[?#]/)[0];
      if (frame.abs_path) frame.abs_path = frame.abs_path.split(/[?#]/)[0];
    }
  }
  for (const span of event.spans ?? []) {
    delete span.description;
    span.data = {};
  }
  return event;
}
