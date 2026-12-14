import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const jobs = {
  "ci.yml": ["Quality", "Database migrations", "Browser smoke", "Secret scan"],
  "codeql.yml": ["Analyze JavaScript and TypeScript"],
};

export function requireReleaseApproval(get, sha) {
  if (!/^[a-f0-9]{40}$/.test(sha) || get("branches/main").commit.sha !== sha) {
    throw Error("Select the exact current main commit.");
  }
  const env = get("environments/production");
  if (!env.deployment_branch_policy?.protected_branches ||
      !env.protection_rules?.some(rule => rule.type === "required_reviewers" &&
        rule.prevent_self_review && rule.reviewers?.length)) {
    throw Error("Restrict production to protected branches and require independent review.");
  }
  const pr = get("commits/" + sha + "/pulls").find(item =>
    item.base.ref === "main" && item.merged_at && item.merge_commit_sha === sha);
  if (!pr) throw Error("No merged main pull request for this release.");
  const reviews = get("pulls/" + pr.number + "/reviews?per_page=100");
  if (reviews.length >= 100) throw Error("Review history requires manual verification.");
  const decisions = new Map();
  for (const review of reviews) {
    if (review.user?.type === "User" && review.user.id !== pr.user.id &&
        ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state)) {
      decisions.set(review.user.id, review);
    }
  }
  if (![...decisions.values()].some(review => review.state === "APPROVED" && review.commit_id === pr.head.sha)) {
    throw Error("An independent approval of the final PR head is required.");
  }
  for (const [workflow, required] of Object.entries(jobs)) {
    const [run] = get("actions/workflows/" + workflow + "/runs?branch=main&event=push&head_sha=" + sha + "&per_page=1").workflow_runs;
    if (run?.conclusion !== "success" || run.head_sha !== sha) throw Error("Missing successful " + workflow);
    const actual = get("actions/runs/" + run.id + "/jobs?filter=latest&per_page=100").jobs;
    for (const name of required) {
      const matches = actual.filter(job => job.name === name);
      if (matches.length !== 1 || matches[0].conclusion !== "success") throw Error("Required check failed or missing: " + name);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const get = path => JSON.parse(execFileSync("gh", ["api", "repos/{owner}/{repo}/" + path], { encoding: "utf8" }));
  requireReleaseApproval(get, process.env.GITHUB_SHA);
  console.log("Reviewed PR, production protection and required jobs confirmed.");
}
