import { expect, test } from "vitest";
import { requireReleaseApproval } from "../../scripts/release-approval.mjs";
import { verifyStoragePolicies } from "../../scripts/release-backend.mjs";

const sha = "a".repeat(40);
function fixture({ approved = true, self = false, skipped = false, protectedEnv = true, head = sha } = {}) {
  return path => {
    if (path === "branches/main") return { commit: { sha: head } };
    if (path === "environments/production") return { deployment_branch_policy: { protected_branches: true },
      protection_rules: [{ type: "required_reviewers", reviewers: [{}], prevent_self_review: protectedEnv }] };
    if (path.startsWith("commits/")) return [{ base: { ref: "main" }, head: { sha: "candidate" },
      merged_at: "today", number: 1, merge_commit_sha: sha, user: { id: 1 } }];
    if (path.startsWith("pulls/")) return [{ user: { type: "User", id: self ? 1 : 2 }, state: "APPROVED",
      commit_id: approved ? "candidate" : "earlier" }];
    if (path.startsWith("actions/workflows/")) return { workflow_runs: [{ head_sha: sha, id: 2, conclusion: "success" }] };
    return { jobs: ["Quality", "Database migrations", "Browser smoke", "Secret scan", "Analyze JavaScript and TypeScript"]
      .map(name => ({ name, conclusion: skipped && name === "Browser smoke" ? "skipped" : "success" })) };
  };
}

test("accepts an independently approved main release with all exact checks", () => {
  expect(() => requireReleaseApproval(fixture(), sha)).not.toThrow();
});
for (const flag of [{ self: true }, { skipped: true }, { protectedEnv: false }, { approved: false }, { head: "old" }]) {
  test("rejects release with " + JSON.stringify(flag), () => {
    expect(() => requireReleaseApproval(fixture(flag), sha)).toThrow();
  });
}

test("storage requires RLS on both tables and no unreviewed direct-access policy", async () => {
  const check = (protected_tables, permissive_policies) => verifyStoragePolicies({
    $queryRaw: async () => [{ protected_tables, permissive_policies }],
  });
  await expect(check(2, 0)).resolves.toBeUndefined();
  await expect(check(1, 0)).rejects.toThrow(/RLS/);
  await expect(check(2, 1)).rejects.toThrow(/RLS/);
});
