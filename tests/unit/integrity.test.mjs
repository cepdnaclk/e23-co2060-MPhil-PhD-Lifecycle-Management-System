import { test, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { scripts } from "../../package.json";

test("generates Prisma Client before dev even when dependency install scripts were blocked", () => {
  expect(scripts.predev).toBe("prisma generate");
});

test("reports divergence, dirty files and missing remote work without mutating branches", () => {
  const root = mkdtempSync(join(tmpdir(), "integrity-"));
  const git = (...args) => execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8", stdio: "pipe" }).trim();
  const write = (path, data) => writeFileSync(join(root, path), data);
  const check = (...args) => spawnSync(process.execPath, [resolve("scripts/integrity.mjs"), ...args],
    { cwd: root, encoding: "utf8" });
  try {
    git("init", "-b", "main");
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "public"));
    write("scripts/required-assets.txt", "public/icon.png\n");
    write("public/icon.png", "icon");
    git("add", ".");
    git("commit", "-m", "initial");
    git("remote", "add", "origin", ".");
    const base = git("rev-parse", "HEAD");
    expect(check().stdout).toContain("SYNCHRONIZED");
    git("switch", "-c", "feature");
    write("part", "change");
    git("add", "part");
    git("commit", "-m", "feature");
    expect(check("--expect", "HEAD").stdout).toContain("EXPECTED_CHANGES_MISSING_OR_MODIFIED");
    expect(check("--branch", "feature", "--expect", "HEAD").status).toBe(0);
    git("switch", "main");
    write("other", "independent");
    git("add", "other");
    git("commit", "-m", "other");
    write("other", "staged");
    git("add", "other");
    write("public/icon.png", "");
    write("untracked", "local");
    const refs = git("show-ref");
    const status = git("status", "--porcelain");
    const report = check("--branch", "feature", "--expect", "feature", "--base", base);
    expect(report.status).toBe(1);
    for (const key of ["DIVERGED", "public/icon.png", "untracked", "other", "EXPECTED_PATHS_MATCH"]) {
      expect(report.stdout).toContain(key);
    }
    expect(git("show-ref")).toBe(refs);
    expect(git("status", "--porcelain")).toBe(status);
    expect(check("--branch", "absent").status).toBe(2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 60_000);
