import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_APPEARANCE_KEY, ACCOUNT_APPEARANCE_OVERRIDE_KEY, ACCOUNT_HINT_KEY,
  appearanceBootstrap, readAccountAppearance, serializeAccountAppearance,
} from "@/lib/account/appearance";

describe("session-scoped appearance", () => {
  const marker = "b68fead0-68b9-45d2-93b4-30d3a2374ecf";
  const settings = serializeAccountAppearance(marker, "SYSTEM", "OFF", false);

  it("keeps explicit system mode and false sidebar state", () => {
    expect(readAccountAppearance(`${ACCOUNT_HINT_KEY}=${marker}; ${ACCOUNT_APPEARANCE_KEY}=${settings}`))
      .toEqual({ theme: "SYSTEM", motion: "OFF", sidebarExpanded: false });
  });

  it("ignores appearance from a prior sign-in and falls back after logout", () => {
    expect(readAccountAppearance(`${ACCOUNT_APPEARANCE_KEY}=${settings}`)).toBeNull();
    expect(readAccountAppearance(`${ACCOUNT_HINT_KEY}=8ba258e6-c6e9-4cd3-9df2-1b0a70645216; ${ACCOUNT_APPEARANCE_KEY}=${settings}`)).toBeNull();
  });

  it("uses the active sign-in's browser override even before hydration", () => {
    const override = serializeAccountAppearance(marker, "LIGHT", null, null);
    const cookie = `${ACCOUNT_HINT_KEY}=${marker}; ${ACCOUNT_APPEARANCE_KEY}=${settings}; ${ACCOUNT_APPEARANCE_OVERRIDE_KEY}=${override}`;
    expect(readAccountAppearance(cookie)).toEqual({ theme: "LIGHT", motion: "OFF", sidebarExpanded: false });
    const initial = runInNewContext(`(() => { ${appearanceBootstrap} return account.slice(1); })()`, { document: { cookie } });
    expect(initial).toEqual(["LIGHT", "OFF"]);
  });
});
