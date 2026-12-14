/** @vitest-environment jsdom */
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { LocalDate } from "@/components/ui/local-date";

it.each([false, true])("hydrates dates without depending on the server locale, time=%s", async (withTime) => {
  const value = "2031-01-01T23:30:00.000Z";
  const node = <LocalDate value={value} withTime={withTime} />;
  const container = document.createElement("div");
  container.innerHTML = renderToString(node);
  expect(container.textContent).toBe(withTime ? "2031-01-01 23:30 UTC" : "2031-01-01");
  const onRecoverableError = vi.fn();
  const root = await act(async () => hydrateRoot(container, node, { onRecoverableError }));
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(container.querySelector("time")?.dateTime).toBe(value);
  expect(container.textContent).toBe(withTime ? new Date(value).toLocaleString() : new Date(value).toLocaleDateString());
  await act(async () => root.unmount());
});
