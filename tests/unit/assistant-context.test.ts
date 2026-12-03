import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getAssistantContext } from "@/lib/help/assistant-context";
import { searchHelp } from "@/lib/help/search";
import { APP_USER_ROLES } from "@/types/auth";
import { DASHBOARD_ROLES, mapAppRoleToDashboardRole } from "@/types/dashboard";

describe("static assistant context", () => {
  it.each(APP_USER_ROLES)("grounds all %s suggestions in that role's available guides", (role) => {
    const dashboardRole = mapAppRoleToDashboardRole(role);
    const context = getAssistantContext(dashboardRole, `/dashboard/${dashboardRole}`);
    expect(context.suggestions).toHaveLength(3);
    for (const suggestion of context.suggestions) {
      const [match] = searchHelp(role, suggestion.question);
      expect(match.article.audience).toBe(role);
    }
  });

  it("prioritizes an exactly allowlisted page without transmitting its pathname", () => {
    const context = getAssistantContext("student", "/dashboard/student/ethics");
    expect(context.label).toBe("Ethics Approval");
    expect(context.suggestions[0].question).toBe("How do I submit an ethics declaration?");
    expect(JSON.stringify(context)).not.toContain("/dashboard");
  });

  it.each(DASHBOARD_ROLES)("does not use dynamic IDs, arbitrary paths or another role's page for %s", (role) => {
    const base = getAssistantContext(role, `/dashboard/${role}`);
    for (const path of ["/dashboard/student/progress-reports/private-record", "/dashboard/student/ethics?record=private-record", "/dashboard/admin/users", "__proto__", "/unknown"]) {
      const context = getAssistantContext(role, path);
      expect(context).toEqual(base);
      expect(JSON.stringify(context)).not.toContain("private-record");
    }
  });
});
